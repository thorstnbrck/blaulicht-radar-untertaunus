import { CalendarDays, CheckCircle2, Clock, Truck } from 'lucide-react'
import type { BlaulichtEvent, OvStatus } from '../types/event'

interface StatsStripProps {
  events: BlaulichtEvent[]
  activeStatusFilter: OvStatus | 'Alle'
  onSelectStatusFilter: (status: OvStatus | 'Alle') => void
}

export function StatsStrip({
  events,
  activeStatusFilter,
  onSelectStatusFilter,
}: StatsStripProps) {
  const totalCount = events.length
  const withTechCount = events.filter(
    (e) => e.ovStatus === 'Mit Fahrzeug / Technik vor Ort',
  ).length
  const plannedCount = events.filter(
    (e) => e.ovStatus === 'Teilnahme geplant',
  ).length
  const openCount = events.filter(
    (e) => e.ovStatus === 'Offen / Zu prüfen',
  ).length

  const cards: Array<{
    label: string
    count: number
    filterValue: OvStatus | 'Alle'
    icon: typeof CalendarDays
    iconBg: string
    iconColor: string
    activeRing: string
  }> = [
    {
      label: 'Termine gesamt',
      count: totalCount,
      filterValue: 'Alle',
      icon: CalendarDays,
      iconBg: 'bg-slate-100',
      iconColor: 'text-slate-700',
      activeRing: 'ring-2 ring-slate-400/60',
    },
    {
      label: 'Mit Technik vor Ort',
      count: withTechCount,
      filterValue: 'Mit Fahrzeug / Technik vor Ort',
      icon: Truck,
      iconBg: 'bg-[#003399]/10',
      iconColor: 'text-[#003399]',
      activeRing: 'ring-2 ring-[#003399]/60',
    },
    {
      label: 'Teilnahme geplant',
      count: plannedCount,
      filterValue: 'Teilnahme geplant',
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50',
      iconColor: 'text-emerald-600',
      activeRing: 'ring-2 ring-emerald-500/60',
    },
    {
      label: 'Offen / Zu prüfen',
      count: openCount,
      filterValue: 'Offen / Zu prüfen',
      icon: Clock,
      iconBg: 'bg-amber-50',
      iconColor: 'text-amber-600',
      activeRing: 'ring-2 ring-amber-500/60',
    },
  ]

  return (
    <section
      aria-label="Übersicht Kennzahlen"
      className="grid grid-cols-2 gap-3 sm:grid-cols-4"
    >
      {cards.map((card) => {
        const Icon = card.icon
        const isActive = activeStatusFilter === card.filterValue
        return (
          <button
            key={card.label}
            type="button"
            onClick={() =>
              onSelectStatusFilter(
                isActive && card.filterValue !== 'Alle'
                  ? 'Alle'
                  : card.filterValue,
              )
            }
            className={`glass-card glass-card-hover flex items-center gap-3 rounded-[20px] p-3.5 text-left cursor-pointer sm:p-4 ${
              isActive && card.filterValue !== 'Alle' ? card.activeRing : ''
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${card.iconBg} ${card.iconColor}`}
            >
              <Icon className="h-5 w-5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="text-xl font-extrabold leading-none tracking-tight text-slate-900">
                {card.count}
              </div>
              <div className="mt-1 truncate text-[11px] font-medium text-slate-500 sm:text-xs">
                {card.label}
              </div>
            </div>
          </button>
        )
      })}
    </section>
  )
}
