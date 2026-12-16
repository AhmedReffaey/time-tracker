import { describe, expect, it } from 'vitest';
import { escapeCsvValue, minutesToHours, toCsv } from '../src/domain/csv.js';
import { buildReport, type ReportEntry } from '../src/domain/report.js';
import { localDateRange, periodOf, periodsInRange, weekRange } from '../src/lib/time.js';

const zone = 'Africa/Cairo';

const entry = (userId: string, iso: string, worked: number, overtime = 0, late = false): ReportEntry => ({
  userId,
  clockIn: new Date(iso),
  breakViolation: false,
  metrics: { workedMinutes: worked, overtimeMinutes: overtime, isLate: late, breakMinutes: 30 },
});

describe('buildReport', () => {
  const range = localDateRange('2026-12-07', '2026-12-20', zone);
  const employees = [
    { id: 'a', fullName: 'Amr', email: 'a@x.com', weeklyTargetHours: 40 },
    { id: 'b', fullName: 'Bea', email: 'b@x.com', weeklyTargetHours: 20 },
  ];

  const report = buildReport({
    entries: [
      entry('a', '2026-12-07T07:00:00Z', 480),
      entry('a', '2026-12-08T07:00:00Z', 540, 60, true),
      entry('b', '2026-12-15T07:00:00Z', 300),
      entry('ghost', '2026-12-15T07:00:00Z', 999),
    ],
    shifts: [
      { userId: 'a', plannedStart: new Date('2026-12-07T07:00:00Z'), plannedMinutes: 480 },
      { userId: 'a', plannedStart: new Date('2026-12-09T07:00:00Z'), plannedMinutes: 480 }, // missed shift
      { userId: 'b', plannedStart: new Date('2026-12-15T07:00:00Z'), plannedMinutes: 300 },
    ],
    employees,
    periods: periodsInRange(range, 'week', zone),
    periodOf: (d) => periodOf(d, 'week', zone),
    rangeDays: 14,
  });

  it('aggregates totals and ignores unknown employees', () => {
    expect(report.totals).toMatchObject({ workedMinutes: 1320, overtimeMinutes: 60, lateArrivals: 1, entries: 3 });
  });

  it('takes planned time from the schedule, including missed shifts', () => {
    expect(report.totals.plannedMinutes).toBe(1260);
    expect(report.employees.find((e) => e.userId === 'a')?.plannedMinutes).toBe(960);
  });

  it('includes empty periods and groups per ISO week', () => {
    expect(report.periods.map((p) => [p.period, p.workedMinutes])).toEqual([
      ['2026-W50', 1020],
      ['2026-W51', 300],
    ]);
  });

  it('pro-rates weekly targets', () => {
    expect(report.employees.find((e) => e.userId === 'b')?.targetMinutes).toBe(2400);
  });

  it('builds period × employee rows', () => {
    expect(report.rows.map((r) => `${r.period}:${r.fullName}:${r.entries}`)).toEqual([
      '2026-W50:Amr:2',
      '2026-W51:Bea:1',
    ]);
  });
});

describe('time helpers', () => {
  it('builds Monday-based weeks in the company time zone', () => {
    const week = weekRange(zone, '2026-12-16');
    expect(week.from.toISOString()).toBe('2026-12-13T22:00:00.000Z'); // Mon 00:00 Cairo (UTC+2)
    expect(week.to.toISOString()).toBe('2026-12-20T22:00:00.000Z');
  });

  it('assigns late-evening UTC times to the next local day', () => {
    expect(periodOf(new Date('2026-12-15T23:30:00Z'), 'day', zone).key).toBe('2026-12-16');
  });

  it('rejects inverted ranges', () => {
    expect(() => localDateRange('2026-12-10', '2026-12-01', zone)).toThrow();
  });
});

describe('csv', () => {
  it('quotes separators and neutralises formulas', () => {
    expect(escapeCsvValue('Doe, "Jo"')).toBe('"Doe, ""Jo"""');
    expect(escapeCsvValue('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCsvValue(-5)).toBe('-5');
    expect(escapeCsvValue(null)).toBe('');
  });

  it('renders rows with a BOM and CRLF', () => {
    expect(toCsv(['a', 'b'], [[1, 'x']])).toBe('﻿a,b\r\n1,x\r\n');
    expect(minutesToHours(90)).toBe(1.5);
  });
});
