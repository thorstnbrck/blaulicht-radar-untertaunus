#!/usr/bin/env node
/**
 * Wöchentlicher Blaulicht-Event-Crawler für den Rheingau-Taunus / Untertaunus.
 *
 * Zweistufige Suche:
 * 1. Live-Websuche über Gemini mit Google Search Grounding für aktuelle
 *    Tage der offenen Tür, Feste, Jubiläen & Fahrzeugschauen im Untertaunus / RTK.
 * 2. Direkte Prüfung der regionalen Quellen aus data/crawler-sources.json
 *    (inkl. automatischem Folgen von "Termine / Veranstaltungen / Kalender"-Unterseiten).
 *
 * Alle neu gefundenen Termine werden duplikatfrei in data/events.json zusammengeführt,
 * ohne bestehende OV-Status-Einträge oder Notizen zu überschreiben.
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
  /(tag der offenen tür|sommerfest|herbstfest|frühlingsfest|jubiläum|fahrzeugschau|blaulicht|familientag|feuerwehrfest|gerätehaus|tag der technik|wasserrettungstag|veranstaltung|termin|fest)/i

const EXCLUDE_TITLE_REGEX =
  /(lehrgang|erste[\s-]?hilfe|rettungsschwimm|abzeichen|bootsführerschein|grundausbildung|ausbildung|blutspende|dienstabend|jahreshauptversammlung|mitgliederversammlung|seminar|schulung|prüfung|schwimmkurs|kurs\b)/i

const SUBPAGE_LINK_REGEX =
  /<a\s[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi

const SUBPAGE_HINT_REGEX = /(termin|veranstaltung|kalender|event|aktuell)/i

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

function findCalendarSubpageUrl(html, baseUrl) {
  try {
    const base = new URL(baseUrl)
    const candidates = []
    let match
    while ((match = SUBPAGE_LINK_REGEX.exec(html)) !== null) {
      const href = match[1].trim()
      const label = match[2].replace(/<[^>]+>/g, ' ').trim()
      if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
        continue
      }
      if (SUBPAGE_HINT_REGEX.test(href) || SUBPAGE_HINT_REGEX.test(label)) {
        try {
          const resolved = new URL(href, base)
          if (resolved.hostname === base.hostname && resolved.href !== base.href) {
            const score = /termin|veranstaltung|kalender/i.test(href) ? 2 : 1
            candidates.push({ url: resolved.href, score })
          }
        } catch {
          // ignore malformed URL
        }
      }
    }
    candidates.sort((a, b) => b.score - a.score)
    return candidates[0]?.url || null
  } catch {
    return null
  }
}

async function fetchHtml(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Blaulicht-Radar-Untertaunus/1.1 (THW OV Heidenrod Event-Crawler)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
        'Accept-Language': 'de-DE,de;q=0.9',
      },
    })
    if (!res.ok) return { ok: false, status: res.status, html: '' }
    const html = await res.text()
    return { ok: true, status: res.status, html }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : String(err),
      html: '',
    }
  } finally {
    clearTimeout(timer)
  }
}

async function fetchSourceContent(source) {
  const home = await fetchHtml(source.url)
  if (!home.ok) {
    console.warn(
      `  [SKIP] ${source.name}: ${home.status ? `HTTP ${home.status}` : home.error}`,
    )
    return null
  }

  let combinedText = htmlToPlainText(home.html).slice(0, 8000)
  let effectiveUrl = source.url

  // Automatically follow the best "Termine / Veranstaltungen / Kalender" subpage if linked
  const subpageUrl = findCalendarSubpageUrl(home.html, source.url)
  if (subpageUrl) {
    const sub = await fetchHtml(subpageUrl)
    if (sub.ok && sub.html) {
      const subText = htmlToPlainText(sub.html).slice(0, 10000)
      if (subText.length > 100) {
        combinedText = `${subText}\n\n--- Startseite ---\n${combinedText.slice(0, 4000)}`
        effectiveUrl = subpageUrl
        console.log(`  [SUBPAGE] Folge Kalender-Link: ${subpageUrl}`)
      }
    }
  }

  if (!combinedText || combinedText.length < 80) return null
  return { text: combinedText, effectiveUrl }
}

async function callGemini(body) {
  const res = await fetch(
    `${GEMINI_ENDPOINT}?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  )
  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 220)}`)
  }
  return res.json()
}

/**
 * Stufe 1: Live-Websuche via Gemini Google Search Grounding
 * Findet echte öffentliche Blaulicht-Events im gesamten Untertaunus / Rheingau-Taunus.
 */
