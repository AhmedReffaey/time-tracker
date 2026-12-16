import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../../config/env.js';
import { breakCompliance, type BreakCompliance, type BreakRule } from '../../domain/time-calc.js';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import {
  toBreak,
  toShift,
  toTimeEntry,
  type BreakDto,
  type BreakRuleDto,
  type ShiftDto,
  type TimeEntryDto,
} from '../../lib/mappers.js';
import { ENTRY_SELECT, SHIFT_SELECT, type BreakRow, type ShiftRow, type TimeEntryRow } from '../../lib/rows.js';
import { paginate, rangeFor, type Paginated } from '../../lib/schemas.js';
import { unwrap, unwrapMaybe, type SupabaseFactory } from '../../lib/supabase.js';
import { localDateRange, todayRange, weekRange, type DateRange } from '../../lib/time.js';
import type { BreakRuleService } from '../break-rules/break-rules.service.js';
import type { CorrectEntryBody, ListEntriesQuery, MyEntriesQuery } from './time-entries.schemas.js';

export interface ClockStatusDto {
  serverTime: string;
  timezone: string;
  /** The running entry, if clocked in */
  entry: TimeEntryDto | null;
  activeBreak: BreakDto | null;
  /** Shift linked to the running entry, otherwise today's next / current shift */
  todayShift: ShiftDto | null;
  today: { workedMinutes: number; breakMinutes: number; plannedMinutes: number; overtimeMinutes: number; entries: number };
  week: { workedMinutes: number; targetMinutes: number; overtimeMinutes: number };
  breakRules: BreakRuleDto[];
  breakCompliance: BreakCompliance | null;
}

export interface BulkApproveResult {
  approved: string[];
  skipped: { id: string; reason: string }[];
}

export class TimeEntryService {
  constructor(
    private readonly supabase: SupabaseFactory,
    private readonly breakRules: BreakRuleService,
    private readonly env: Env,
  ) {}

  // ---------------------------------------------------------------------------
  // Employee actions — executed by the atomic Postgres state machine
  // ---------------------------------------------------------------------------

  async clockIn(userId: string): Promise<TimeEntryDto> {
    const today = todayRange(this.env.APP_TIMEZONE);
    const row = unwrap<TimeEntryRow>(
      await this.supabase.service
        .rpc('clock_in', {
          p_user_id: userId,
          p_day_start: today.from.toISOString(),
          p_day_end: today.to.toISOString(),
        })
        .single(),
    );
    return this.getById(this.supabase.service, row.id);
  }

  async clockOut(userId: string): Promise<TimeEntryDto> {
    const row = unwrap<TimeEntryRow>(await this.supabase.service.rpc('clock_out', { p_user_id: userId }).single());
    return this.getById(this.supabase.service, row.id);
  }

  async startBreak(userId: string, entryId: string): Promise<BreakDto> {
    const row = unwrap<BreakRow>(
      await this.supabase.service.rpc('start_break', { p_user_id: userId, p_entry_id: entryId }).single(),
    );
    return toBreak(row);
  }

  async endBreak(userId: string, breakId: string): Promise<BreakDto> {
    const row = unwrap<BreakRow>(
      await this.supabase.service.rpc('end_break', { p_user_id: userId, p_break_id: breakId }).single(),
    );
    return toBreak(row);
  }

  // ---------------------------------------------------------------------------
  // Reads (user-scoped client → RLS)
  // ---------------------------------------------------------------------------

