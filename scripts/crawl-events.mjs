#!/usr/bin/env node
/**
 * Wöchentlicher Blaulicht-Event-Crawler für den Rheingau-Taunus / Untertaunus.
 *
 * Ablauf:
 * 1. Liest die konfigurierten Quellen aus data/crawler-sources.json
 * 2. Lädt die Webseiten und bereinigt den Textinhalt
 * 3. Extrahiert öffentliche Blaulicht-Events (Feste, Tage der offenen Tür, Jubiläen)
 *    mithilfe von Gemini (GEMINI_API_KEY)
 * 4. Führt neue Termine duplikatfrei in data/events.json zusammen, ohne bestehende
 *    OV-Status-Einträge oder Notizen zu überschreiben.
 *
 * Aufruf:
 *   node scripts/crawl-events.mjs
 *   node scripts/crawl-events.mjs --dry-run
 */

import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const SOURCES_PATH = path.join(ROOT_DIR, 'data', 'crawler-sources.json')
const EVENTS_PATH = path.join(ROOT_DIR, 'data', 'events.json')

const DRY_RUN = process.argv.includes('--dry-run')
const GEMINI_API_KEY = (
  process.env.GEMINI_API_KEY ||
  process.env.VITE_GEMINI_API_KEY ||
  ''
).trim()
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim()
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

const VALID_ORGS = new Set([
  'Feuerwehr',
  'THW',
  'DRK',
  'DLRG',
  'ASB',
  'Malteser',
  'Sonstige',
])

const VALID_EVENT_TYPES = new Set([
  'Tag der offenen Tür',
  'Sommerfest',
  'Jubiläum',
  'Fahrzeugschau',
  'Übung / Vorführung',
  'Sonstiges',
])

const RELEVANCE_REGEX =
  /(tag der offenen tür|sommerfest|herbstfest|frühlingsfest|jubiläum|fahrzeugschau|blaulicht|familientag|feuerwehrfest|gerätehaus|tag der technik|wasserrettungstag|veranstaltung)/i

function htmlToPlainText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|br|article|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&uuml;/gi, 'ü')
    .replace(/&ouml;/gi, 'ö')
    .replace(/&auml;/gi, 'ä')
    .replace(/&szlig;/gi, 'ß')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function fetchSourcePage(source) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const res = await fetch(source.url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Blaulicht-Radar-Untertaunus/1.0 (THW OV Heidenrod Event-Crawler)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
        'Accept-Language': 'de-DE,de;q=0.9',
      },
    })
    if (!res.ok) {
      console.warn(`  [SKIP] ${source.name}: HTTP ${res.status}`)
      return null
    }
    const html = await res.text()
    const text = htmlToPlainText(html)
    if (!text || text.length < 80) {
      console.warn(`  [SKIP] ${source.name}: Kein auswertbarer Text`)
      return null
    }
    return text.slice(0, 14000)
  } catch (err) {
    console.warn(
      `  [SKIP] ${source.name}: ${err instanceof Error ? err.message : String(err)}`,
    )
    return null
  } finally {
    clearTimeout(timer)
  }
}

const CRAWLER_SCHEMA = {
  type: 'OBJECT',
  properties: {
    events: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          date: { type: 'STRING' },
          startTime: { type: 'STRING' },
          endTime: { type: 'STRING' },
          organization: {
            type: 'STRING',
            enum: ['Feuerwehr', 'THW', 'DRK', 'DLRG', 'ASB', 'Malteser', 'Sonstige'],
          },
          organizerName: { type: 'STRING' },
          location: { type: 'STRING' },
          eventType: {
            type: 'STRING',
            enum: [
              'Tag der offenen Tür',
              'Sommerfest',
              'Jubiläum',
              'Fahrzeugschau',
              'Übung / Vorführung',
              'Sonstiges',
            ],
          },
          sourceUrl: { type: 'STRING' },
        },
        required: ['title', 'date', 'organization', 'location', 'eventType'],
      },
    },
  },
  required: ['events'],
}

