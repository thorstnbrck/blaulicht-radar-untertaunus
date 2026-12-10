import { ChevronDown, Filter, Search, X } from 'lucide-react'
import {
  ORG_FILTER_OPTIONS,
  OV_STATUS_OPTIONS,
  type OrgFilter,
  type OvStatus,
} from '../types/event'

interface FilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  orgFilter: OrgFilter
  onOrgFilterChange: (value: OrgFilter) => void
  statusFilter: OvStatus | 'Alle'
  onStatusFilterChange: (value: OvStatus | 'Alle') => void
  filteredCount: number
  totalCount: number
  onResetFilters: () => void
}

const ORG_PILL_DOTS: Record<OrgFilter, string> = {
  Alle: 'bg-slate-400',
  Feuerwehr: 'bg-red-500',
  THW: 'bg-[#003399]',
  DRK: 'bg-rose-500',
  DLRG: 'bg-sky-500',
  Sonstige: 'bg-orange-500',
}

export function FilterBar({
  searchQuery,
  onSearchChange,
  orgFilter,
  onOrgFilterChange,
  statusFilter,
  onStatusFilterChange,
  filteredCount,
  totalCount,
  onResetFilters,
}: FilterBarProps) {
  const hasActiveFilters =
    searchQuery.trim() !== '' || orgFilter !== 'Alle' || statusFilter !== 'Alle'

  return (
    <section
      aria-label="Filter und Suche"
      className="glass-card rounded-[22px] p-4 sm:p-5"
    >
      {/* Search + Status Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Suche nach Ort, Titel oder Organisation (z. B. Kemel, DRK)..."
            aria-label="Events durchsuchen"
            className="w-full rounded-2xl border border-slate-200/80 bg-white/85 py-2.5 pl-10 pr-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#003399]/50 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#003399]/10"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Suche leeren"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Status Filter Select */}
        <div className="relative shrink-0 sm:w-64">
          <Filter className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e) =>
              onStatusFilterChange(e.target.value as OvStatus | 'Alle')
            }
            aria-label="Nach OV-Status filtern"
            className="select-clean w-full truncate rounded-2xl border border-slate-200/80 bg-white/85 py-2.5 pl-10 pr-9 text-sm font-medium text-slate-700 focus:border-[#003399]/50 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#003399]/10 cursor-pointer"
          >
            <option value="Alle">Alle OV-Status</option>
            {OV_STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        </div>
      </div>

      {/* Org Filter Pills + Counter */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5">
          {ORG_FILTER_OPTIONS.map((org) => {
            const isSelected = orgFilter === org
            return (
              <button
                key={org}
                type="button"
                onClick={() => onOrgFilterChange(org)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#003399] text-white shadow-sm shadow-[#003399]/25'
                    : 'border border-slate-200/80 bg-white/75 text-slate-600 hover:border-[#003399]/30 hover:bg-white hover:text-slate-900'
                }`}
              >
                {org !== 'Alle' && (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isSelected ? 'bg-white/90' : ORG_PILL_DOTS[org]
                    }`}
                  />
                )}
                {org}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>
            <strong className="font-semibold text-slate-700">
              {filteredCount}
            </strong>{' '}
            von {totalCount} Terminen
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="font-semibold text-[#003399] hover:underline cursor-pointer"
            >
              Zurücksetzen
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
