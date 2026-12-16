/**
 * Client copy of the backend's break-rule logic (backend/src/domain/time-calc.ts)
 * so the warning can update every second while the user is clocked in.
 */
import type { BreakCompliance, BreakDto, BreakRuleDto, TimeEntryDto } from '@/api/types';

const sortRules = (rules: readonly BreakRuleDto[]) => [...rules].sort((a, b) => a.minWorkMinutes - b.minWorkMinutes);

export function requiredBreakMinutes(workedMinutes: number, rules: readonly BreakRuleDto[]): number {
  let required = 0;
  for (const rule of sortRules(rules)) {
    if (workedMinutes >= rule.minWorkMinutes) required = rule.requiredBreakMinutes;
  }
  return required;
}

export function breakCompliance(
  workedMinutes: number,
  takenMinutes: number,
  rules: readonly BreakRuleDto[],
): BreakCompliance {
  const requiredMinutes = requiredBreakMinutes(workedMinutes, rules);
  const upcoming = sortRules(rules).find(
    (rule) => rule.minWorkMinutes > workedMinutes && rule.requiredBreakMinutes > takenMinutes,
  );
  return {
    requiredMinutes,
    takenMinutes: Math.round(takenMinutes),
    compliant: takenMinutes >= requiredMinutes,
    next: upcoming
      ? {
          atWorkedMinutes: upcoming.minWorkMinutes,
          requiredBreakMinutes: upcoming.requiredBreakMinutes,
          minutesUntilDue: Math.round(upcoming.minWorkMinutes - workedMinutes),
        }
      : null,
  };
}

const minutesBetween = (start: number, end: number) => Math.max(0, (end - start) / 60_000);

export interface LiveTotals {
  grossMs: number;
  breakMinutes: number;
  workedMinutes: number;
  /** running break duration in ms, if on a break */
  activeBreakMs: number | null;
}

/** Live numbers for the running entry, given the server-corrected "now". */
export function liveTotals(entry: TimeEntryDto, nowMs: number): LiveTotals {
  const clockIn = new Date(entry.clockIn).getTime();
  const end = entry.clockOut ? new Date(entry.clockOut).getTime() : nowMs;
  const grossMs = Math.max(0, end - clockIn);
  const breakMinutes = entry.breaks.reduce(
    (sum: number, b: BreakDto) => sum + minutesBetween(new Date(b.startAt).getTime(), b.endAt ? new Date(b.endAt).getTime() : end),
    0,
  );
  const active = entry.breaks.find((b) => b.endAt === null);
  return {
    grossMs,
    breakMinutes,
    workedMinutes: Math.max(0, grossMs / 60_000 - breakMinutes),
    activeBreakMs: active ? Math.max(0, end - new Date(active.startAt).getTime()) : null,
  };
}

export function describeRule(rule: BreakRuleDto): string {
  const hours = rule.minWorkMinutes / 60;
  const label = Number.isInteger(hours) ? `${hours} h` : `${hours.toFixed(1)} h`;
  return `${rule.requiredBreakMinutes} min break required after ${label} of work`;
}