async function extractEventsFromPageWithGemini(source, pageText, todayIso) {
  const prompt = `Du analysierst eine regionale Webseite aus dem Rheingau-Taunus-Kreis / Untertaunus für den THW Ortsverband Heidenrod.
Heutiges Datum: ${todayIso}.
Quelle: ${source.name} (${source.url}), Standard-Organisation: ${source.organization}, Region: ${source.region}.

Extrahiere NUR zukünftige (Datum >= ${todayIso}), ÖFFENTLICHE Blaulicht-Veranstaltungen von Hilfsorganisationen (Feuerwehr, THW, DRK, DLRG, ASB, Malteser), wie Tage der offenen Tür, Sommer-/Herbstfeste, Jubiläen, Fahrzeugschauen oder öffentliche Schauübungen.
Ignoriere interne Dienstabende, Mitgliederversammlungen, Blutspendetermine (außer große Feste) und vergangene Termine.
Wenn keine passenden öffentlichen Events gefunden werden, gib ein leeres Array {"events": []} zurück.
Format:
- date: YYYY-MM-DD
- startTime / endTime: HH:MM (24h, falls unbekannt startTime "11:00" und endTime "")
- sourceUrl: konkreter Link falls vorhanden, sonst "${source.url}"

Webseitentext:
${pageText}`

  const res = await fetch(
    `${GEMINI_ENDPOINT}?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: CRAWLER_SCHEMA,
        },
      }),
    },
  )

  if (!res.ok) {
    const errText = await res.text()
    console.warn(`  [WARN] Gemini Fehler bei ${source.name} (${res.status}): ${errText.slice(0, 160)}`)
    return []
  }

  const json = await res.json()
  const raw = json.candidates?.[0]?.content?.parts?.[0]?.text
  if (!raw) return []

  const parsed = JSON.parse(raw)
  return Array.isArray(parsed.events) ? parsed.events : []
}

function normalizeForDedup(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function isDuplicateEvent(existingEvents, candidate) {
  const candTitle = normalizeForDedup(candidate.title)
  const candLoc = normalizeForDedup(candidate.location)
  return existingEvents.some((ex) => {
    if (ex.date !== candidate.date) return false
    const exTitle = normalizeForDedup(ex.title)
    const exLoc = normalizeForDedup(ex.location)
    if (exTitle === candTitle) return true
    if (
      ex.organization === candidate.organization &&
      (exTitle.includes(candTitle) ||
        candTitle.includes(exTitle) ||
        (candLoc && exLoc && (exLoc.includes(candLoc) || candLoc.includes(exLoc))))
    ) {
      return true
    }
    return false
  })
}

function sortChronologically(events) {
  return [...events].sort((a, b) => {
    const aKey = `${a.date || ''}T${a.startTime || '00:00'}`
    const bKey = `${b.date || ''}T${b.startTime || '00:00'}`
    return aKey.localeCompare(bKey)
  })
}

async function main() {
  const today = new Date()
  const todayIso = today.toISOString().slice(0, 10)
  const todayGerman = new Intl.DateTimeFormat('de-DE').format(today)

  console.log(
    `[Crawler] Starte Blaulicht-Radar Untertaunus Crawl (${todayIso})${DRY_RUN ? ' [DRY-RUN]' : ''}`,
  )

  const sources = JSON.parse(await fs.readFile(SOURCES_PATH, 'utf-8'))
  const existingEvents = JSON.parse(await fs.readFile(EVENTS_PATH, 'utf-8'))
  const enabledSources = sources.filter((s) => s.enabled)

  console.log(
    `[Crawler] ${enabledSources.length} aktive Quellen, ${existingEvents.length} bestehende Events.`,
  )

  if (!GEMINI_API_KEY) {
    console.warn(
      '[Crawler] Hinweis: GEMINI_API_KEY ist nicht gesetzt. Es werden nur Erreichbarkeit und Relevanz der Quellen geprüft.',
    )
  }

  const mergedEvents = [...existingEvents]
  let addedCount = 0

  for (const source of enabledSources) {
    console.log(`→ Prüfe ${source.name} (${source.url}) ...`)
    const pageText = await fetchSourcePage(source)
    if (!pageText) continue

    if (!RELEVANCE_REGEX.test(pageText)) {
      console.log('  [INFO] Keine Blaulicht-Event-Stichwörter auf dieser Seite gefunden.')
      continue
    }

    if (!GEMINI_API_KEY) {
      console.log('  [OK] Relevante Stichwörter gefunden (KI-Extraktion übersprungen, da kein GEMINI_API_KEY).')
      continue
    }

    const candidates = await extractEventsFromPageWithGemini(source, pageText, todayIso)
    console.log(`  [KI] ${candidates.length} potenzielle Events erkannt.`)

    for (const raw of candidates) {
      const date = String(raw.date || '').trim()
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayIso) continue

      const organization = VALID_ORGS.has(raw.organization)
        ? raw.organization
        : source.organization || 'Sonstige'
      const eventType = VALID_EVENT_TYPES.has(raw.eventType)
        ? raw.eventType
        : 'Sonstiges'

      const candidate = {
        id: `evt-crawl-${date}-${crypto.randomUUID().slice(0, 8)}`,
        title: String(raw.title || '').trim(),
        date,
        startTime: /^\d{1,2}:\d{2}$/.test(String(raw.startTime || '').trim())
          ? String(raw.startTime).trim().padStart(5, '0')
          : '11:00',
        ...(raw.endTime && /^\d{1,2}:\d{2}$/.test(String(raw.endTime).trim())
          ? { endTime: String(raw.endTime).trim().padStart(5, '0') }
          : {}),
        organization,
        organizerName: String(raw.organizerName || source.name).trim(),
        location: String(raw.location || source.region).trim(),
        eventType,
        sourceUrl: String(raw.sourceUrl || source.url).trim(),
        ovStatus: 'Offen / Zu prüfen',
        notes: `Automatisch per Wochen-Crawler gefunden (${todayGerman}) – bitte prüfen`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }

      if (!candidate.title || isDuplicateEvent(mergedEvents, candidate)) {
        continue
      }

      mergedEvents.push(candidate)
      addedCount += 1
      console.log(`  + NEU: [${candidate.date}] ${candidate.title} (${candidate.location})`)
    }
  }

  console.log(`[Crawler] Fertig. Neu gefundene Events: ${addedCount}`)

  if (addedCount > 0 && !DRY_RUN) {
    await fs.writeFile(
      EVENTS_PATH,
      `${JSON.stringify(sortChronologically(mergedEvents), null, 2)}\n`,
      'utf-8',
    )
    console.log(`[Crawler] data/events.json aktualisiert (gesamt: ${mergedEvents.length} Events).`)
  } else if (DRY_RUN) {
    console.log('[Crawler] Dry-Run aktiv – data/events.json wurde nicht verändert.')
  }
}

main().catch((err) => {
  console.error('[Crawler] Unerwarteter Fehler:', err)
  process.exitCode = 1
})
