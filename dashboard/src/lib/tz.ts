/**
 * Calendar math in the company time zone, without a date library.
 *   "local date"  = YYYY-MM-DD as seen in the company time zone
 *   "wall time"   = YYYY-MM-DDTHH:mm as seen in the company time zone
 */
import { env } from './env'

const ZONE = env.timezone

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function zonedParts(date: Date) {
  const map: Record<string, string> = {}
  for (const part of partsFormatter.formatToParts(date)) map[part.type] = part.value
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  }
}

/** Offset of the company zone at `date`, in minutes (Cairo winter → +120). */
export function zoneOffsetMinutes(date: Date): number {
  const p = zonedParts(date)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000)
}

const pad = (n: number) => String(n).padStart(2, '0')

function offsetString(minutes: number): string {
  const sign = minutes >= 0 ? '+' : '-'
  const abs = Math.abs(minutes)
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** Instant → local date (YYYY-MM-DD) in the company zone. */
export function toLocalDate(date: Date | string): string {
  const p = zonedParts(typeof date === 'string' ? new Date(date) : date)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** Instant → wall time (YYYY-MM-DDTHH:mm), suitable for <input type="datetime-local">. */
export function toWallTime(date: Date | string): string {
  const p = zonedParts(typeof date === 'string' ? new Date(date) : date)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/** Instant → HH:mm in the company zone. */
export function toWallClock(date: Date | string): string {
  return toWallTime(date).slice(11, 16)
}

/** Wall time in the company zone → ISO-8601 string with explicit offset (what the API expects). */
export function wallTimeToIso(wall: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(wall)
  if (!match) throw new Error(`Invalid date-time: ${wall}`)
  const [, y, m, d, hh, mm] = match.map(Number) as [number, number, number, number, number, number]
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  // two passes make DST transitions land on the right offset
  let offset = zoneOffsetMinutes(new Date(guess))
  offset = zoneOffsetMinutes(new Date(guess - offset * 60_000))
  return `${wall.slice(0, 16)}:00${offsetString(offset)}`
}

export function todayLocal(): string {
  return toLocalDate(new Date())
}

/** Pure date arithmetic on YYYY-MM-DD strings. */
export function addDays(localDate: string, days: number): string {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number]
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return date.toISOString().slice(0, 10)
}

/** ISO weekday: Monday = 1 … Sunday = 7 */
export function isoWeekday(localDate: string): number {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number]
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return day === 0 ? 7 : day
}

export function startOfWeek(localDate: string): string {
  return addDays(localDate, 1 - isoWeekday(localDate))
}

export function startOfMonth(localDate: string): string {
  return `${localDate.slice(0, 7)}-01`
}

export function endOfMonth(localDate: string): string {
  const [y, m] = localDate.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}

/** Format a local date (YYYY-MM-DD) without zone shifting. */
export function formatLocalDate(localDate: string, options: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = localDate.split('-').map(Number) as [number, number, number]
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)))
}

export const companyZone = ZONE
