import { useEffect, useState } from 'react'
import {
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Lock,
  MapPin,
  StickyNote,
  Trash2,
} from 'lucide-react'
import {
  OV_STATUS_OPTIONS,
  type BlaulichtEvent,
  type OvStatus,
} from '../types/event'
import { downloadEventIcs } from '../utils/icsExport'
import {
  ORG_STYLES,
  OV_STATUS_STYLES,
  formatGermanDateParts,
} from '../utils/organizationStyles'

interface EventCardProps {
  event: BlaulichtEvent
  isEditUnlocked: boolean
  onRequestUnlock: () => void
  onUpdateStatus: (id: string, status: OvStatus) => void
  onUpdateNotes: (id: string, notes: string) => void
  onDeleteEvent: (id: string) => void
}

export function EventCard({
  event,
  isEditUnlocked,
  onRequestUnlock,
  onUpdateStatus,
  onUpdateNotes,
  onDeleteEvent,
}: EventCardProps) {
  const [noteDraft, setNoteDraft] = useState(event.notes)
  const [justSavedNote, setJustSavedNote] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    setNoteDraft(event.notes)
  }, [event.notes])

  const orgStyle = ORG_STYLES[event.organization]
  const statusStyle = OV_STATUS_STYLES[event.ovStatus]
  const dateParts = formatGermanDateParts(event.date)

  const handleStatusChange = (nextStatus: OvStatus) => {
    if (!isEditUnlocked) {
      onRequestUnlock()
      return
    }
    onUpdateStatus(event.id, nextStatus)
  }

  const commitNote = () => {
    if (!isEditUnlocked) return
    const trimmed = noteDraft.trim()
    if (trimmed !== event.notes) {
      onUpdateNotes(event.id, trimmed)
      setJustSavedNote(true)
      window.setTimeout(() => setJustSavedNote(false), 1800)
    }
  }

  return (
    <article className="glass-card glass-card-hover relative overflow-hidden rounded-[22px] p-4 sm:p-5">
      {/* Subtle organization accent bar */}
      <div
        className={`absolute bottom-4 left-0 top-4 w-1 rounded-r-full ${orgStyle.accentStrip}`}
      />

      <div className="flex flex-col gap-4 pl-2.5 sm:flex-row sm:items-start sm:gap-5">
        {/* Date Pill */}
        <div
          className={`flex shrink-0 items-center justify-between rounded-2xl px-3.5 py-2.5 sm:w-[76px] sm:flex-col sm:justify-center sm:px-2 sm:py-3 ${orgStyle.dateTintBg}`}
        >
          <div className="flex items-baseline gap-2 sm:flex-col sm:items-center sm:gap-0">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider opacity-80 ${orgStyle.dateTintText}`}
            >
              {dateParts.weekday}
            </span>
            <span
              className={`text-2xl font-extrabold leading-tight tracking-tight ${orgStyle.dateTintText}`}
            >
              {dateParts.day}
            </span>
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${orgStyle.dateTintText}`}
            >
              {dateParts.monthShort}
            </span>
          </div>
          <span className="text-xs font-semibold text-slate-600 sm:hidden">
            {event.startTime}
            {event.endTime ? ` – ${event.endTime}` : ''} Uhr
          </span>
        </div>

        {/* Main Content */}
        <div className="min-w-0 flex-1 space-y-3">
          {/* Badges & Title */}
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${orgStyle.badgeBg} ${orgStyle.badgeText} ${orgStyle.badgeBorder}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${orgStyle.dot}`} />
                {event.organization}
              </span>
              <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                {event.eventType}
              </span>
              <span className="text-xs font-medium text-slate-400">·</span>
              <span className="truncate text-xs font-semibold text-slate-600">
                {event.organizerName}
              </span>
            </div>

            <h3 className="mt-1.5 text-base font-bold leading-snug tracking-tight text-slate-900 sm:text-lg">
              {event.title}
            </h3>

            {/* Meta details */}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-slate-600">
              <span className="hidden items-center gap-1.5 sm:inline-flex">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                {event.startTime}
                {event.endTime ? ` – ${event.endTime}` : ''} Uhr
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>{event.location}</span>
              </span>
              {event.sourceUrl && (
                <a
                  href={event.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#003399] hover:underline"
                >
                  Quelle
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {/* Interactive OV Planning Box */}
          <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              {/* OV Status Dropdown */}
              <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2.5">
                <label
                  htmlFor={`status-${event.id}`}
                  className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  OV Heidenrod
                </label>

                <div className="relative flex-1 sm:max-w-xs">
                  <span
                    className={`pointer-events-none absolute left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${statusStyle.dot}`}
                  />
                  <select
                    id={`status-${event.id}`}
                    value={event.ovStatus}
                    onChange={(e) =>
                      handleStatusChange(e.target.value as OvStatus)
                    }
                    className={`select-clean w-full truncate rounded-xl border py-1.5 pl-7 pr-8 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#003399]/20 cursor-pointer ${statusStyle.selectBg} ${statusStyle.selectText} ${statusStyle.selectBorder}`}
                  >
                    {OV_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 opacity-65">
                    {isEditUnlocked ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3 w-3" />
                    )}
                  </span>
                </div>
              </div>

              {/* Actions: .ics + Delete */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadEventIcs(event)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:border-[#003399]/35 hover:text-[#003399] active:scale-[0.98] cursor-pointer sm:flex-initial"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-[#003399]" />
                  Als .ics speichern
                </button>

                {isEditUnlocked && (
                  confirmDelete ? (
                    <div className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2 py-1 text-xs">
                      <button
                        type="button"
                        onClick={() => onDeleteEvent(event.id)}
                        className="font-bold text-red-700 hover:underline cursor-pointer"
                      >
                        Löschen?
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="ml-1 text-slate-500 hover:text-slate-700 cursor-pointer"
                      >
                        Nein
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      title="Event entfernen"
                      aria-label="Event entfernen"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-transparent text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Notes Row */}
            <div className="mt-2.5 flex items-start gap-2 border-t border-slate-200/60 pt-2.5">
              <StickyNote className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400" />
              {isEditUnlocked ? (
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    onBlur={commitNote}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur()
                      }
                    }}
                    placeholder="Interne Notiz (z. B. Ansprechpartner: Max, GKW angefragt)..."
                    aria-label={`Notiz für ${event.title}`}
                    className="w-full rounded-lg border border-transparent bg-white/75 px-2.5 py-1 text-xs text-slate-700 placeholder:text-slate-400 transition-colors focus:border-[#003399]/35 focus:bg-white focus:outline-none"
                  />
                  {justSavedNote && (
                    <span className="pointer-events-none absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <Check className="h-3 w-3" />
                      Gespeichert
                    </span>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onRequestUnlock}
                  className="group flex flex-1 items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 text-left text-xs text-slate-600 transition-colors hover:bg-white/80 cursor-pointer"
                >
                  <span className={event.notes ? '' : 'italic text-slate-400'}>
                    {event.notes || 'Noch keine OV-Notiz hinterlegt'}
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold text-slate-400 opacity-0 transition-opacity group-hover:opacity-100">
                    PIN zum Bearbeiten
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  )
}
