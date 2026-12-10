import { SEED_EVENTS } from '../data/seedEvents'
import type { BlaulichtEvent, NewBlaulichtEvent } from '../types/event'

const STORAGE_KEY = 'blaulicht_radar_events_v1'
const PIN_SESSION_KEY = 'blaulicht_radar_edit_pin'
const DEFAULT_OV_PIN = '1953'

export interface ServerCapabilities {
  apiAvailable: boolean
  storage: 'github' | 'local-file' | 'localStorage'
  geminiConfigured: boolean
}

export interface EventRepository {
  getAll(): Promise<BlaulichtEvent[]>
  create(input: NewBlaulichtEvent): Promise<BlaulichtEvent>
  update(
    id: string,
    patch: Partial<Omit<BlaulichtEvent, 'id' | 'createdAt'>>,
  ): Promise<BlaulichtEvent>
  remove(id: string): Promise<void>
  resetToDefaults(): Promise<BlaulichtEvent[]>
}

function sortChronologically(events: BlaulichtEvent[]): BlaulichtEvent[] {
  return [...events].sort((a, b) => {
    const aKey = `${a.date}T${a.startTime || '00:00'}`
    const bKey = `${b.date}T${b.startTime || '00:00'}`
    return aKey.localeCompare(bKey)
  })
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `evt-${crypto.randomUUID()}`
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export const ovPinService = {
  getExpectedLocalPin(): string {
    const envPin = import.meta.env.VITE_OV_PIN as string | undefined
    return envPin && /^\d{4}$/.test(envPin) ? envPin : DEFAULT_OV_PIN
  },

  getActivePin(): string {
    try {
      return window.sessionStorage.getItem(PIN_SESSION_KEY) || ''
    } catch {
      return ''
    }
  },

  isUnlocked(): boolean {
    return this.getActivePin().length === 4
  },

  async verifyAndUnlock(pin: string): Promise<boolean> {
    const clean = pin.trim()
    try {
      const res = await fetch('/api/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: clean }),
      })
      if (res.ok) {
        window.sessionStorage.setItem(PIN_SESSION_KEY, clean)
        return true
      }
      if (res.status === 401) {
        return false
      }
    } catch {
      // Backend unreachable -> fall back to local verification
    }

    if (clean === this.getExpectedLocalPin()) {
      try {
        window.sessionStorage.setItem(PIN_SESSION_KEY, clean)
      } catch {
        // Ignore sessionStorage errors
      }
      return true
    }
    return false
  },

  lock(): void {
    try {
      window.sessionStorage.removeItem(PIN_SESSION_KEY)
    } catch {
      // Ignore sessionStorage errors
    }
  },
}

let cachedCapabilities: ServerCapabilities | null = null

export async function getServerCapabilities(): Promise<ServerCapabilities> {
  if (cachedCapabilities) return cachedCapabilities
  try {
    const res = await fetch('/api/health', { cache: 'no-store' })
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean
        storage?: 'github' | 'local-file'
        geminiConfigured?: boolean
      }
      if (data.ok) {
        cachedCapabilities = {
          apiAvailable: true,
          storage: data.storage || 'local-file',
          geminiConfigured: Boolean(data.geminiConfigured),
        }
        return cachedCapabilities
      }
    }
  } catch {
    // Backend not running -> static/localStorage fallback
  }

  cachedCapabilities = {
    apiAvailable: false,
    storage: 'localStorage',
    geminiConfigured: false,
  }
  return cachedCapabilities
}

