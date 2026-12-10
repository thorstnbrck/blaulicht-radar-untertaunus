import { getServerCapabilities, ovPinService } from './eventService'
import type {
  EventType,
  ExtractedEventData,
  OrganizationType,
} from '../types/event'

const GEMINI_KEY_STORAGE = 'blaulicht_radar_gemini_api_key'
const GEMINI_MODEL = 'gemini-3.5-flash-lite'
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

export function getStoredGeminiApiKey(): string {
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim()
  if (envKey) return envKey
  try {
    return (window.localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim()
  } catch {
    return ''
  }
}

export function saveGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim()
    if (trimmed) {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, trimmed)
    } else {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE)
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasEnvGeminiApiKey(): boolean {
  return Boolean((import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim())
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const base64 = result.includes(',') ? result.split(',')[1] : result
      resolve(base64)
    }
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })
}

const EXTRACTION_PROMPT = `Du bist ein präziser Assistent für den THW Ortsverband Heidenrod (Region Rheingau-Taunus / Untertaunus).
Extrahiere aus dem folgenden Text oder Flyer-Bild alle relevanten Veranstaltungsdaten für ein Blaulicht-Event (Feuerwehr, THW, DRK, DLRG, ASB, Malteser oder sonstige Hilfsorganisation).

Regeln:
- "date" im Format YYYY-MM-DD (wenn kein Jahr genannt wird, nimm 2027 an).
- "startTime" und "endTime" im Format HH:MM (24h). Falls keine Endzeit erkennbar ist, lasse endTime leer.
- "organization" muss EXAKT einer dieser Werte sein: "Feuerwehr", "THW", "DRK", "DLRG", "ASB", "Malteser", "Sonstige".
- "eventType" muss EXAKT einer dieser Werte sein: "Tag der offenen Tür", "Sommerfest", "Jubiläum", "Fahrzeugschau", "Übung / Vorführung", "Sonstiges".
- "organizerName" ist der konkrete Name des Veranstalters (z. B. "FFW Heidenrod-Kemel", "DRK OV Bad Schwalbach").
- "location" enthält Ort/Gemeinde und ggf. Treffpunkt/Gerätehaus (z. B. "Taunusstein-Hahn, Feuerwehrgerätehaus").
- "sourceUrl" nur setzen, wenn eine URL im Text/Bild vorkommt.
- "notes" darf eine sehr kurze, hilfreiche Zusammenfassung besonderer Highlights enthalten (z. B. "Festzug 14 Uhr, Fahrzeugausstellung"), maximal 1 Satz.
Antworte ausschließlich mit validem JSON gemäß Schema.`

const RESPONSE_SCHEMA = {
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
    notes: { type: 'STRING' },
  },
  required: ['title', 'organization', 'eventType'],
}

export async function extractEventWithGemini(params: {
  text?: string
  imageFile?: File | null
  apiKey?: string
}): Promise<ExtractedEventData> {
  // 1. Prefer secure server-side Gemini proxy when running on Render / Node server with GEMINI_API_KEY
  const caps = await getServerCapabilities()
  if (caps.apiAvailable && caps.geminiConfigured) {
    let imageBase64: string | undefined
    let imageMimeType: string | undefined
    if (params.imageFile) {
      imageBase64 = await fileToBase64(params.imageFile)
      imageMimeType = params.imageFile.type || 'image/jpeg'
    }
    const res = await fetch('/api/ai/extract', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-ov-pin': ovPinService.getActivePin(),
      },
      body: JSON.stringify({
        text: params.text,
        imageBase64,
        imageMimeType,
      }),
    })
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(err.error || `Server-KI Fehler (${res.status})`)
    }
    const data = (await res.json()) as { extracted: ExtractedEventData }
    return sanitizeExtractedData(data.extracted)
  }

  // 2. Fallback: Direct client-side Gemini API call using user/env API key
  const apiKey = (params.apiKey || getStoredGeminiApiKey()).trim()
  if (!apiKey) {
    throw new Error(
      'Kein Gemini API-Key hinterlegt. Bitte oben im Modal unter "API-Key" eintragen oder VITE_GEMINI_API_KEY setzen.',
    )
  }

  const parts: Array<Record<string, unknown>> = [{ text: EXTRACTION_PROMPT }]

  if (params.text?.trim()) {
    parts.push({ text: `Eingefügter Veranstaltungstext:\n${params.text.trim()}` })
  }

  if (params.imageFile) {
    const base64Data = await fileToBase64(params.imageFile)
    parts.push({
      inlineData: {
        mimeType: params.imageFile.type || 'image/jpeg',
        data: base64Data,
      },
    })
  }

  if (parts.length === 1) {
    throw new Error('Bitte füge einen Text ein oder lade ein Flyer-Bild hoch.')
  }

  const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    }),
  })

  if (!response.ok) {
    let detail = `HTTP ${response.status}`
    try {
      const errJson = (await response.json()) as { error?: { message?: string } }
      if (errJson.error?.message) detail = errJson.error.message
    } catch {
      // keep status text
    }
    throw new Error(`Gemini API Fehler: ${detail}`)
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> }
    }>
  }

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text
  if (!rawText) {
    throw new Error('Gemini hat keine verwertbaren Daten zurückgegeben.')
  }

  const parsed = JSON.parse(rawText) as ExtractedEventData
  return sanitizeExtractedData(parsed)
}

