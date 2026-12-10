export type OrganizationType =
  | 'Feuerwehr'
  | 'THW'
  | 'DRK'
  | 'DLRG'
  | 'ASB'
  | 'Malteser'
  | 'Sonstige'

export type OrgFilter =
  | 'Alle'
  | 'Feuerwehr'
  | 'THW'
  | 'DRK'
  | 'DLRG'
  | 'Sonstige'

export type OvStatus =
  | 'Offen / Zu prüfen'
  | 'Teilnahme geplant'
  | 'Mit Fahrzeug / Technik vor Ort'
  | 'Keine Kapazität'

export type EventType =
  | 'Tag der offenen Tür'
  | 'Sommerfest'
  | 'Jubiläum'
  | 'Fahrzeugschau'
  | 'Übung / Vorführung'
  | 'Sonstiges'

export interface BlaulichtEvent {
  id: string
  title: string
  date: string // YYYY-MM-DD
  startTime: string // HH:MM
  endTime?: string // HH:MM
  organization: OrganizationType
  organizerName: string
  location: string
  eventType: EventType
  sourceUrl?: string
  ovStatus: OvStatus
  notes: string
  createdAt: string
  updatedAt: string
}

export type NewBlaulichtEvent = Omit<BlaulichtEvent, 'id' | 'createdAt' | 'updatedAt'>

export interface ExtractedEventData {
  title?: string
  date?: string
  startTime?: string
  endTime?: string
  organization?: OrganizationType
  organizerName?: string
  location?: string
  eventType?: EventType
  sourceUrl?: string
  notes?: string
}

export const OV_STATUS_OPTIONS: OvStatus[] = [
  'Offen / Zu prüfen',
  'Teilnahme geplant',
  'Mit Fahrzeug / Technik vor Ort',
  'Keine Kapazität',
]

export const ORGANIZATION_OPTIONS: OrganizationType[] = [
  'Feuerwehr',
  'THW',
  'DRK',
  'DLRG',
  'ASB',
  'Malteser',
  'Sonstige',
]

export const ORG_FILTER_OPTIONS: OrgFilter[] = [
  'Alle',
  'Feuerwehr',
  'THW',
  'DRK',
  'DLRG',
  'Sonstige',
]

export const EVENT_TYPE_OPTIONS: EventType[] = [
  'Tag der offenen Tür',
  'Sommerfest',
  'Jubiläum',
  'Fahrzeugschau',
  'Übung / Vorführung',
  'Sonstiges',
]
