import type { OrganizationType, OvStatus } from '../types/event'

export interface OrgVisualStyle {
  badgeBg: string
  badgeText: string
  badgeBorder: string
  dot: string
  accentStrip: string
  dateTintBg: string
  dateTintText: string
}

export const ORG_STYLES: Record<OrganizationType, OrgVisualStyle> = {
  Feuerwehr: {
    badgeBg: 'bg-red-50/90',
    badgeText: 'text-red-700',
    badgeBorder: 'border-red-200/80',
    dot: 'bg-red-500',
    accentStrip: 'bg-red-500',
    dateTintBg: 'bg-red-50/80',
    dateTintText: 'text-red-700',
  },
  DRK: {
    badgeBg: 'bg-rose-50/90',
    badgeText: 'text-rose-700',
    badgeBorder: 'border-rose-200/80',
    dot: 'bg-rose-500',
    accentStrip: 'bg-rose-500',
    dateTintBg: 'bg-rose-50/80',
    dateTintText: 'text-rose-700',
  },
  THW: {
    badgeBg: 'bg-[#003399]/10',
    badgeText: 'text-[#003399]',
    badgeBorder: 'border-[#003399]/25',
    dot: 'bg-[#003399]',
    accentStrip: 'bg-[#003399]',
    dateTintBg: 'bg-[#003399]/8',
    dateTintText: 'text-[#003399]',
  },
  DLRG: {
    badgeBg: 'bg-sky-50/90',
    badgeText: 'text-sky-700',
    badgeBorder: 'border-sky-200/80',
    dot: 'bg-sky-500',
    accentStrip: 'bg-sky-500',
    dateTintBg: 'bg-sky-50/80',
    dateTintText: 'text-sky-700',
  },
  ASB: {
    badgeBg: 'bg-orange-50/90',
    badgeText: 'text-orange-700',
    badgeBorder: 'border-orange-200/80',
    dot: 'bg-orange-500',
    accentStrip: 'bg-orange-500',
    dateTintBg: 'bg-orange-50/80',
    dateTintText: 'text-orange-700',
  },
  Malteser: {
    badgeBg: 'bg-red-50/90',
    badgeText: 'text-red-800',
    badgeBorder: 'border-red-200/80',
    dot: 'bg-red-700',
    accentStrip: 'bg-red-700',
    dateTintBg: 'bg-red-50/80',
    dateTintText: 'text-red-800',
  },
  Sonstige: {
    badgeBg: 'bg-slate-100/90',
    badgeText: 'text-slate-700',
    badgeBorder: 'border-slate-200/90',
    dot: 'bg-slate-500',
    accentStrip: 'bg-slate-400',
    dateTintBg: 'bg-slate-100/80',
    dateTintText: 'text-slate-700',
  },
}

export interface StatusVisualStyle {
  selectBg: string
  selectText: string
  selectBorder: string
  dot: string
  shortLabel: string
}

export const OV_STATUS_STYLES: Record<OvStatus, StatusVisualStyle> = {
  'Offen / Zu prüfen': {
    selectBg: 'bg-amber-50/90',
    selectText: 'text-amber-800',
    selectBorder: 'border-amber-200/90',
    dot: 'bg-amber-500',
    shortLabel: 'Offen',
  },
  'Teilnahme geplant': {
    selectBg: 'bg-emerald-50/90',
    selectText: 'text-emerald-800',
    selectBorder: 'border-emerald-200/90',
    dot: 'bg-emerald-500',
    shortLabel: 'Geplant',
  },
  'Mit Fahrzeug / Technik vor Ort': {
    selectBg: 'bg-[#003399]/10',
    selectText: 'text-[#003399]',
    selectBorder: 'border-[#003399]/25',
    dot: 'bg-[#003399]',
    shortLabel: 'Mit Technik',
  },
  'Keine Kapazität': {
    selectBg: 'bg-slate-100/90',
    selectText: 'text-slate-600',
    selectBorder: 'border-slate-200/90',
    dot: 'bg-slate-400',
    shortLabel: 'Keine Kapazität',
  },
}

export function formatGermanDateParts(dateStr: string): {
  day: string
  monthShort: string
  monthYear: string
  weekday: string
  fullDate: string
} {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, d || 1)

  const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' })
    .format(date)
    .replace('.', '')
  const monthShort = new Intl.DateTimeFormat('de-DE', { month: 'short' })
    .format(date)
    .replace('.', '')
  const monthYear = new Intl.DateTimeFormat('de-DE', {
    month: 'long',
    year: 'numeric',
  }).format(date)
  const fullDate = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)

  return {
    day: String(d || 1).padStart(2, '0'),
    monthShort: monthShort.toUpperCase(),
    monthYear,
    weekday,
    fullDate,
  }
}
