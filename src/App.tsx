import { useEffect, useMemo, useState } from 'react'
import { CalendarX2, Lock, RotateCcw } from 'lucide-react'
import { EventCard } from './components/EventCard'
import { FilterBar } from './components/FilterBar'
import { Header } from './components/Header'
import { ImportEventModal } from './components/ImportEventModal'
import { PinModal } from './components/PinModal'
import { StatsStrip } from './components/StatsStrip'
import { eventService, ovPinService } from './services/eventService'
import type {
  BlaulichtEvent,
  NewBlaulichtEvent,
  OrgFilter,
  OvStatus,
} from './types/event'
import { formatGermanDateParts } from './utils/organizationStyles'

export default function App() {
  const [events, setEvents] = useState<BlaulichtEvent[]>([])
  const [isLoading, setIsLoading] = useState(true)

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [orgFilter, setOrgFilter] = useState<OrgFilter>('Alle')
  const [statusFilter, setStatusFilter] = useState<OvStatus | 'Alle'>('Alle')

  // Access & Modals
  const [isEditUnlocked, setIsEditUnlocked] = useState(() =>
    ovPinService.isUnlocked(),
  )
  const [isPinModalOpen, setIsPinModalOpen] = useState(false)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [pendingActionAfterUnlock, setPendingActionAfterUnlock] = useState<
    'import' | null
  >(null)

  useEffect(() => {
    let active = true
    eventService.getAll().then((loaded) => {
      if (active) {
        setEvents(loaded)
        setIsLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return events.filter((event) => {
      // Org filter
      if (orgFilter !== 'Alle') {
        if (orgFilter === 'Sonstige') {
          if (
            !['ASB', 'Malteser', 'Sonstige'].includes(event.organization)
          ) {
            return false
          }
        } else if (event.organization !== orgFilter) {
          return false
        }
      }

      // OV-Status filter
      if (statusFilter !== 'Alle' && event.ovStatus !== statusFilter) {
        return false
      }

      // Search query (Ort, Titel, Veranstalter, Notiz)
      if (q) {
        const haystack =
          `${event.title} ${event.location} ${event.organizerName} ${event.organization} ${event.eventType} ${event.notes}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }

      return true
    })
  }, [events, orgFilter, statusFilter, searchQuery])

  // Group filtered events by Month + Year for clear chronological scanability
  const groupedByMonth = useMemo(() => {
    const groups: Array<{ monthLabel: string; items: BlaulichtEvent[] }> = []
    for (const evt of filteredEvents) {
      const label = formatGermanDateParts(evt.date).monthYear
      const existing = groups.find((g) => g.monthLabel === label)
      if (existing) {
        existing.items.push(evt)
      } else {
        groups.push({ monthLabel: label, items: [evt] })
      }
    }
    return groups
  }, [filteredEvents])

  const handleToggleLock = () => {
    if (isEditUnlocked) {
      ovPinService.lock()
      setIsEditUnlocked(false)
    } else {
      setPendingActionAfterUnlock(null)
      setIsPinModalOpen(true)
    }
  }

  const handleRequestImport = () => {
    if (isEditUnlocked) {
      setIsImportModalOpen(true)
    } else {
      setPendingActionAfterUnlock('import')
      setIsPinModalOpen(true)
    }
  }

  const handleVerifyPin = async (pin: string) => {
    const ok = await ovPinService.verifyAndUnlock(pin)
    if (ok) {
      setIsEditUnlocked(true)
      setIsPinModalOpen(false)
      if (pendingActionAfterUnlock === 'import') {
        setPendingActionAfterUnlock(null)
        setIsImportModalOpen(true)
      }
    }
    return ok
  }

  const handleUpdateStatus = async (id: string, ovStatus: OvStatus) => {
    const updated = await eventService.update(id, { ovStatus })
    setEvents((prev) => prev.map((e) => (e.id === id ? updated : e)))
  }

  const handleUpdateNotes = async (id: string, notes: string) => {
    const updated = await eventService.update(id, { notes })
    setEvents((prev) => prev.map((e) => (e.id === id ? updated : e)))
  }

  const handleCreateEvent = async (input: NewBlaulichtEvent) => {
    await eventService.create(input)
    const reloaded = await eventService.getAll()
    setEvents(reloaded)
  }

  const handleDeleteEvent = async (id: string) => {
    await eventService.remove(id)
    setEvents((prev) => prev.filter((e) => e.id !== id))
  }

  const handleResetDemoData = async () => {
    const seeded = await eventService.resetToDefaults()
    setEvents(seeded)
  }

  const resetFilters = () => {
    setSearchQuery('')
    setOrgFilter('Alle')
    setStatusFilter('Alle')
  }

  return (
    <div className="min-h-screen pb-16">
      <Header
        isEditUnlocked={isEditUnlocked}
        onToggleLock={handleToggleLock}
        onOpenImport={handleRequestImport}
      />

      <main className="mx-auto max-w-5xl space-y-5 px-4 pt-5 sm:px-6 sm:pt-7">
        {/* Guest-mode gentle banner */}
        {!isEditUnlocked && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#003399]/15 bg-[#003399]/[0.05] px-4 py-2.5 text-xs text-slate-700">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#003399]" />
              <span>
                <strong>Gast-Ansicht aktiv:</strong> Termine lesen &amp; als .ics
                exportieren möglich. Für Änderungen OV-PIN eingeben.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPendingActionAfterUnlock(null)
                setIsPinModalOpen(true)
              }}
              className="font-bold text-[#003399] hover:underline cursor-pointer"
            >
              OV-Modus entsperren
            </button>
          </div>
        )}

        {/* KPI Overview Strip */}
        <StatsStrip
          events={events}
          activeStatusFilter={statusFilter}
          onSelectStatusFilter={setStatusFilter}
        />

        {/* Search & Filter Bar */}
        <FilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          orgFilter={orgFilter}
          onOrgFilterChange={setOrgFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          filteredCount={filteredEvents.length}
          totalCount={events.length}
          onResetFilters={resetFilters}
        />

        {/* Chronological Event List */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="glass-card h-36 animate-pulse rounded-[22px]"
              />
            ))}
          </div>
        ) : groupedByMonth.length === 0 ? (
          <div className="glass-card flex flex-col items-center justify-center rounded-[24px] px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <CalendarX2 className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-base font-bold text-slate-800">
              Keine passenden Termine gefunden
            </h2>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Für deine aktuelle Filter- oder Suchauswahl gibt es derzeit keine
              Einträge im Untertaunus.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-full bg-[#003399] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00287a] cursor-pointer"
            >
              Alle Filter zurücksetzen
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedByMonth.map((group) => (
              <section key={group.monthLabel} className="space-y-3">
                <div className="flex items-center gap-3 px-1">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-slate-500">
                    {group.monthLabel}
                  </h2>
                  <div className="h-px flex-1 bg-slate-200/80" />
                  <span className="text-[11px] font-semibold text-slate-400">
                    {group.items.length}{' '}
                    {group.items.length === 1 ? 'Termin' : 'Termine'}
                  </span>
                </div>

                <div className="space-y-3">
                  {group.items.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      isEditUnlocked={isEditUnlocked}
                      onRequestUnlock={() => {
                        setPendingActionAfterUnlock(null)
                        setIsPinModalOpen(true)
                      }}
                      onUpdateStatus={handleUpdateStatus}
                      onUpdateNotes={handleUpdateNotes}
                      onDeleteEvent={handleDeleteEvent}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* Discreet Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 pt-4 text-xs text-slate-400">
          <span>
            Blaulicht-Radar Untertaunus · Internes Planungstool THW OV Heidenrod
          </span>
          {isEditUnlocked && (
            <button
              type="button"
              onClick={handleResetDemoData}
              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-[#003399] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Beispieldaten wiederherstellen
            </button>
          )}
        </footer>
      </main>

      <PinModal
        isOpen={isPinModalOpen}
        onClose={() => {
          setIsPinModalOpen(false)
          setPendingActionAfterUnlock(null)
        }}
        onVerify={handleVerifyPin}
      />

      <ImportEventModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSaveEvent={handleCreateEvent}
      />
    </div>
  )
}
