import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  PenLine,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { getServerCapabilities } from '../services/eventService'
import {
  extractEventLocallyFromText,
  extractEventWithGemini,
  getStoredGeminiApiKey,
  hasEnvGeminiApiKey,
  saveGeminiApiKey,
} from '../services/geminiService'
import {
  EVENT_TYPE_OPTIONS,
  ORGANIZATION_OPTIONS,
  OV_STATUS_OPTIONS,
  type EventType,
  type NewBlaulichtEvent,
  type OrganizationType,
  type OvStatus,
} from '../types/event'

type ModalTab = 'text' | 'image' | 'manual'

interface ImportEventModalProps {
  isOpen: boolean
  onClose: () => void
  onSaveEvent: (event: NewBlaulichtEvent) => Promise<void>
}

const SAMPLE_POST_TEXT = `🚒 Tag der offenen Tür bei der Freiwilligen Feuerwehr Heidenrod-Laufenselden!
Am Samstag, 14.08.2027 von 11:00 bis 19:00 Uhr öffnen wir am Feuerwehrgerätehaus Laufenselden (Heidenrod) unsere Tore.
Freut euch auf Fahrzeugschau, Jugendfeuerwehr-Übung um 14:30 Uhr, Hüpfburg und Kaffee & Kuchen.
Weitere Infos: https://www.feuerwehr-heidenrod.de`

const EMPTY_FORM: NewBlaulichtEvent = {
  title: '',
  date: '2027-06-01',
  startTime: '11:00',
  endTime: '18:00',
  organization: 'Feuerwehr',
  organizerName: '',
  location: '',
  eventType: 'Tag der offenen Tür',
  sourceUrl: '',
  ovStatus: 'Offen / Zu prüfen',
  notes: '',
}