async function discoverEventsViaGoogleSearch(todayIso) {
  const queries = [
    {
      label: 'Feuerwehren Untertaunus & Rheingau-Taunus',
      prompt: `Recherchiere über Google Search echte, öffentlich angekündigte zukünftige Veranstaltungen (ab ${todayIso}) von Freiwilligen Feuerwehren in der Region Untertaunus / Rheingau-Taunus-Kreis (insbesondere Heidenrod, Bad Schwalbach, Taunusstein, Aarbergen, Hohenstein, Idstein, Hünstetten, Schlangenbad, Niedernhausen, Eltville).
Gesucht sind: Tage der offenen Tür, Feuerwehrfeste, Sommerfeste, Jubiläen, Fahrzeugschauen, Blaulichttage oder öffentliche Schauübungen.
Erfinde KEINE Termine! Nenne nur Termine mit konkretem, belegtem Datum (YYYY-MM-DD) und möglichst echter Quellen-URL.
Gib deine Ergebnisse als klare Liste mit Titel, Datum, Uhrzeit, Organisation, Veranstalter, Ort, Event-Art und Quellen-URL aus.`,
    },
    {
      label: 'THW, DRK, DLRG, ASB & Malteser Rheingau-Taunus',
      prompt: `Recherchiere über Google Search echte, öffentlich angekündigte zukünftige Feste, Tage der offenen Tür, Jubiläen, Wasserrettungstage oder Fahrzeugschauen (ab ${todayIso}) von THW, DRK, DLRG, ASB und Malteser im Rheingau-Taunus-Kreis / Untertaunus (Heidenrod, Bad Schwalbach, Taunusstein, Aarbergen, Hohenstein, Idstein, Geisenheim, Eltville, Wiesbaden).
Ignoriere strikt: Lehrgänge, Kurse, Erste-Hilfe-Kurse, Schwimm-/Rettungsschwimmkurse, Bootsführerschein, Grundausbildungen, Blutspendetermine und interne Dienstabende.
Erfinde KEINE Termine! Nenne nur belegte öffentliche Feste/Events mit konkretem Datum (YYYY-MM-DD) und echter Quellen-URL.`,
    },
  ]

  const allExtracted = []

  for (const q of queries) {
    console.log(`→ [Websuche] ${q.label} ...`)
    try {
      // Schritt A: Grounded Google Search
      const searchResp = await callGemini({
        contents: [{ role: 'user', parts: [{ text: q.prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.1 },
      })

      const researchText =
        searchResp.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('\n')
          .trim() || ''

      const groundingChunks =
        searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || []
      const groundingUrls = groundingChunks
        .map((c) => c.web?.uri)
        .filter(Boolean)
        .slice(0, 12)

      if (!researchText) {
        console.log('  [INFO] Keine Suchergebnisse zurückgegeben.')
        continue
      }

      // Schritt B: Strukturierte JSON-Extraktion aus dem Recherche-Ergebnis
      const structPrompt = `Wandle die folgende Recherche-Liste in striktes JSON gemäß Schema um.
Heutiges Datum: ${todayIso}.
Übernimm NUR Events mit einem eindeutigen, konkreten Datum >= ${todayIso} (Format YYYY-MM-DD).
Keine erfundenen Termine, keine vagen Zeiträume wie "im Sommer".
Falls eine Quellen-URL passt, nutze sie; gefundene Quellen-URLs: ${groundingUrls.join(', ') || 'keine'}.

Recherche-Text:
${researchText}`

      const structResp = await callGemini({
        contents: [{ role: 'user', parts: [{ text: structPrompt }] }],
        generationConfig: {
          temperature: 0.0,
          responseMimeType: 'application/json',
          responseSchema: CRAWLER_SCHEMA,
        },
      })

      const rawJson = structResp.candidates?.[0]?.content?.parts?.[0]?.text
      if (!rawJson) continue
      const parsed = JSON.parse(rawJson)
      const list = Array.isArray(parsed.events) ? parsed.events : []
      console.log(`  [Websuche] ${list.length} strukturierte Event-Kandidaten extrahiert.`)
      allExtracted.push(...list)
    } catch (err) {
      console.warn(
        `  [WARN] Websuche "${q.label}" fehlgeschlagen: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    }
  }

  return allExtracted
}

/**
 * Stufe 2: Extraktion aus einer direkt geladenen regionalen Webseite
 */
async function extractEventsFromPageWithGemini(source, pageText, effectiveUrl, todayIso) {
  const prompt = `Du analysierst eine regionale Webseite aus dem Rheingau-Taunus-Kreis / Untertaunus für den THW Ortsverband Heidenrod.
Heutiges Datum: ${todayIso}.
Quelle: ${source.name} (${effectiveUrl}), Standard-Organisation: ${source.organization}, Region: ${source.region}.

Extrahiere NUR zukünftige (Datum >= ${todayIso}), ÖFFENTLICHE Blaulicht-Veranstaltungen von Hilfsorganisationen (Feuerwehr, THW, DRK, DLRG, ASB, Malteser), wie Tage der offenen Tür, Sommer-/Herbstfeste, Jubiläen, Fahrzeugschauen oder öffentliche Schauübungen.
Ignoriere interne Dienstabende, Mitgliederversammlungen, reine Blutspendetermine und vergangene Termine.
Wenn keine passenden öffentlichen Events gefunden werden, gib {"events": []} zurück.
Format:
- date: YYYY-MM-DD
- startTime / endTime: HH:MM (24h, falls unbekannt startTime "11:00" und endTime "")
- sourceUrl: konkreter Link falls vorhanden, sonst "${effectiveUrl}"

Webseitentext:
${pageText}`

  try {
    const json = await callGemini({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: CRAWLER_SCHEMA,
      },
    })
    const raw = json.candidates?.[0]?.content?.parts?.[0]?.text
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed.events) ? parsed.events : []
  } catch (err) {
    console.warn(
      `  [WARN] Gemini Fehler bei ${source.name}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    )
    return []
  }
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

function buildValidatedCandidate(raw, fallback, todayIso, todayGerman) {
  const date = String(raw.date || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayIso) return null

  const title = String(raw.title || '').trim()
  if (!title || title.length < 4) return null
  if (EXCLUDE_TITLE_REGEX.test(title)) return null

  const organization = VALID_ORGS.has(raw.organization)
    ? raw.organization
    : fallback.organization || 'Sonstige'
  const eventType = VALID_EVENT_TYPES.has(raw.eventType)
    ? raw.eventType
    : 'Sonstiges'

  const startTime = /^\d{1,2}:\d{2}$/.test(String(raw.startTime || '').trim())
    ? String(raw.startTime).trim().padStart(5, '0')
    : '11:00'

  const endTime = /^\d{1,2}:\d{2}$/.test(String(raw.endTime || '').trim())
    ? String(raw.endTime).trim().padStart(5, '0')
    : undefined

  const sourceUrl = String(raw.sourceUrl || fallback.sourceUrl || '').trim()

  return {
    id: `evt-crawl-${date}-${crypto.randomUUID().slice(0, 8)}`,
    title,
    date,
    startTime,
    ...(endTime ? { endTime } : {}),
    organization,
    organizerName: String(raw.organizerName || fallback.organizerName || organization).trim(),
    location: String(raw.location || fallback.location || 'Untertaunus').trim(),
    eventType,
    ...(sourceUrl.startsWith('http') ? { sourceUrl } : {}),
    ovStatus: 'Offen / Zu prüfen',
    notes: `Automatisch per Wochen-Crawler gefunden (${todayGerman}) – bitte prüfen`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

async function main() {
  const today = new Date()
  const todayIso = today.toISOString().slice(0, 10)
  const todayGerman = new Intl.DateTimeFormat('de-DE').format(today)

  console.log(
    `[Crawler] Starte Blaulicht-Radar Untertaunus Crawl (${todayIso}, Modell: ${GEMINI_MODEL})${
      DRY_RUN ? ' [DRY-RUN]' : ''
    }`,
  )

  const sources = JSON.parse(await fs.readFile(SOURCES_PATH, 'utf-8'))
  const existingEvents = JSON.parse(await fs.readFile(EVENTS_PATH, 'utf-8'))
  const enabledSources = sources.filter((s) => s.enabled)

  console.log(
    `[Crawler] ${enabledSources.length} aktive Quellen, ${existingEvents.length} bestehende Events.`,
  )

  const mergedEvents = [...existingEvents]
  let addedCount = 0

  const tryAdd = (raw, fallback) => {
    const candidate = buildValidatedCandidate(raw, fallback, todayIso, todayGerman)
    if (!candidate || isDuplicateEvent(mergedEvents, candidate)) return
    mergedEvents.push(candidate)
    addedCount += 1
    console.log(`  + NEU: [${candidate.date}] ${candidate.title} (${candidate.location})`)
  }

  // Stufe 1: Live-Websuche via Gemini Google Search Grounding
  if (GEMINI_API_KEY) {
    console.log('\n=== Stufe 1: Live-Websuche (Google Search Grounding) ===')
    const searchCandidates = await discoverEventsViaGoogleSearch(todayIso)
    for (const raw of searchCandidates) {
      tryAdd(raw, {
        organization: 'Sonstige',
        organizerName: '',
        location: 'Rheingau-Taunus / Untertaunus',
        sourceUrl: '',
      })
    }
  } else {
    console.warn(
      '[Crawler] Hinweis: GEMINI_API_KEY ist nicht gesetzt. Überspringe Websuche & KI-Extraktion.',
    )
  }

  // Stufe 2: Direkte regionale Quellen inkl. Kalender-Unterseiten
  console.log('\n=== Stufe 2: Regionale Quellen (inkl. Kalender-Unterseiten) ===')
  for (const source of enabledSources) {
    console.log(`→ Prüfe ${source.name} (${source.url}) ...`)
    const content = await fetchSourceContent(source)
    if (!content) continue

    if (!RELEVANCE_REGEX.test(content.text)) {
      console.log('  [INFO] Keine Event-Stichwörter auf dieser Seite gefunden.')
      continue
    }

    if (!GEMINI_API_KEY) {
      console.log('  [OK] Relevante Stichwörter gefunden (ohne GEMINI_API_KEY).')
      continue
    }

    const candidates = await extractEventsFromPageWithGemini(
      source,
      content.text,
      content.effectiveUrl,
      todayIso,
    )
    console.log(`  [KI] ${candidates.length} potenzielle Events erkannt.`)

    for (const raw of candidates) {
      tryAdd(raw, {
        organization: source.organization,
        organizerName: source.name,
        location: source.region,
        sourceUrl: content.effectiveUrl,
      })
    }
  }

  console.log(`\n[Crawler] Fertig. Neu gefundene Events: ${addedCount}`)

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
