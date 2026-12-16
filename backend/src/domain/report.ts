/**
 * Pure report aggregation: hours per day / week / month, overtime and late
 * arrivals — per period, per employee and per (period × employee).
 */
import type { EntryMetrics } from './time-calc.js';

export type GroupBy = 'day' | 'week' | 'month';

export interface ReportEntry {
  userId: string;
  clockIn: Date;
  breakViolation: boolean;
  metrics: Pick<EntryMetrics, 'workedMinutes' | 'overtimeMinutes' | 'isLate' | 'breakMinutes'>;
}

/** Planned time comes from the schedule itself, so missed shifts still count as planned. */
export interface ReportShift {
  userId: string;
  plannedStart: Date;
  plannedMinutes: number;
}

export interface ReportEmployee {
  id: string;
  fullName: string;
  email: string;
  weeklyTargetHours: number;
}

export interface Totals {
  workedMinutes: number;
  plannedMinutes: number;
  overtimeMinutes: number;
  breakMinutes: number;
  lateArrivals: number;
  breakViolations: number;
  entries: number;
}

export interface PeriodRow extends Totals {
  period: string;
  label: string;
}

export interface EmployeeRow extends Totals {
  userId: string;
  fullName: string;
  email: string;
  /** weekly target pro-rated to the report range */
  targetMinutes: number;
}

export interface DetailRow extends Totals {
  period: string;
  label: string;
  userId: string;
  fullName: string;
}

export interface Report {
  totals: Totals;
  periods: PeriodRow[];
  employees: EmployeeRow[];
  rows: DetailRow[];
}

export interface PeriodKey {
  key: string;
  label: string;
}

const emptyTotals = (): Totals => ({
  workedMinutes: 0,
  plannedMinutes: 0,
  overtimeMinutes: 0,
  breakMinutes: 0,
  lateArrivals: 0,
  breakViolations: 0,
  entries: 0,
});

function add(target: Totals, entry: ReportEntry): void {
  target.workedMinutes += entry.metrics.workedMinutes;
  target.overtimeMinutes += entry.metrics.overtimeMinutes;
  target.breakMinutes += entry.metrics.breakMinutes;
  target.lateArrivals += entry.metrics.isLate ? 1 : 0;
  target.breakViolations += entry.breakViolation ? 1 : 0;
  target.entries += 1;
}

export function buildReport(params: {
  entries: readonly ReportEntry[];
  shifts: readonly ReportShift[];
  employees: readonly ReportEmployee[];
  /** All period buckets of the range, in order — so empty periods still show up. */
  periods: readonly PeriodKey[];
  periodOf: (date: Date) => PeriodKey;
  /** Number of days covered by the range, used to pro-rate weekly targets. */
  rangeDays: number;
}): Report {
  const totals = emptyTotals();
  const periodMap = new Map<string, PeriodRow>(
    params.periods.map((p) => [p.key, { period: p.key, label: p.label, ...emptyTotals() }]),
  );
  const employeeById = new Map(params.employees.map((e) => [e.id, e]));
  const employeeMap = new Map<string, EmployeeRow>(
    params.employees.map((e) => [
      e.id,
      {
        userId: e.id,
        fullName: e.fullName,
        email: e.email,
        targetMinutes: Math.round((e.weeklyTargetHours * 60 * params.rangeDays) / 7),
        ...emptyTotals(),
      },
    ]),
  );
  const detailMap = new Map<string, DetailRow>();

  /** The four buckets a record of `userId` at `date` contributes to. */
  const bucketsFor = (userId: string, date: Date): Totals[] | null => {
    const employee = employeeById.get(userId);
    if (!employee) return null;
    const period = params.periodOf(date);

    let periodRow = periodMap.get(period.key);
    if (!periodRow) {
      periodRow = { period: period.key, label: period.label, ...emptyTotals() };
      periodMap.set(period.key, periodRow);
    }

    const detailKey = `${period.key}|${userId}`;
    let detail = detailMap.get(detailKey);
    if (!detail) {
      detail = { period: period.key, label: period.label, userId, fullName: employee.fullName, ...emptyTotals() };
      detailMap.set(detailKey, detail);
    }

    return [totals, periodRow, employeeMap.get(userId)!, detail];
  };

  for (const entry of params.entries) {
    for (const bucket of bucketsFor(entry.userId, entry.clockIn) ?? []) add(bucket, entry);
  }
  for (const shift of params.shifts) {
    for (const bucket of bucketsFor(shift.userId, shift.plannedStart) ?? []) bucket.plannedMinutes += shift.plannedMinutes;
  }

  return {
    totals,
    periods: [...periodMap.values()].sort((a, b) => a.period.localeCompare(b.period)),
    employees: [...employeeMap.values()].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    rows: [...detailMap.values()].sort(
      (a, b) => a.period.localeCompare(b.period) || a.fullName.localeCompare(b.fullName),
    ),
  };
}
