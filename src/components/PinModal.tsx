import { useEffect, useRef, useState } from 'react'
import { Delete, ShieldCheck, X } from 'lucide-react'

interface PinModalProps {
  isOpen: boolean
  onClose: () => void
  onVerify: (pin: string) => Promise<boolean>
}

export function PinModal({ isOpen, onClose, onVerify }: PinModalProps) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)
  const hiddenInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      setPin('')
      setError(false)
      window.setTimeout(() => hiddenInputRef.current?.focus(), 60)
    }
  }, [isOpen])

  if (!isOpen) return null

  const tryPin = async (nextPin: string) => {
    setPin(nextPin)
    setError(false)
    if (nextPin.length === 4) {
      const ok = await onVerify(nextPin)
      if (!ok) {
        setError(true)
        window.setTimeout(() => {
          setPin('')
          setError(false)
          hiddenInputRef.current?.focus()
        }, 480)
      }
    }
  }

  const handleDigitClick = (digit: string) => {
    if (pin.length < 4) {
      tryPin(pin + digit)
    }
  }

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1))
    setError(false)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="glass-modal relative w-full max-w-sm rounded-[28px] p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="absolute right-4 top-4 rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#003399]/10 text-[#003399]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h2
            id="pin-modal-title"
            className="mt-3 text-lg font-bold tracking-tight text-slate-900"
          >
            OV-Bearbeitungsmodus
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Gib den 4-stelligen OV-PIN ein, um Status, Notizen und Termine zu
            bearbeiten.
          </p>

          {/* Accessible keyboard input */}
          <input
            ref={hiddenInputRef}
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 4)
              tryPin(digits)
            }}
            aria-label="4-stelliger PIN-Code"
            className="sr-only"
          />

          {/* 4 visual PIN boxes */}
          <div
            onClick={() => hiddenInputRef.current?.focus()}
            className={`mt-5 flex items-center justify-center gap-3 ${
              error ? 'animate-shake' : ''
            }`}
          >
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length
              return (
                <div
                  key={idx}
                  className={`flex h-13 w-12 items-center justify-center rounded-2xl border-2 text-lg font-bold transition-all ${
                    error
                      ? 'border-red-400 bg-red-50 text-red-600'
                      : filled
                        ? 'border-[#003399] bg-[#003399]/8 text-[#003399]'
                        : 'border-slate-200 bg-white/80 text-slate-400'
                  }`}
                >
                  {filled ? '•' : ''}
                </div>
              )
            })}
          </div>

          {error ? (
            <p className="mt-2.5 text-xs font-semibold text-red-600">
              PIN nicht korrekt – bitte erneut versuchen.
            </p>
          ) : (
            <p className="mt-2.5 text-[11px] font-medium text-slate-400">
              Standard-PIN OV Heidenrod: <span className="font-semibold text-slate-600">1953</span>
            </p>
          )}

          {/* Compact numeric keypad */}
          <div className="mt-5 grid w-full max-w-[240px] grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigitClick(digit)}
                className="flex h-11 items-center justify-center rounded-2xl border border-slate-200/80 bg-white/90 text-base font-bold text-slate-800 transition-all hover:border-[#003399]/30 hover:bg-[#003399]/5 active:scale-95 cursor-pointer"
              >
                {digit}
              </button>
            ))}
            <div />
            <button
              type="button"
              onClick={() => handleDigitClick('0')}
              className="flex h-11 items-center justify-center rounded-2xl border border-slate-200/80 bg-white/90 text-base font-bold text-slate-800 transition-all hover:border-[#003399]/30 hover:bg-[#003399]/5 active:scale-95 cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Letzte Ziffer löschen"
              className="flex h-11 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50/90 text-slate-600 transition-all hover:bg-slate-100 active:scale-95 cursor-pointer"
            >
              <Delete className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
