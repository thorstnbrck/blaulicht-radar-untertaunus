import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT_DIR, 'dist')
const LOCAL_EVENTS_PATH = path.join(ROOT_DIR, 'data', 'events.json')

const PORT = Number(process.env.PORT || 3001)
const OV_PIN = (process.env.OV_PIN || process.env.VITE_OV_PIN || '1953').trim()
const GEMINI_API_KEY = (
  process.env.GEMINI_API_KEY ||
  process.env.VITE_GEMINI_API_KEY ||
  ''
).trim()
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim()
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || '').trim()
const GITHUB_REPO = (process.env.GITHUB_REPO || '').trim() // e.g. "owner/repo"
const GITHUB_BRANCH = (process.env.GITHUB_BRANCH || 'main').trim()
const GITHUB_EVENTS_PATH = 'data/events.json'
const USE_GITHUB_STORAGE = Boolean(GITHUB_TOKEN && GITHUB_REPO)

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

// Serialize all writes so GitHub SHAs never collide on rapid edits
let writeQueue = Promise.resolve()
function enqueueWrite(task) {
  const next = writeQueue.then(task, task)
  writeQueue = next.catch(() => {})
  return next
}

function sortChronologically(events) {
  return [...events].sort((a, b) => {
    const aKey = `${a.date || ''}T${a.startTime || '00:00'}`
    const bKey = `${b.date || ''}T${b.startTime || '00:00'}`
    return aKey.localeCompare(bKey)
  })
}

// ---------------------------------------------------------------------------
// Storage Adapter: GitHub Contents API (production) or local data/events.json
// ---------------------------------------------------------------------------
async function githubFetchFile() {
  const url = `https://api.github.com/repos/${GITHUB_REPO}/contents/${GITHUB_EVENTS_PATH}?ref=${encodeURIComponent(GITHUB_BRANCH)}`
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'blaulicht-radar-untertaunus',
    },
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`GitHub Lesen fehlgeschlagen (${res.status}): ${errText}`)
  }

  const json = await res.json()
  const decoded = Buffer.from(json.content, 'base64').toString('utf-8')
  const events = JSON.parse(decoded)
  return { events: Array.isArray(events) ? events : [], sha: json.sha }
}

async function githubWriteFile(events, sha, commitMessage) {
  const url = `https://api.github.com/repos/${GITHUB_REPO}/contents/${GITHUB_EVENTS_PATH}`
  const contentBase64 = Buffer.from(
    `${JSON.stringify(sortChronologically(events), null, 2)}\n`,
    'utf-8',
  ).toString('base64')

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'blaulicht-radar-untertaunus',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `${commitMessage} [skip ci]`,
      content: contentBase64,
      sha,
      branch: GITHUB_BRANCH,
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`GitHub Speichern fehlgeschlagen (${res.status}): ${errText}`)
  }
}

async function readEvents() {
  if (USE_GITHUB_STORAGE) {
    const { events } = await githubFetchFile()
    return sortChronologically(events)
  }
  const raw = await fs.readFile(LOCAL_EVENTS_PATH, 'utf-8')
  const parsed = JSON.parse(raw)
  return sortChronologically(Array.isArray(parsed) ? parsed : [])
}

async function mutateEvents(mutator, commitMessage) {
  return enqueueWrite(async () => {
    if (USE_GITHUB_STORAGE) {
      const { events, sha } = await githubFetchFile()
      const { nextEvents, result } = mutator(events)
      await githubWriteFile(nextEvents, sha, commitMessage)
      return result
    }
    const current = await readEvents()
    const { nextEvents, result } = mutator(current)
    await fs.writeFile(
      LOCAL_EVENTS_PATH,
      `${JSON.stringify(sortChronologically(nextEvents), null, 2)}\n`,
      'utf-8',
    )
    return result
  })
}

