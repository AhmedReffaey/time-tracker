/** Row shapes as returned by PostgREST (snake_case, ISO timestamps). */

export type AppRole = 'employee' | 'manager' | 'admin';
export type EntryStatus = 'pending' | 'approved' | 'corrected';
export type ShiftStatus = 'scheduled' | 'cancelled';

export const STAFF_ROLES: readonly AppRole[] = ['manager', 'admin'];

export interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  weekly_target_hours: number | string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeRef {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
}

export interface ShiftRow {
  id: string;
  user_id: string;
  planned_start: string;
  planned_end: string;
  location: string;
  status: ShiftStatus;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  employee?: EmployeeRef | null;
}

export interface BreakRow {
  id: string;
  time_entry_id: string;
  start_at: string;
  end_at: string | null;
  created_at: string;
}

export interface BreakRuleRow {
  id: string;
  min_work_minutes: number;
  required_break_minutes: number;
}

export interface TimeEntryRow {
  id: string;
  user_id: string;
  shift_id: string | null;
  clock_in: string;
  clock_out: string | null;
  status: EntryStatus;
  corrected_by: string | null;
  correction_note: string | null;
  corrected_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  break_violation: boolean;
  break_deficit_minutes: number;
  created_at: string;
  updated_at: string;
  breaks?: BreakRow[];
  shift?: Pick<ShiftRow, 'id' | 'planned_start' | 'planned_end' | 'location' | 'status'> | null;
  employee?: EmployeeRef | null;
  corrector?: { full_name: string } | null;
  approver?: { full_name: string } | null;
}

/** PostgREST select used whenever a full entry is needed. */
export const ENTRY_SELECT = `
  *,
  breaks(*),
  shift:shifts(id, planned_start, planned_end, location, status),
  employee:profiles!time_entries_user_id_fkey(id, full_name, email, avatar_url),
  corrector:profiles!time_entries_corrected_by_fkey(full_name),
  approver:profiles!time_entries_approved_by_fkey(full_name)
`;

export const SHIFT_SELECT = `*, employee:profiles!shifts_user_id_fkey(id, full_name, email, avatar_url)`;
