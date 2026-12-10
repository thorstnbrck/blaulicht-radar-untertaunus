import { Lock, LockOpen, Plus, Radio, Sparkles } from 'lucide-react'

interface HeaderProps {
  isEditUnlocked: boolean
  onToggleLock: () => void
  onOpenImport: () => void
}

export function Header({
  isEditUnlocked,
  onToggleLock,
  onOpenImport,
}: HeaderProps) {
  return (
    <header className="glass-header sticky top-0 z-30">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        {/* Brand */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#003399] text-white shadow-md shadow-[#003399]/25">
            <Radio className="h-5 w-5" strokeWidth={2.2} />
            <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-300 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full border-2 border-white bg-sky-400" />
            </span>
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              Blaulicht-Radar{' '}
              <span className="text-[#003399]">Untertaunus</span>
            </h1>
            <p className="truncate text-xs font-medium text-slate-500">
              THW Ortsverband Heidenrod · Terminplanung
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleLock}
            title={
              isEditUnlocked
                ? 'OV-Bearbeitungsmodus sperren'
                : 'OV-Bearbeitungsmodus per PIN entsperren'
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
              isEditUnlocked
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-700 hover:bg-emerald-100/80'
                : 'border-slate-200/90 bg-white/80 text-slate-600 hover:border-[#003399]/30 hover:text-[#003399]'
            }`}
          >
            {isEditUnlocked ? (
              <>
                <LockOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">OV-Modus aktiv</span>
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Gast-Ansicht</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#003399] px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-[#003399]/30 transition-all hover:bg-[#00287a] active:scale-[0.98] cursor-pointer sm:px-4 sm:text-sm"
          >
            <Sparkles className="hidden h-3.5 w-3.5 text-sky-200 sm:inline" />
            <Plus className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">Event per Flyer/Text importieren</span>
            <span className="sm:hidden">Importieren</span>
          </button>
        </div>
      </div>
    </header>
  )
}