// ---------------------------------------------------------------------------
// Gemini Multimodal Proxy (keeps GEMINI_API_KEY safely on Render)
// ---------------------------------------------------------------------------
const EXTRACTION_PROMPT = `Du bist ein präziser Assistent für den THW Ortsverband Heidenrod (Region Rheingau-Taunus / Untertaunus).
Extrahiere aus dem folgenden Text oder Flyer-Bild alle relevanten Veranstaltungsdaten für ein Blaulicht-Event (Feuerwehr, THW, DRK, DLRG, ASB, Malteser oder sonstige Hilfsorganisation).

Regeln:
- "date" im Format YYYY-MM-DD (wenn kein Jahr genannt wird, nimm 2027 an).
- "startTime" und "endTime" im Format HH:MM (24h). Falls keine Endzeit erkennbar ist, lasse endTime leer.
- "organization" muss EXAKT einer dieser Werte sein: "Feuerwehr", "THW", "DRK", "DLRG", "ASB", "Malteser", "Sonstige".
- "eventType" muss EXAKT einer dieser Werte sein: "Tag der offenen Tür", "Sommerfest", "Jubiläum", "Fahrzeugschau", "Übung / Vorführung", "Sonstiges".
- "organizerName" ist der konkrete Name des Veranstalters (z. B. "FFW Heidenrod-Kemel").
- "location" enthält Ort/Gemeinde und ggf. Treffpunkt/Gerätehaus.
- "sourceUrl" nur setzen, wenn eine URL im Text/Bild vorkommt.
- "notes" darf eine sehr kurze Zusammenfassung besonderer Highlights enthalten, maximal 1 Satz.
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

async function extractWithServerGemini({ text, imageBase64, imageMimeType }) {
  if (!GEMINI_API_KEY) {
    const err = new Error('Server-seitig ist kein GEMINI_API_KEY konfiguriert.')
    err.statusCode = 503
    throw err
  }

  const parts = [{ text: EXTRACTION_PROMPT }]
  if (text && typeof text === 'string' && text.trim()) {
    parts.push({ text: `Eingefügter Veranstaltungstext:\n${text.trim()}` })
  }
  if (imageBase64 && typeof imageBase64 === 'string') {
    parts.push({
      inlineData: {
        mimeType: imageMimeType || 'image/jpeg',
        data: imageBase64,
      },
    })
  }

  if (parts.length === 1) {
    const err = new Error('Bitte Text oder Flyer-Bild übermitteln.')
    err.statusCode = 400
    throw err
  }

  const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(GEMINI_API_KEY)}`, {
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

  if (!res.ok) {
    const errBody = await res.text()
    const err = new Error(`Gemini API Fehler (${res.status}): ${errBody}`)
    err.statusCode = 502
    throw err
  }

  const data = await res.json()
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text
  if (!rawText) {
    const err = new Error('Gemini lieferte keine auswertbare Antwort.')
    err.statusCode = 502
    throw err
  }
  return JSON.parse(rawText)
}

// ---------------------------------------------------------------------------
// HTTP Helpers
// ---------------------------------------------------------------------------
function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function readJsonBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        const err = new Error('Anfrage zu groß (max. 12 MB).')
        err.statusCode = 413
        reject(err)
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        const err = new Error('Ungültiges JSON im Request-Body.')
        err.statusCode = 400
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function requireValidPin(req, res) {
  const provided = String(req.headers['x-ov-pin'] || '').trim()
  if (provided !== OV_PIN) {
    sendJson(res, 401, { error: 'Ungültiger oder fehlender OV-PIN.' })
    return false
  }
  return true
}

async function serveStatic(req, res, pathname) {
  let targetPath = path.join(DIST_DIR, pathname === '/' ? 'index.html' : pathname)
  if (!targetPath.startsWith(DIST_DIR)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }

  try {
    const stat = await fs.stat(targetPath)
    if (stat.isDirectory()) {
      targetPath = path.join(targetPath, 'index.html')
    }
  } catch {
    // SPA fallback to dist/index.html
    targetPath = path.join(DIST_DIR, 'index.html')
  }

  try {
    const content = await fs.readFile(targetPath)
    const ext = path.extname(targetPath).toLowerCase()
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    })
    res.end(content)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Frontend-Build (dist/) nicht gefunden. Bitte zuerst "npm run build" ausführen.')
  }
}

