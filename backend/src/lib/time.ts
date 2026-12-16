/**
 * Time-zone aware calendar helpers. All "day / week / month" boundaries are
 * computed in the company time zone (APP_TIMEZONE), weeks start on Monday.
 */
import { DateTime } from 'luxon';
import type { GroupBy, PeriodKey } from '../domain/report.js';
import { badRequest } from './errors.js';

export interface DateRange {
  from: Date;
  /** exclusive */
  to: Date;
}

/** `YYYY-MM-DD` in the given zone → start of that day. */
export function startOfLocalDay(isoDate: string, zone: string): DateTime {
  const dt = DateTime.fromISO(isoDate, { zone });
  if (!dt.isValid) throw badRequest(`Invalid date: ${isoDate}`);
  return dt.startOf('day');
}

/** Inclusive local dates `from`..`to` → [start of from, start of day after to). */
export function localDateRange(from: string, to: string, zone: string): DateRange {
  const start = startOfLocalDay(from, zone);
  const end = startOfLocalDay(to, zone).plus({ days: 1 });
  if (end <= start) throw badRequest('`to` must not be before `from`');
  if (end.diff(start, 'days').days > 366) throw badRequest('The date range may span at most one year');
  return { from: start.toJSDate(), to: end.toJSDate() };
}

export function todayRange(zone: string, now = new Date()): DateRange {
  const start = DateTime.fromJSDate(now, { zone }).startOf('day');
  return { from: start.toJSDate(), to: start.plus({ days: 1 }).toJSDate() };
}

/** The Monday-based week containing `isoDate` (or today). */
export function weekRange(zone: string, isoDate?: string, now = new Date()): DateRange {
  const base = isoDate ? startOfLocalDay(isoDate, zone) : DateTime.fromJSDate(now, { zone });
  const start = base.startOf('week');
  return { from: start.toJSDate(), to: start.plus({ weeks: 1 }).toJSDate() };
}

export function periodOf(date: Date, groupBy: GroupBy, zone: string): PeriodKey {
  const dt = DateTime.fromJSDate(date, { zone });
  switch (groupBy) {
    case 'day':
      return { key: dt.toISODate()!, label: dt.toFormat('ccc dd LLL yyyy') };
    case 'week': {
      const start = dt.startOf('week');
      return {
        key: `${start.toFormat("kkkk-'W'WW")}`,
        label: `Week ${start.toFormat('W')} · ${start.toFormat('dd LLL')} – ${start.plus({ days: 6 }).toFormat('dd LLL yyyy')}`,
      };
    }
    case 'month':
      return { key: dt.toFormat('yyyy-LL'), label: dt.toFormat('LLLL yyyy') };
  }
}

/** Every period bucket that intersects the range, in chronological order. */
export function periodsInRange(range: DateRange, groupBy: GroupBy, zone: string): PeriodKey[] {
  const unit = groupBy === 'day' ? 'day' : groupBy === 'week' ? 'week' : 'month';
  const end = DateTime.fromJSDate(range.to, { zone });
  const keys: PeriodKey[] = [];
  for (
    let cursor = DateTime.fromJSDate(range.from, { zone }).startOf(unit);
    cursor < end;
    cursor = cursor.plus({ [`${unit}s`]: 1 })
  ) {
    keys.push(periodOf(cursor.toJSDate(), groupBy, zone));
  }
  return keys;
}

export function daysInRange(range: DateRange): number {
  return Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000);
}
