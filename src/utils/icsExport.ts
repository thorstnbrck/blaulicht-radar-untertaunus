import type { BlaulichtEvent } from '../types/event'

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function formatIcsDateTime(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split('-')
  const [hh, mm] = (timeStr || '10:00').split(':')
  return `${y}${m}${d}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`
}

function addHoursToTime(timeStr: string, hours: number): string {
  const [hh, mm] = (timeStr || '10:00').split(':').map(Number)
  const endHour = Math.min(23, (hh || 10) + hours)
  return `${String(endHour).padStart(2, '0')}:${String(mm || 0).padStart(2, '0')}`
}

function slugifyFilename(title: string): string {
  return title
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

export function buildEventIcsContent(event: BlaulichtEvent): string {
  const dtStart = formatIcsDateTime(event.date, event.startTime)
  const effectiveEndTime = event.endTime?.trim() || addHoursToTime(event.startTime, 4)
  const dtEnd = formatIcsDateTime(event.date, effectiveEndTime)
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')

  const descriptionLines = [
    `Veranstalter: ${event.organizerName} (${event.organization})`,
    `Art: ${event.eventType}`,
    `OV Heidenrod Status: ${event.ovStatus}`,
    event.notes ? `Notizen: ${event.notes}` : null,
    event.sourceUrl ? `Quelle: ${event.sourceUrl}` : null,
  ].filter(Boolean) as string[]

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//THW OV Heidenrod//Blaulicht-Radar Untertaunus//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@blaulicht-radar-heidenrod.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;TZID=Europe/Berlin:${dtStart}`,
    `DTEND;TZID=Europe/Berlin:${dtEnd}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `LOCATION:${escapeIcsText(event.location)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    ...(event.sourceUrl ? [`URL:${event.sourceUrl}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]

  return lines.join('\r\n')
}

export function downloadEventIcs(event: BlaulichtEvent): void {
  const content = buildEventIcsContent(event)
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${event.date}-${slugifyFilename(event.title) || 'blaulicht-event'}.ics`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