// ---------------------------------------------------------------------------
// Request Router
// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const pathname = url.pathname
    const method = req.method || 'GET'

    // Health & Capabilities
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        storage: USE_GITHUB_STORAGE ? 'github' : 'local-file',
        geminiConfigured: Boolean(GEMINI_API_KEY),
      })
    }

    // Verify PIN
    if (pathname === '/api/verify-pin' && method === 'POST') {
      const body = await readJsonBody(req)
      const ok = String(body.pin || '').trim() === OV_PIN
      return sendJson(res, ok ? 200 : 401, { ok })
    }

    // GET all events
    if (pathname === '/api/events' && method === 'GET') {
      const events = await readEvents()
      return sendJson(res, 200, { events })
    }

    // POST new event
    if (pathname === '/api/events' && method === 'POST') {
      if (!requireValidPin(req, res)) return
      const body = await readJsonBody(req)
      const now = new Date().toISOString()
      const newEvent = {
        id: `evt-${crypto.randomUUID()}`,
        title: String(body.title || '').trim(),
        date: String(body.date || '').trim(),
        startTime: String(body.startTime || '11:00').trim(),
        endTime: body.endTime ? String(body.endTime).trim() : undefined,
        organization: body.organization || 'Sonstige',
        organizerName: String(body.organizerName || body.organization || 'Unbekannt').trim(),
        location: String(body.location || '').trim(),
        eventType: body.eventType || 'Sonstiges',
        sourceUrl: body.sourceUrl ? String(body.sourceUrl).trim() : undefined,
        ovStatus: body.ovStatus || 'Offen / Zu prüfen',
        notes: String(body.notes || '').trim(),
        createdAt: now,
        updatedAt: now,
      }

      if (!newEvent.title || !newEvent.date || !newEvent.location) {
        return sendJson(res, 400, { error: 'Titel, Datum und Ort sind erforderlich.' })
      }

      const created = await mutateEvents(
        (current) => ({ nextEvents: [...current, newEvent], result: newEvent }),
        `feat(events): add "${newEvent.title}"`,
      )
      return sendJson(res, 201, { event: created })
    }

    // PATCH / DELETE /api/events/:id
    const eventIdMatch = pathname.match(/^\/api\/events\/([^/]+)$/)
    if (eventIdMatch) {
      const eventId = decodeURIComponent(eventIdMatch[1])

      if (method === 'PATCH') {
        if (!requireValidPin(req, res)) return
        const patch = await readJsonBody(req)
        const updated = await mutateEvents((current) => {
          const idx = current.findIndex((e) => e.id === eventId)
          if (idx === -1) {
            const err = new Error('Event nicht gefunden.')
            err.statusCode = 404
            throw err
          }
          const merged = {
            ...current[idx],
            ...patch,
            id: current[idx].id,
            createdAt: current[idx].createdAt,
            updatedAt: new Date().toISOString(),
          }
          const next = [...current]
          next[idx] = merged
          return { nextEvents: next, result: merged }
        }, `chore(events): update "${eventId}"`)
        return sendJson(res, 200, { event: updated })
      }

      if (method === 'DELETE') {
        if (!requireValidPin(req, res)) return
        await mutateEvents((current) => {
          const next = current.filter((e) => e.id !== eventId)
          return { nextEvents: next, result: null }
        }, `chore(events): remove "${eventId}"`)
        return sendJson(res, 200, { ok: true })
      }
    }

    // Server-side Gemini proxy
    if (pathname === '/api/ai/extract' && method === 'POST') {
      if (!requireValidPin(req, res)) return
      const body = await readJsonBody(req)
      const extracted = await extractWithServerGemini(body)
      return sendJson(res, 200, { extracted })
    }

    // Static frontend serving (production)
    if (method === 'GET' || method === 'HEAD') {
      return await serveStatic(req, res, pathname)
    }

    sendJson(res, 404, { error: 'Route nicht gefunden.' })
  } catch (err) {
    const statusCode = err?.statusCode || 500
    console.error('[server error]', err)
    sendJson(res, statusCode, {
      error: err instanceof Error ? err.message : 'Interner Serverfehler.',
    })
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[Blaulicht-Radar] Server läuft auf http://0.0.0.0:${PORT} (Storage: ${
      USE_GITHUB_STORAGE ? `GitHub ${GITHUB_REPO}@${GITHUB_BRANCH}` : 'lokale data/events.json'
    }, Server-Gemini: ${GEMINI_API_KEY ? 'aktiv' : 'nicht gesetzt'})`,
  )
})