  async status(db: SupabaseClient, userId: string): Promise<ClockStatusDto> {
    const zone = this.env.APP_TIMEZONE;
    const now = new Date();
    const today = todayRange(zone, now);
    const week = weekRange(zone, undefined, now);
    const [rules, ruleDtos] = await Promise.all([this.breakRules.domainRules(), this.breakRules.list()]);

    const [weekRows, openRow, shiftRows, profile] = await Promise.all([
      this.entriesBetween(db, userId, week),
      // an entry left open since before this week still counts as "clocked in"
      db
        .from('time_entries')
        .select(ENTRY_SELECT)
        .eq('user_id', userId)
        .is('clock_out', null)
        .maybeSingle()
        .then((result) => unwrapMaybe<TimeEntryRow>(result)),
      db
        .from('shifts')
        .select(SHIFT_SELECT)
        .eq('user_id', userId)
        .eq('status', 'scheduled')
        .lt('planned_start', today.to.toISOString())
        .gt('planned_end', today.from.toISOString())
        .order('planned_start')
        .then((result) => unwrap<ShiftRow[]>(result)),
      db
        .from('profiles')
        .select('weekly_target_hours')
        .eq('id', userId)
        .maybeSingle()
        .then((result) => unwrapMaybe<{ weekly_target_hours: number | string }>(result)),
    ]);

    const weekEntries = weekRows.map((row) => this.toDto(row, rules, now));
    const todayEntries = weekEntries.filter((e) => new Date(e.clockIn) >= today.from);
    const entry = openRow ? this.toDto(openRow, rules, now) : null;

    const usedShiftIds = new Set(weekEntries.map((e) => e.shiftId).filter(Boolean));
    const todayShift =
      (entry?.shiftId && shiftRows.find((s) => s.id === entry.shiftId)) ||
      shiftRows.find((s) => !usedShiftIds.has(s.id) && new Date(s.planned_end) > now) ||
      shiftRows.find((s) => usedShiftIds.has(s.id)) ||
      shiftRows[0] ||
      null;

    const sum = (list: TimeEntryDto[], pick: (e: TimeEntryDto) => number) => list.reduce((t, e) => t + pick(e), 0);
    const plannedToday = shiftRows.reduce((t, s) => t + toShift(s, rules).plannedMinutes, 0);
    const workedToday = sum(todayEntries, (e) => e.metrics.workedMinutes);

    return {
      serverTime: now.toISOString(),
      timezone: zone,
      entry,
      activeBreak: entry?.breaks.find((b) => b.endAt === null) ?? null,
      todayShift: todayShift ? toShift(todayShift, rules) : null,
      today: {
        workedMinutes: workedToday,
        breakMinutes: sum(todayEntries, (e) => e.metrics.breakMinutes),
        plannedMinutes: plannedToday,
        overtimeMinutes: sum(todayEntries, (e) => e.metrics.overtimeMinutes),
        entries: todayEntries.length,
      },
      week: {
        workedMinutes: sum(weekEntries, (e) => e.metrics.workedMinutes),
        targetMinutes: Math.round(Number(profile?.weekly_target_hours ?? 40) * 60),
        overtimeMinutes: sum(weekEntries, (e) => e.metrics.overtimeMinutes),
      },
      breakRules: ruleDtos,
      breakCompliance: entry
        ? breakCompliance(entry.metrics.workedMinutes, entry.metrics.breakMinutes, rules)
        : null,
    };
  }

  async listMine(db: SupabaseClient, userId: string, query: MyEntriesQuery): Promise<Paginated<TimeEntryDto>> {
    const range = query.from && query.to ? localDateRange(query.from, query.to, this.env.APP_TIMEZONE) : null;
    return this.page(db, { userId, range }, query.page, query.pageSize);
  }

  async list(db: SupabaseClient, query: ListEntriesQuery): Promise<Paginated<TimeEntryDto>> {
    const zone = this.env.APP_TIMEZONE;
    const range = query.date
      ? localDateRange(query.date, query.date, zone)
      : query.from && query.to
        ? localDateRange(query.from, query.to, zone)
        : null;
    return this.page(db, { userId: query.userId, status: query.status, open: query.open, range }, query.page, query.pageSize);
  }

  async getById(db: SupabaseClient, id: string): Promise<TimeEntryDto> {
    const row = unwrapMaybe<TimeEntryRow>(await db.from('time_entries').select(ENTRY_SELECT).eq('id', id).maybeSingle());
    if (!row) throw notFound('Time entry not found');
    return this.toDto(row, await this.breakRules.domainRules());
  }

