/**
 * Pure time-accounting rules. No I/O, no time zones, no framework —
 * everything here is deterministic and unit tested.
 *
 * Definitions
 *   gross     = clock-out (or now) − clock-in
 *   break     = sum of recorded breaks (a running break counts up to now)
 *   deficit   = missing statutory break, deducted on clock-out (break rules)
 *   worked    = gross − break − deficit                      (paid time)
 *   planned   = shift length − the break that shift legally requires
 *   overtime  = max(0, worked − planned); work without a shift is all overtime
 *   late      = clock-in after planned start + grace period
 */

export interface BreakRule {
  minWorkMinutes: number;
  requiredBreakMinutes: number;
}

export interface BreakInterval {
  startAt: Date;
  endAt: Date | null;
}

export interface PlannedShift {
  plannedStart: Date;
  plannedEnd: Date;
}

export interface EntryInput {
  clockIn: Date;
  clockOut: Date | null;
  breakDeficitMinutes: number;
  breaks: BreakInterval[];
  shift: PlannedShift | null;
}

export interface EntryMetrics {
  isOpen: boolean;
  onBreak: boolean;
  grossMinutes: number;
  breakMinutes: number;
  deficitMinutes: number;
  workedMinutes: number;
  plannedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  isLate: boolean;
}

export interface BreakCompliance {
  /** Break required for the time worked so far. */
  requiredMinutes: number;
  takenMinutes: number;
  compliant: boolean;
  /** The next rule that will apply if the employee keeps working without enough break. */
  next: { atWorkedMinutes: number; requiredBreakMinutes: number; minutesUntilDue: number } | null;
}

const MS_PER_MINUTE = 60_000;

export function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, (end.getTime() - start.getTime()) / MS_PER_MINUTE);
}

function sortRules(rules: readonly BreakRule[]): BreakRule[] {
  return [...rules].sort((a, b) => a.minWorkMinutes - b.minWorkMinutes);
}

/** Break that the law requires for a given amount of net work. */
export function requiredBreakMinutes(workedMinutes: number, rules: readonly BreakRule[]): number {
  let required = 0;
  for (const rule of sortRules(rules)) {
    if (workedMinutes >= rule.minWorkMinutes) required = rule.requiredBreakMinutes;
  }
  return required;
}

/**
 * Net planned work of a shift: the shift's length minus the break it requires.
 * A rule applies when the work that remains after taking its break still
 * reaches the rule's threshold (09:00–17:30 → 30 min break → 8 h planned).
 */
export function shiftNetMinutes(shift: PlannedShift, rules: readonly BreakRule[]): number {
  const gross = minutesBetween(shift.plannedStart, shift.plannedEnd);
  let requiredBreak = 0;
  for (const rule of sortRules(rules)) {
    if (gross - rule.requiredBreakMinutes >= rule.minWorkMinutes) requiredBreak = rule.requiredBreakMinutes;
  }
  return Math.max(0, gross - requiredBreak);
}

export function totalBreakMinutes(breaks: readonly BreakInterval[], until: Date): number {
  return breaks.reduce((sum, b) => sum + minutesBetween(b.startAt, b.endAt ?? until), 0);
}

export function computeEntryMetrics(
  entry: EntryInput,
  rules: readonly BreakRule[],
  options: { now: Date; lateGraceMinutes: number },
): EntryMetrics {
  const isOpen = entry.clockOut === null;
  const end = entry.clockOut ?? options.now;

  const gross = minutesBetween(entry.clockIn, end);
  const breakMinutes = Math.min(gross, totalBreakMinutes(entry.breaks, end));
  const deficit = isOpen ? 0 : entry.breakDeficitMinutes;
  const worked = Math.max(0, gross - breakMinutes - deficit);
  const planned = entry.shift ? shiftNetMinutes(entry.shift, rules) : 0;
  const late = entry.shift ? minutesBetween(entry.shift.plannedStart, entry.clockIn) : 0;

  return {
    isOpen,
    onBreak: isOpen && entry.breaks.some((b) => b.endAt === null),
    grossMinutes: Math.round(gross),
    breakMinutes: Math.round(breakMinutes),
    deficitMinutes: Math.round(deficit),
    workedMinutes: Math.round(worked),
    plannedMinutes: Math.round(planned),
    overtimeMinutes: Math.round(Math.max(0, worked - planned)),
    lateMinutes: Math.round(late),
    isLate: late > options.lateGraceMinutes,
  };
}

/** Live break-rule status shown while an employee is clocked in. */
export function breakCompliance(
  workedMinutes: number,
  takenMinutes: number,
  rules: readonly BreakRule[],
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
