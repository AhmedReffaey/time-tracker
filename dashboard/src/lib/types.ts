/** Mirrors of the backend DTOs (backend/src/lib/mappers.ts & services). */

export type AppRole = 'employee' | 'manager' | 'admin'
export type EntryStatus = 'pending' | 'approved' | 'corrected'
export type ShiftStatus = 'scheduled' | 'cancelled'
export type GroupBy = 'day' | 'week' | 'month'

export interface EmployeeDto {
  id: string
  fullName: string
  email: string
  avatarUrl: string | null
}

export interface ProfileDto extends EmployeeDto {
  role: AppRole
  weeklyTargetHours: number
  createdAt: string
}

export interface ShiftDto {
  id: string
  userId: string
  plannedStart: string
  plannedEnd: string
  location: string
  status: ShiftStatus
  notes: string | null
  durationMinutes: number
  plannedMinutes: number
  employee: EmployeeDto | null
}

export interface BreakDto {
  id: string
  timeEntryId: string
  startAt: string
  endAt: string | null
  durationMinutes: number
}

export interface EntryMetrics {
  isOpen: boolean
  onBreak: boolean
  grossMinutes: number
  breakMinutes: number
  deficitMinutes: number
  workedMinutes: number
  plannedMinutes: number
  overtimeMinutes: number
  lateMinutes: number
  isLate: boolean
}

export interface TimeEntryDto {
  id: string
  userId: string
  shiftId: string | null
  clockIn: string
  clockOut: string | null
  status: EntryStatus
  correctionNote: string | null
  correctedAt: string | null
  correctedBy: string | null
  correctedByName: string | null
  approvedAt: string | null
  approvedBy: string | null
  approvedByName: string | null
  breakViolation: boolean
  breakDeficitMinutes: number
  breaks: BreakDto[]
  shift: { id: string; plannedStart: string; plannedEnd: string; location: string } | null
  employee: EmployeeDto | null
  metrics: EntryMetrics
}

export interface Paginated<T> {
  data: T[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
}

export interface Totals {
  workedMinutes: number
  plannedMinutes: number
  overtimeMinutes: number
  breakMinutes: number
  lateArrivals: number
  breakViolations: number
  entries: number
}

export interface PeriodRow extends Totals {
  period: string
  label: string
}

export interface EmployeeReportRow extends Totals {
  userId: string
  fullName: string
  email: string
  targetMinutes: number
}

export interface DetailRow extends Totals {
  period: string
  label: string
  userId: string
  fullName: string
}

export interface SummaryDto {
  range: { from: string; to: string; timezone: string; groupBy: GroupBy }
  totals: Totals
  periods: PeriodRow[]
  employees: EmployeeReportRow[]
  rows: DetailRow[]
}

export interface KpiDto {
  generatedAt: string
  clockedInNow: number
  onBreakNow: number
  hoursThisWeekMinutes: number
  overtimeThisWeekMinutes: number
  lateArrivalsToday: number
  shiftsToday: number
  pendingApprovals: number
  activeEmployees: number
  week: { from: string; to: string }
  dailyThisWeek: { date: string; label: string; workedMinutes: number; overtimeMinutes: number; lateArrivals: number }[]
}

export interface BulkApproveResult {
  approved: string[]
  skipped: { id: string; reason: string }[]
}
