import { describe, expect, it } from 'vitest';
import {
  breakCompliance,
  computeEntryMetrics,
  requiredBreakMinutes,
  shiftNetMinutes,
  type BreakRule,
} from '../src/domain/time-calc.js';

const rules: BreakRule[] = [
  { minWorkMinutes: 540, requiredBreakMinutes: 45 },
  { minWorkMinutes: 360, requiredBreakMinutes: 30 },
];
const at = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00Z`);
const opts = { now: at('20:00'), lateGraceMinutes: 5 };

describe('requiredBreakMinutes', () => {
  it.each([
    [0, 0],
    [359, 0],
    [360, 30],
    [539, 30],
    [540, 45],
    [700, 45],
  ])('%i worked minutes → %i min break', (worked, expected) => {
    expect(requiredBreakMinutes(worked, rules)).toBe(expected);
  });
});

describe('shiftNetMinutes', () => {
  it('deducts the break the shift requires', () => {
    expect(shiftNetMinutes({ plannedStart: at('09:00'), plannedEnd: at('17:30') }, rules)).toBe(480);
  });
  it('does not deduct a break from short shifts', () => {
    expect(shiftNetMinutes({ plannedStart: at('09:00'), plannedEnd: at('13:00') }, rules)).toBe(240);
  });
  it('uses the 45 min rule for long shifts', () => {
    expect(shiftNetMinutes({ plannedStart: at('08:00'), plannedEnd: at('18:00') }, rules)).toBe(555);
  });
});

describe('computeEntryMetrics', () => {
  const shift = { plannedStart: at('09:00'), plannedEnd: at('17:30') };

  it('computes a normal day', () => {
    const m = computeEntryMetrics(
      {
        clockIn: at('09:02'),
        clockOut: at('17:32'),
        breakDeficitMinutes: 0,
        breaks: [{ startAt: at('13:00'), endAt: at('13:30') }],
        shift,
      },
      rules,
      opts,
    );
    expect(m).toMatchObject({
      isOpen: false,
      grossMinutes: 510,
      breakMinutes: 30,
      workedMinutes: 480,
      plannedMinutes: 480,
      overtimeMinutes: 0,
      lateMinutes: 2,
      isLate: false,
    });
  });

  it('detects late arrival and overtime', () => {
    const m = computeEntryMetrics(
      {
        clockIn: at('09:20'),
        clockOut: at('19:20'),
        breakDeficitMinutes: 0,
        breaks: [{ startAt: at('13:00'), endAt: at('13:45') }],
        shift,
      },
      rules,
      opts,
    );
    expect(m.isLate).toBe(true);
    expect(m.lateMinutes).toBe(20);
    expect(m.workedMinutes).toBe(555);
    expect(m.overtimeMinutes).toBe(75);
  });

  it('deducts a missed statutory break', () => {
    const m = computeEntryMetrics(
      { clockIn: at('09:00'), clockOut: at('16:00'), breakDeficitMinutes: 30, breaks: [], shift },
      rules,
      opts,
    );
    expect(m.workedMinutes).toBe(390);
    expect(m.deficitMinutes).toBe(30);
  });

  it('counts a running entry and a running break up to now', () => {
    const m = computeEntryMetrics(
      {
        clockIn: at('16:00'),
        clockOut: null,
        breakDeficitMinutes: 99,
        breaks: [{ startAt: at('19:30'), endAt: null }],
        shift: null,
      },
      rules,
      opts,
    );
    expect(m).toMatchObject({ isOpen: true, onBreak: true, grossMinutes: 240, breakMinutes: 30, deficitMinutes: 0 });
    expect(m.workedMinutes).toBe(210);
    expect(m.overtimeMinutes).toBe(210); // no shift planned → all overtime
  });
});

describe('breakCompliance', () => {
  it('announces the next rule before it applies', () => {
    expect(breakCompliance(300, 0, rules)).toEqual({
      requiredMinutes: 0,
      takenMinutes: 0,
      compliant: true,
      next: { atWorkedMinutes: 360, requiredBreakMinutes: 30, minutesUntilDue: 60 },
    });
  });

  it('flags a missing break once a rule applies', () => {
    const status = breakCompliance(400, 10, rules);
    expect(status.compliant).toBe(false);
    expect(status.requiredMinutes).toBe(30);
  });

  it('skips rules that are already satisfied', () => {
    expect(breakCompliance(400, 45, rules).next).toBeNull();
  });
});
