/** Row (snake_case) → API DTO (camelCase) mapping. */
import {
  computeEntryMetrics,
  minutesBetween,
  shiftNetMinutes,
  type BreakRule,
  type EntryMetrics,
} from '../domain/time-calc.js';
import type {
  AppRole,
  BreakRow,
  BreakRuleRow,
  EmployeeRef,
  EntryStatus,
  ProfileRow,
  ShiftRow,
  ShiftStatus,
  TimeEntryRow,
} from './rows.js';

export interface EmployeeDto {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
}

export interface ProfileDto extends EmployeeDto {
  role: AppRole;
  weeklyTargetHours: number;
  createdAt: string;
}

export interface ShiftDto {
  id: string;
  userId: string;
  plannedStart: string;
  plannedEnd: string;
  location: string;
  status: ShiftStatus;
  notes: string | null;
  durationMinutes: number;
  plannedMinutes: number;
  employee: EmployeeDto | null;
}

export interface BreakDto {
  id: string;
  timeEntryId: string;
  startAt: string;
  endAt: string | null;
  durationMinutes: number;
}

export interface TimeEntryDto {
  id: string;
  userId: string;
  shiftId: string | null;
  clockIn: string;
  clockOut: string | null;
  status: EntryStatus;
  correctionNote: string | null;
  correctedAt: string | null;
  correctedBy: string | null;
  correctedByName: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  approvedByName: string | null;
  breakViolation: boolean;
  breakDeficitMinutes: number;
  breaks: BreakDto[];
  shift: { id: string; plannedStart: string; plannedEnd: string; location: string } | null;
  employee: EmployeeDto | null;
  metrics: EntryMetrics;
}

export interface BreakRuleDto {
  id: string;
  minWorkMinutes: number;
  requiredBreakMinutes: number;
}

export const toEmployee = (row: EmployeeRef | null | undefined): EmployeeDto | null =>
  row ? { id: row.id, fullName: row.full_name, email: row.email, avatarUrl: row.avatar_url } : null;

export const toProfile = (row: ProfileRow): ProfileDto => ({
  id: row.id,
  fullName: row.full_name,
  email: row.email,
  avatarUrl: row.avatar_url,
  role: row.role,
  weeklyTargetHours: Number(row.weekly_target_hours),
  createdAt: row.created_at,
});

export const toBreakRule = (row: BreakRuleRow): BreakRuleDto => ({
  id: row.id,
  minWorkMinutes: row.min_work_minutes,
  requiredBreakMinutes: row.required_break_minutes,
});

export const toDomainRules = (rules: readonly BreakRuleDto[]): BreakRule[] =>
  rules.map(({ minWorkMinutes, requiredBreakMinutes }) => ({ minWorkMinutes, requiredBreakMinutes }));

export function toShift(row: ShiftRow, rules: readonly BreakRule[]): ShiftDto {
  const plannedStart = new Date(row.planned_start);
  const plannedEnd = new Date(row.planned_end);
  return {
    id: row.id,
    userId: row.user_id,
    plannedStart: row.planned_start,
    plannedEnd: row.planned_end,
    location: row.location,
    status: row.status,
    notes: row.notes,
    durationMinutes: Math.round(minutesBetween(plannedStart, plannedEnd)),
    plannedMinutes: Math.round(shiftNetMinutes({ plannedStart, plannedEnd }, rules)),
    employee: toEmployee(row.employee),
  };
}

export function toBreak(row: BreakRow, now = new Date()): BreakDto {
  return {
    id: row.id,
    timeEntryId: row.time_entry_id,
    startAt: row.start_at,
    endAt: row.end_at,
    durationMinutes: Math.round(minutesBetween(new Date(row.start_at), row.end_at ? new Date(row.end_at) : now)),
  };
}

export function toTimeEntry(
  row: TimeEntryRow,
  rules: readonly BreakRule[],
  options: { now: Date; lateGraceMinutes: number },
): TimeEntryDto {
  const breaks = [...(row.breaks ?? [])].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const shift = row.shift ?? null;

  const metrics = computeEntryMetrics(
    {
      clockIn: new Date(row.clock_in),
      clockOut: row.clock_out ? new Date(row.clock_out) : null,
      breakDeficitMinutes: row.break_deficit_minutes,
      breaks: breaks.map((b) => ({ startAt: new Date(b.start_at), endAt: b.end_at ? new Date(b.end_at) : null })),
      shift: shift ? { plannedStart: new Date(shift.planned_start), plannedEnd: new Date(shift.planned_end) } : null,
    },
    rules,
    options,
  );

  return {
    id: row.id,
    userId: row.user_id,
    shiftId: row.shift_id,
    clockIn: row.clock_in,
    clockOut: row.clock_out,
    status: row.status,
    correctionNote: row.correction_note,
    correctedAt: row.corrected_at,
    correctedBy: row.corrected_by,
    correctedByName: row.corrector?.full_name ?? null,
    approvedAt: row.approved_at,
    approvedBy: row.approved_by,
    approvedByName: row.approver?.full_name ?? null,
    breakViolation: row.break_violation,
    breakDeficitMinutes: row.break_deficit_minutes,
    breaks: breaks.map((b) => toBreak(b, options.now)),
    shift: shift
      ? { id: shift.id, plannedStart: shift.planned_start, plannedEnd: shift.planned_end, location: shift.location }
      : null,
    employee: toEmployee(row.employee),
    metrics,
  };
}