export function ImportEventModal({
  isOpen,
  onClose,
  onSaveEvent,
}: ImportEventModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('text')
  const [rawText, setRawText] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)

  const [apiKey, setApiKey] = useState('')
  const [serverGeminiActive, setServerGeminiActive] = useState(false)
  const [showApiKeySettings, setShowApiKeySettings] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [aiBanner, setAiBanner] = useState<string | null>(null)

  const [form, setForm] = useState<NewBlaulichtEvent>(EMPTY_FORM)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      setApiKey(getStoredGeminiApiKey())
      setErrorMsg(null)
      setAiBanner(null)
      getServerCapabilities().then((caps) => {
        setServerGeminiActive(caps.apiAvailable && caps.geminiConfigured)
      })
    }
  }, [isOpen])

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
    }
  }, [imagePreviewUrl])

  if (!isOpen) return null

  const resetAndClose = () => {
    setRawText('')
    setImageFile(null)
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
    setImagePreviewUrl(null)
    setForm(EMPTY_FORM)
    setErrorMsg(null)
    setAiBanner(null)
    setActiveTab('text')
    onClose()
  }

  const handleFileSelected = (file: File | null) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Bitte wähle eine Bilddatei (PNG, JPG oder WebP).')
      return
    }
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
    setImageFile(file)
    setImagePreviewUrl(URL.createObjectURL(file))
    setErrorMsg(null)
  }

  const applyExtractedToForm = (
    extracted: Awaited<ReturnType<typeof extractEventWithGemini>>,
    sourceLabel: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      title: extracted.title || prev.title,
      date: extracted.date || prev.date,
      startTime: extracted.startTime || prev.startTime,
      endTime: extracted.endTime ?? '',
      organization: extracted.organization || prev.organization,
      organizerName: extracted.organizerName || prev.organizerName,
      location: extracted.location || prev.location,
      eventType: extracted.eventType || prev.eventType,
      sourceUrl: extracted.sourceUrl || '',
      notes: extracted.notes || '',
    }))
    setAiBanner(sourceLabel)
    setActiveTab('manual')
  }

  const handleGeminiExtract = async () => {
    setErrorMsg(null)
    setIsAnalyzing(true)
    try {
      if (apiKey.trim() && !hasEnvGeminiApiKey()) {
        saveGeminiApiKey(apiKey)
      }
      const result = await extractEventWithGemini({
        text: activeTab === 'text' ? rawText : undefined,
        imageFile: activeTab === 'image' ? imageFile : undefined,
        apiKey,
      })
      applyExtractedToForm(
        result,
        'Mit Gemini KI erkannt – bitte Daten kurz prüfen und speichern.',
      )
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'KI-Analyse fehlgeschlagen. Bitte prüfe API-Key und Eingabe.',
      )
      if (!apiKey.trim()) {
        setShowApiKeySettings(true)
      }
    } finally {
      setIsAnalyzing(false)
    }
  }

  const handleLocalQuickParse = () => {
    if (!rawText.trim()) {
      setErrorMsg('Bitte füge zuerst einen Veranstaltungstext ein.')
      return
    }
    setErrorMsg(null)
    const result = extractEventLocallyFromText(rawText)
    applyExtractedToForm(
      result,
      'Per Offline-Schnellparser vorausgefüllt – bitte Angaben prüfen.',
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title.trim() || !form.date || !form.location.trim()) {
      setErrorMsg('Bitte fülle mindestens Titel, Datum und Ort aus.')
      return
    }
    setErrorMsg(null)
    setIsSaving(true)
    try {
      await onSaveEvent({
        ...form,
        title: form.title.trim(),
        organizerName: form.organizerName.trim() || form.organization,
        location: form.location.trim(),
        sourceUrl: form.sourceUrl?.trim() || undefined,
        endTime: form.endTime?.trim() || undefined,
        notes: form.notes.trim(),
      })
      resetAndClose()
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Event konnte nicht gespeichert werden.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose()
      }}
    >
      <div className="glass-modal flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#003399] text-white shadow-sm shadow-[#003399]/25">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="import-modal-title"
                className="text-base font-bold tracking-tight text-slate-900"
              >
                Event hinzufügen & KI-Import
              </h2>
              <p className="text-xs text-slate-500">
                Flyer oder Text per Gemini auslesen – oder manuell eintragen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Schließen"
            className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-slate-200/60 bg-slate-50/70 px-5 py-3 sm:px-6">
          {(
            [
              { id: 'text', label: 'KI: Text', icon: FileText },
              { id: 'image', label: 'KI: Flyer-Bild', icon: ImageIcon },
              { id: 'manual', label: 'Formular', icon: PenLine },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id)
                  setErrorMsg(null)
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#003399] text-white shadow-sm shadow-[#003399]/20'
                    : 'bg-white/80 text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {errorMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50/90 p-3 text-xs font-medium text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* API Key Toggle for KI Tabs */}
          {activeTab !== 'manual' && (
            <div className="mb-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <KeyRound className="h-3.5 w-3.5 text-[#003399]" />
                  <span>
                    Gemini KI:{' '}
                    {serverGeminiActive ? (
                      <strong className="text-emerald-700">
                        Server-KI aktiv (kein eigener Key nötig)
                      </strong>
                    ) : apiKey ? (
                      <strong className="text-emerald-700">Key hinterlegt</strong>
                    ) : (
                      <strong className="text-amber-700">Nicht gesetzt</strong>
                    )}
                  </span>
                </div>
                {!serverGeminiActive && !hasEnvGeminiApiKey() && (
                  <button
                    type="button"
                    onClick={() => setShowApiKeySettings((s) => !s)}
                    className="text-xs font-semibold text-[#003399] hover:underline cursor-pointer"
                  >
                    {showApiKeySettings ? 'Ausblenden' : 'Key konfigurieren'}
                  </button>
                )}
              </div>

              {showApiKeySettings && !serverGeminiActive && !hasEnvGeminiApiKey() && (
                <div className="mt-2.5 flex gap-2">
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="AIza... (wird lokal im Browser gespeichert)"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      saveGeminiApiKey(apiKey)
                      setShowApiKeySettings(false)
                    }}
                    className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 cursor-pointer"
                  >
                    Speichern
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 1: KI Text Import */}
          {activeTab === 'text' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="ki-raw-text"
                  className="text-xs font-semibold text-slate-700"
                >
                  Facebook-Post, Pressemitteilung oder Nachricht einfügen
                </label>
                <button
                  type="button"
                  onClick={() => setRawText(SAMPLE_POST_TEXT)}
                  className="text-xs font-semibold text-[#003399] hover:underline cursor-pointer"
                >
                  Beispieltext laden
                </button>
              </div>
              <textarea
                id="ki-raw-text"
                rows={6}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="z. B. 'Am 14.08.2027 lädt die FFW Laufenselden von 11 bis 19 Uhr zum Tag der offenen Tür am Gerätehaus ein...'"
                className="w-full rounded-2xl border border-slate-200 bg-white/90 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#003399]/50 focus:outline-none focus:ring-4 focus:ring-[#003399]/10"
              />

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={isAnalyzing || !rawText.trim()}
                  onClick={handleGeminiExtract}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#003399] px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#003399]/25 transition-all hover:bg-[#00287a] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Gemini analysiert...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Mit Gemini auslesen
                    </>
                  )}
                </button>

                {!serverGeminiActive && !apiKey && (
                  <button
                    type="button"
                    disabled={!rawText.trim()}
                    onClick={handleLocalQuickParse}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-[#003399]/30 hover:text-[#003399] disabled:opacity-50 cursor-pointer"
                  >
                    Schnell-Parser (ohne Key)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: KI Image/Flyer Import */}
          {activeTab === 'image' && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
                className="hidden"
              />

              {imagePreviewUrl ? (
                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                  <img
                    src={imagePreviewUrl}
                    alt="Hochgeladener Event-Flyer"
                    className="max-h-64 w-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setImageFile(null)
                      URL.revokeObjectURL(imagePreviewUrl)
                      setImagePreviewUrl(null)
                    }}
                    className="absolute right-2.5 top-2.5 rounded-full bg-slate-900/70 p-1.5 text-white hover:bg-slate-900 cursor-pointer"
                    aria-label="Bild entfernen"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    handleFileSelected(e.dataTransfer.files?.[0] || null)
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300/90 bg-white/75 px-6 py-10 text-center transition-colors hover:border-[#003399]/50 hover:bg-[#003399]/3"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#003399]/10 text-[#003399]">
                    <Upload className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-800">
                    Flyer oder Screenshot hier ablegen
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    oder tippen zum Auswählen (PNG, JPG, WebP)
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={isAnalyzing || !imageFile}
                onClick={handleGeminiExtract}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#003399] px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#003399]/25 transition-all hover:bg-[#00287a] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Gemini liest Flyer aus...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Flyer mit Gemini analysieren
                  </>
                )}
              </button>
            </div>
          )}

          {/* TAB 3: Manual / Review Form */}
          {activeTab === 'manual' && (
            <form id="event-form" onSubmit={handleSubmit} className="space-y-3.5">
              {aiBanner && (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  {aiBanner}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Event-Titel *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="z. B. Tag der offenen Tür FFW Kemel"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none focus:ring-4 focus:ring-[#003399]/10"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Datum *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Beginn *
                  </label>
                  <input
                    type="time"
                    required
                    value={form.startTime}
                    onChange={(e) =>
                      setForm({ ...form, startTime: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Ende (optional)
                  </label>
                  <input
                    type="time"
                    value={form.endTime || ''}
                    onChange={(e) =>
                      setForm({ ...form, endTime: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Organisation *
                  </label>
                  <select
                    value={form.organization}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        organization: e.target.value as OrganizationType,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  >
                    {ORGANIZATION_OPTIONS.map((org) => (
                      <option key={org} value={org}>
                        {org}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Veranstalter (Name)
                  </label>
                  <input
                    type="text"
                    value={form.organizerName}
                    onChange={(e) =>
                      setForm({ ...form, organizerName: e.target.value })
                    }
                    placeholder="z. B. FFW Heidenrod-Kemel"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Ort / Gemeinde *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    placeholder="z. B. Heidenrod-Kemel, Gerätehaus"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Event-Art
                  </label>
                  <select
                    value={form.eventType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        eventType: e.target.value as EventType,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  >
                    {EVENT_TYPE_OPTIONS.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    OV Heidenrod Status
                  </label>
                  <select
                    value={form.ovStatus}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        ovStatus: e.target.value as OvStatus,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  >
                    {OV_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Link zur Quelle (optional)
                  </label>
                  <input
                    type="url"
                    value={form.sourceUrl || ''}
                    onChange={(e) =>
                      setForm({ ...form, sourceUrl: e.target.value })
                    }
                    placeholder="https://..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Interne OV-Notiz (optional)
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="z. B. Ansprechpartner: Max, GKW angefragt"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003399]/50 focus:outline-none"
                />
              </div>
            </form>
          )}
        </div>

        {/* Footer for Manual Form */}
        {activeTab === 'manual' && (
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/70 bg-slate-50/60 px-5 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              form="event-form"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#003399] px-5 py-2 text-xs font-semibold text-white shadow-sm shadow-[#003399]/25 hover:bg-[#00287a] disabled:opacity-50 cursor-pointer sm:text-sm"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Event speichern
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