function sanitizeExtractedData(data: ExtractedEventData): ExtractedEventData {
  const validOrgs: OrganizationType[] = [
    'Feuerwehr',
    'THW',
    'DRK',
    'DLRG',
    'ASB',
    'Malteser',
    'Sonstige',
  ]
  const validTypes: EventType[] = [
    'Tag der offenen Tür',
    'Sommerfest',
    'Jubiläum',
    'Fahrzeugschau',
    'Übung / Vorführung',
    'Sonstiges',
  ]

  return {
    title: data.title?.trim() || '',
    date: data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date.trim()) ? data.date.trim() : '',
    startTime:
      data.startTime && /^\d{1,2}:\d{2}$/.test(data.startTime.trim())
        ? data.startTime.trim().padStart(5, '0')
        : '',
    endTime:
      data.endTime && /^\d{1,2}:\d{2}$/.test(data.endTime.trim())
        ? data.endTime.trim().padStart(5, '0')
        : '',
    organization: validOrgs.includes(data.organization as OrganizationType)
      ? data.organization
      : 'Sonstige',
    organizerName: data.organizerName?.trim() || '',
    location: data.location?.trim() || '',
    eventType: validTypes.includes(data.eventType as EventType)
      ? data.eventType
      : 'Sonstiges',
    sourceUrl: data.sourceUrl?.trim() || '',
    notes: data.notes?.trim() || '',
  }
}

/**
 * Lightweight local heuristic fallback for quick text testing when no Gemini API key is configured.
 */
export function extractEventLocallyFromText(text: string): ExtractedEventData {
  const clean = text.trim()
  const lower = clean.toLowerCase()

  let organization: OrganizationType = 'Sonstige'
  if (/(feuerwehr|ffw|freiwillige feuerwehr|gerätehaus)/i.test(clean)) organization = 'Feuerwehr'
  else if (/\bthw\b|technisches hilfswerk/i.test(clean)) organization = 'THW'
  else if (/\bdrk\b|rotes kreuz|deutsches rotes kreuz/i.test(clean)) organization = 'DRK'
  else if (/\bdlrg\b|wasserrettung/i.test(clean)) organization = 'DLRG'
  else if (/\basb\b|arbeiter-samariter/i.test(clean)) organization = 'ASB'
  else if (/malteser/i.test(clean)) organization = 'Malteser'

  let eventType: EventType = 'Sonstiges'
  if (lower.includes('tag der offenen tür')) eventType = 'Tag der offenen Tür'
  else if (lower.includes('jubiläum') || /\d{2,3}\s*jahre/i.test(clean)) eventType = 'Jubiläum'
  else if (lower.includes('sommerfest') || lower.includes('herbstfest')) eventType = 'Sommerfest'
  else if (lower.includes('fahrzeugschau') || lower.includes('blaulichttag')) eventType = 'Fahrzeugschau'
  else if (lower.includes('übung') || lower.includes('vorführung')) eventType = 'Übung / Vorführung'

  // Extract German date DD.MM.YYYY and strip it before matching times
  let date = ''
  let textWithoutDates = clean
  const dateMatch = clean.match(/(\d{1,2})\.(\d{1,2})\.(20\d{2})/)
  if (dateMatch) {
    const [fullMatch, dd, mm, yyyy] = dateMatch
    date = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`
    textWithoutDates = clean.replace(fullMatch, ' ')
  }

  // Extract times like 11:00 - 18:00 or 11.00 Uhr
  const times = Array.from(
    textWithoutDates.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b|\b([01]?\d|2[0-3])\.([0-5]\d)\s*uhr\b/gi),
  ).map((m) => {
    const hh = m[1] ?? m[3]
    const mm = m[2] ?? m[4]
    return `${hh.padStart(2, '0')}:${mm}`
  })
  const startTime = times[0] || '11:00'
  const endTime = times[1] || ''

  // Extract URL
  const urlMatch = clean.match(/https?:\/\/[^\s)]+/i)
  const sourceUrl = urlMatch ? urlMatch[0] : ''

  // Match known Untertaunus locations (most specific first)
  const locations = [
    'Heidenrod-Laufenselden',
    'Heidenrod-Kemel',
    'Taunusstein-Hahn',
    'Taunusstein-Wehen',
    'Taunusstein-Bleidenstadt',
    'Hohenstein-Breithardt',
    'Aarbergen-Michelbach',
    'Heidenrod',
    'Bad Schwalbach',
    'Taunusstein',
    'Aarbergen',
    'Hohenstein',
    'Idstein',
    'Hünstetten',
    'Niedernhausen',
    'Schlangenbad',
    'Eltville',
  ]
  const foundLocation = locations.find((loc) => lower.includes(loc.toLowerCase())) || 'Untertaunus'

  const firstLine = clean.split('\n').map((l) => l.trim()).find(Boolean) || ''
  const title =
    firstLine.length > 5 && firstLine.length <= 80
      ? firstLine
      : `${eventType} ${organization} ${foundLocation}`

  return {
    title,
    date,
    startTime,
    endTime,
    organization,
    organizerName: `${organization} ${foundLocation}`,
    location: foundLocation,
    eventType,
    sourceUrl,
    notes: 'Per lokalem Schnell-Parser erkannt – bitte Angaben prüfen.',
  }
}
