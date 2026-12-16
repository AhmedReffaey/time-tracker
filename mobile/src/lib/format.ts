/** Formatting helpers — device locale for dates/times, compact durations. */

/** 450 → "7h 30m", 45 → "45m", 0 → "0m" */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Signed variant for balances: "+1h 5m" / "−20m" */
export function formatSignedDuration(minutes: number): string {
  const sign = minutes < 0 ? '−' : '+';
  return `${sign}${formatDuration(Math.abs(minutes))}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** milliseconds → "02:07:45" */
export function formatTimer(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const longDayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

export const formatTime = (iso: string | Date) => timeFormat.format(new Date(iso));
export const formatDay = (iso: string | Date) => dayFormat.format(new Date(iso));
export const formatLongDay = (iso: string | Date) => longDayFormat.format(new Date(iso));
export const formatShortDate = (iso: string | Date) => shortDateFormat.format(new Date(iso));

export function formatTimeRange(start: string, end: string | null): string {
  return `${formatTime(start)} – ${end ? formatTime(end) : '…'}`;
}

/** "Today", "Tomorrow", "Yesterday" or "Wed, 18 Dec" */
export function relativeDayLabel(date: Date, now = new Date()): string {
  const diff = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return formatDay(date);
}

/** "in 2h 10m" / "in 5m" / "now" */
export function formatRelativeFuture(target: Date, now = new Date()): string {
  const minutes = Math.round((target.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return 'now';
  return `in ${formatDuration(minutes)}`;
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export const firstName = (fullName: string | undefined | null) => (fullName ?? '').trim().split(/\s+/)[0] ?? '';

export function initials(fullName: string | undefined | null): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase() || '?';
}

// --- calendar helpers (device local time) -------------------------------------

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Monday-based week start */
export function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const weekday = (d.getDay() + 6) % 7; // Mon = 0
  d.setDate(d.getDate() - weekday);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Local calendar date → "YYYY-MM-DD" */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatWeekRange(weekStart: Date): string {
  const end = addDays(weekStart, 6);
  return `${formatShortDate(weekStart)} – ${formatShortDate(end)}`;
}
