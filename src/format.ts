import type { Unit } from './db'

const kg = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })

export const formatKg = (n: number) => kg.format(n)

export const roundKg = (n: number) => Math.round(n * 100) / 100

/**
 * Liest ein Körpergewicht, auf 0,1 kg gerundet. null = keine gültige oder keine
 * glaubwürdige Zahl (unter 20 oder über 400 kg, meist ein Tippfehler).
 */
export function parseBodyKg(text: string): number | null {
  const n = parseKg(text)
  if (n === null) return null
  const rounded = Math.round(n * 10) / 10
  return rounded >= 20 && rounded <= 400 ? rounded : null
}

/** Liest eine Eingabe wie "47,5" oder "47.5". null = keine gültige Zahl. */
export function parseKg(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  if (!Number.isFinite(n) || n < 0 || n > 999) return null
  return roundKg(n)
}

const UNIT_LABELS: Record<Unit, string> = { kg: 'kg', reps: 'Wdh.', sec: 'Sek.' }

/** "kg", "Wdh." oder "Sek." */
export const unitLabel = (unit: Unit = 'kg') => UNIT_LABELS[unit]

/** Was eine Übung festhält, als Wort: "Gewicht", "Wiederholungen" oder "Zeit" */
export const unitNoun = (unit: Unit = 'kg') =>
  unit === 'reps' ? 'Wiederholungen' : unit === 'sec' ? 'Zeit' : 'Gewicht'

/** "1 Satz", "3 Sätze" */
export const formatSets = (n: number) => (n === 1 ? '1 Satz' : `${n} Sätze`)

/** Schrittweite, die sich nicht wählen lässt: Wiederholungen einzeln, Sekunden in Fünferschritten */
export const fixedStep = (unit: Unit = 'kg'): number | null =>
  unit === 'reps' ? 1 : unit === 'sec' ? 5 : null

/** Wert mit Einheit: "47,5 kg", "8 Wdh." oder "45 Sek." */
export const formatAmount = (n: number, unit: Unit = 'kg') => `${formatKg(n)} ${unitLabel(unit)}`

/** Liest eine Eingabe passend zur Einheit. Wiederholungen und Sekunden sind ganze Zahlen. */
export function parseAmount(text: string, unit: Unit = 'kg'): number | null {
  const n = parseKg(text)
  if (n === null) return null
  return unit === 'kg' ? n : Math.round(n)
}

/** Stoppuhr-Anzeige: 24:18 oder 1:02:07 */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/** Dauer in ganzen Minuten, mindestens 1 */
export const toMinutes = (ms: number) => Math.max(1, Math.round(ms / 60000))

export function formatMinutes(ms: number): string {
  return `${toMinutes(ms)} Min.`
}

const whole = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })

/** Ganze Zahl mit Tausenderpunkt: "1.240" */
export const formatCount = (n: number) => whole.format(n)

/** "1 Punkt", "1.250 Punkte" */
export const formatPoints = (n: number) => (n === 1 ? '1 Punkt' : `${formatCount(n)} Punkte`)

const oneDecimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

/** Zahl mit höchstens einer Nachkommastelle: "2,3" */
export const formatDecimal = (n: number) => oneDecimal.format(n)

/** Veränderung eines Werts: "+5 kg", "−2,5 kg", "±0 kg" oder "+2 Wdh." */
export function formatDelta(change: number, unit: Unit = 'kg'): string {
  const d = roundKg(change)
  if (d === 0) return `±0 ${unitLabel(unit)}`
  return `${d > 0 ? '+' : '−'}${formatAmount(Math.abs(d), unit)}`
}

const longDate = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
const shortDate = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'long' })
const dayMonth = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' })

const fullDate = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const monthYear = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })
const clockTime = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })

export const formatLongDate = (t: number) => longDate.format(t)

const headDate = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })

/** "So, 20. Dezember": Wochentag kurz und ohne Punkt, Monat ausgeschrieben */
export function formatHeadDate(t: number): string {
  const parts = headDate.formatToParts(t)
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('weekday').replace('.', '')}, ${part('day')}. ${part('month')}`
}

/** "2026-12-20": der Tag in der Schreibweise, die Programme lesen */
export function isoDay(t: number): string {
  const d = new Date(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export const formatShortDate = (t: number) => shortDate.format(t)
/** "Samstag, 19. Dezember 2026" */
export const formatFullDate = (t: number) => fullDate.format(t)
/** "Dezember 2026" */
export const formatMonth = (t: number) => monthYear.format(t)
/** "17:42" */
export const formatTime = (t: number) => clockTime.format(t)

const dayShort = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' })
const dayShortYear = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** "17. Dez.", in einem anderen Jahr als jetzt "17. Dez. 2025" */
export function formatDay(t: number, now: number = Date.now()): string {
  const sameYear = new Date(t).getFullYear() === new Date(now).getFullYear()
  return (sameYear ? dayShort : dayShortYear).format(t)
}

export function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Derselbe Zeitpunkt einige Tage später (oder früher), auch über die Zeitumstellung hinweg */
export function addDays(t: number, days: number): number {
  const d = new Date(t)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

/** Montag, 0 Uhr der Woche, in der t liegt */
export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t))
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** Erster Tag des Monats, in dem t liegt, 0 Uhr */
export function startOfMonth(t: number): number {
  const d = new Date(startOfDay(t))
  d.setDate(1)
  return d.getTime()
}

/** Erster Tag eines Monats davor oder danach: 1 = der nächste, -1 = der vorige */
export function addMonths(t: number, months: number): number {
  const d = new Date(startOfMonth(t))
  d.setMonth(d.getMonth() + months)
  return d.getTime()
}

/** Wie viele Kalendertage t zurückliegt: 0 = heute, 1 = gestern */
export function daysSince(t: number, now: number): number {
  return Math.round((startOfDay(now) - startOfDay(t)) / 86_400_000)
}

/** "heute", "gestern", "am Mittwoch" oder "am 3. Dezember" */
export function formatLastTime(t: number, now: number): string {
  const days = daysSince(t, now)
  if (days <= 0) return 'heute'
  if (days === 1) return 'gestern'
  if (days < 7) return `am ${weekday.format(t)}`
  return `am ${dayMonth.format(t)}`
}

/** "heute", "gestern", "vor 4 Tagen", "vor 3 Wochen" */
export function formatDaysAgo(t: number, now: number): string {
  const days = daysSince(t, now)
  if (days <= 0) return 'heute'
  if (days === 1) return 'gestern'
  if (days < 14) return `vor ${days} Tagen`
  return `vor ${Math.floor(days / 7)} Wochen`
}

export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Ersatz für Seiten ohne https (z. B. Test im WLAN): gleiche Form wie eine UUID v4
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0'))
  return [h.slice(0, 4), h.slice(4, 6), h.slice(6, 8), h.slice(8, 10), h.slice(10)]
    .map((part) => part.join(''))
    .join('-')
}