class LocalStorageEventRepository implements EventRepository {
  private readRaw(): BlaulichtEvent[] {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (!raw) {
        this.writeRaw(SEED_EVENTS)
        return SEED_EVENTS
      }
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) {
        this.writeRaw(SEED_EVENTS)
        return SEED_EVENTS
      }
      return parsed as BlaulichtEvent[]
    } catch {
      return SEED_EVENTS
    }
  }

  private writeRaw(events: BlaulichtEvent[]): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(events))
    } catch {
      // Ignore quota errors
    }
  }

  async getAll(): Promise<BlaulichtEvent[]> {
    return sortChronologically(this.readRaw())
  }

  async create(input: NewBlaulichtEvent): Promise<BlaulichtEvent> {
    const now = new Date().toISOString()
    const created: BlaulichtEvent = {
      ...input,
      id: generateId(),
      createdAt: now,
      updatedAt: now,
    }
    const next = sortChronologically([...this.readRaw(), created])
    this.writeRaw(next)
    return created
  }

  async update(
    id: string,
    patch: Partial<Omit<BlaulichtEvent, 'id' | 'createdAt'>>,
  ): Promise<BlaulichtEvent> {
    const current = this.readRaw()
    const index = current.findIndex((item) => item.id === id)
    if (index === -1) {
      throw new Error(`Event mit ID "${id}" nicht gefunden.`)
    }
    const updated: BlaulichtEvent = {
      ...current[index],
      ...patch,
      updatedAt: new Date().toISOString(),
    }
    const next = [...current]
    next[index] = updated
    this.writeRaw(sortChronologically(next))
    return updated
  }

  async remove(id: string): Promise<void> {
    const next = this.readRaw().filter((item) => item.id !== id)
    this.writeRaw(next)
  }

  async resetToDefaults(): Promise<BlaulichtEvent[]> {
    const seeded = sortChronologically(SEED_EVENTS)
    this.writeRaw(seeded)
    return seeded
  }
}

/**
 * Primary repository: talks to /api/events (backed by GitHub data/events.json on Render
 * or local data/events.json in dev) and seamlessly falls back to localStorage if no server is attached.
 */
class HybridGitEventRepository implements EventRepository {
  private fallback = new LocalStorageEventRepository()

  private authHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-ov-pin': ovPinService.getActivePin(),
    }
  }

  async getAll(): Promise<BlaulichtEvent[]> {
    const caps = await getServerCapabilities()
    if (!caps.apiAvailable) return this.fallback.getAll()

    const res = await fetch('/api/events', { cache: 'no-store' })
    if (!res.ok) throw new Error(`Events konnten nicht geladen werden (${res.status})`)
    const data = (await res.json()) as { events: BlaulichtEvent[] }
    return sortChronologically(data.events || [])
  }

  async create(input: NewBlaulichtEvent): Promise<BlaulichtEvent> {
    const caps = await getServerCapabilities()
    if (!caps.apiAvailable) return this.fallback.create(input)

    const res = await fetch('/api/events', {
      method: 'POST',
      headers: this.authHeaders(),
      body: JSON.stringify(input),
    })
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(err.error || `Event konnte nicht gespeichert werden (${res.status})`)
    }
    const data = (await res.json()) as { event: BlaulichtEvent }
    return data.event
  }

  async update(
    id: string,
    patch: Partial<Omit<BlaulichtEvent, 'id' | 'createdAt'>>,
  ): Promise<BlaulichtEvent> {
    const caps = await getServerCapabilities()
    if (!caps.apiAvailable) return this.fallback.update(id, patch)

    const res = await fetch(`/api/events/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: this.authHeaders(),
      body: JSON.stringify(patch),
    })
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(err.error || `Änderung konnte nicht gespeichert werden (${res.status})`)
    }
    const data = (await res.json()) as { event: BlaulichtEvent }
    return data.event
  }

  async remove(id: string): Promise<void> {
    const caps = await getServerCapabilities()
    if (!caps.apiAvailable) return this.fallback.remove(id)

    const res = await fetch(`/api/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: this.authHeaders(),
    })
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(err.error || `Event konnte nicht gelöscht werden (${res.status})`)
    }
  }

  async resetToDefaults(): Promise<BlaulichtEvent[]> {
    const caps = await getServerCapabilities()
    if (!caps.apiAvailable) return this.fallback.resetToDefaults()
    return this.getAll()
  }
}

export const eventService: EventRepository = new HybridGitEventRepository()