  // ---------------------------------------------------------------------------
  // Admin / manager actions
  // ---------------------------------------------------------------------------

  async correct(actorId: string, id: string, body: CorrectEntryBody): Promise<TimeEntryDto> {
    await this.assertNotOwnEntry(actorId, id, 'correct');
    unwrap(
      await this.supabase.service
        .rpc('correct_time_entry', {
          p_entry_id: id,
          p_actor_id: actorId,
          p_clock_in: body.clockIn ?? null,
          p_clock_out: body.clockOut ?? null,
          p_note: body.note,
        })
        .single(),
    );
    return this.getById(this.supabase.service, id);
  }

  async approve(actorId: string, id: string): Promise<TimeEntryDto> {
    await this.assertNotOwnEntry(actorId, id, 'approve');
    unwrap(await this.supabase.service.rpc('approve_time_entry', { p_entry_id: id, p_actor_id: actorId }).single());
    return this.getById(this.supabase.service, id);
  }

  async approveMany(actorId: string, ids: string[]): Promise<BulkApproveResult> {
    const result: BulkApproveResult = { approved: [], skipped: [] };
    for (const id of new Set(ids)) {
      try {
        await this.approve(actorId, id);
        result.approved.push(id);
      } catch (err) {
        if (!(err instanceof AppError) || err.statusCode >= 500) throw err;
        result.skipped.push({ id, reason: err.message });
      }
    }
    return result;
  }

  // ---------------------------------------------------------------------------

  private async assertNotOwnEntry(actorId: string, id: string, action: string): Promise<void> {
    const entry = unwrapMaybe<{ user_id: string }>(
      await this.supabase.service.from('time_entries').select('user_id').eq('id', id).maybeSingle(),
    );
    if (!entry) throw notFound('Time entry not found');
    if (entry.user_id === actorId) throw forbidden(`You cannot ${action} your own time entry`);
  }

  private async page(
    db: SupabaseClient,
    filter: { userId?: string; status?: string; open?: boolean; range: DateRange | null },
    page: number,
    pageSize: number,
  ): Promise<Paginated<TimeEntryDto>> {
    const [from, to] = rangeFor(page, pageSize);
    let q = db
      .from('time_entries')
      .select(ENTRY_SELECT, { count: 'exact' })
      .order('clock_in', { ascending: false })
      .range(from, to);
    if (filter.userId) q = q.eq('user_id', filter.userId);
    if (filter.status) q = q.eq('status', filter.status);
    if (filter.open === true) q = q.is('clock_out', null);
    if (filter.open === false) q = q.not('clock_out', 'is', null);
    if (filter.range) q = q.gte('clock_in', filter.range.from.toISOString()).lt('clock_in', filter.range.to.toISOString());

    const { data, error, count } = await q;
    // Asking for a page past the end returns 416 from PostgREST → treat as empty page
    if (error?.code === 'PGRST103') return paginate([], page, pageSize, count ?? 0);
    const rows = unwrap<TimeEntryRow[]>({ data, error });
    const rules = await this.breakRules.domainRules();
    return paginate(
      rows.map((row) => this.toDto(row, rules)),
      page,
      pageSize,
      count ?? rows.length,
    );
  }

  private async entriesBetween(db: SupabaseClient, userId: string, range: DateRange): Promise<TimeEntryRow[]> {
    return unwrap<TimeEntryRow[]>(
      await db
        .from('time_entries')
        .select(ENTRY_SELECT)
        .eq('user_id', userId)
        .gte('clock_in', range.from.toISOString())
        .lt('clock_in', range.to.toISOString())
        .order('clock_in', { ascending: false }),
    );
  }

  private toDto(row: TimeEntryRow, rules: readonly BreakRule[], now = new Date()): TimeEntryDto {
    return toTimeEntry(row, rules, { now, lateGraceMinutes: this.env.LATE_GRACE_MINUTES });
  }
}
