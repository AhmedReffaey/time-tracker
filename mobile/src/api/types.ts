/** Mirrors the backend DTOs (backend/src/lib/mappers.ts & services). */

export type AppRole = 'employee' | 'manager' | 'admin';
export type EntryStatus = 'pending' | 'approved' | 'corrected';
export type ShiftStatus = 'scheduled' | 'cancelled';

export interface ProfileDto {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  role: AppRole;
  weeklyTargetHours: number;
  createdAt: string;
}

export interface SessionDto {
  accessToken: string;
  refreshToken: string;
  /** Unix epoch seconds */
  expiresAt: number;
  tokenType: 'bearer';
  user: ProfileDto;
}

export interface RegisterResult {
  requiresEmailConfirmation: boolean;
  session: SessionDto | null;
  user: { id: string; email: string; fullName: string };
}

export interface EmployeeDto {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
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

export interface BreakCompliance {
  requiredMinutes: number;
  takenMinutes: number;
  compliant: boolean;
  next: { atWorkedMinutes: number; requiredBreakMinutes: number; minutesUntilDue: number } | null;
}

export interface ClockStatusDto {
  serverTime: string;
  timezone: string;
  entry: TimeEntryDto | null;
  activeBreak: BreakDto | null;
  todayShift: ShiftDto | null;
  today: { workedMinutes: number; breakMinutes: number; plannedMinutes: number; overtimeMinutes: number; entries: number };
  week: { workedMinutes: number; targetMinutes: number; overtimeMinutes: number };
  breakRules: BreakRuleDto[];
  breakCompliance: BreakCompliance | null;
}

export interface Paginated<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
}
