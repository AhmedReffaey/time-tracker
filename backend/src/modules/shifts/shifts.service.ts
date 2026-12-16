import type { SupabaseClient } from '@supabase/supabase-js';
import { DateTime } from 'luxon';
import type { Env } from '../../config/env.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { toShift, type ShiftDto } from '../../lib/mappers.js';
import { SHIFT_SELECT, type ShiftRow } from '../../lib/rows.js';
import { fetchAll, unwrap, unwrapMaybe, type SupabaseFactory } from '../../lib/supabase.js';
import { localDateRange, weekRange, type DateRange } from '../../lib/time.js';
import type { BreakRuleService } from '../break-rules/break-rules.service.js';
import { MAX_SHIFT_MS, type CreateShiftBody, type ListShiftsQuery, type UpdateShiftBody } from './shifts.schemas.js';

export class ShiftService {
  constructor(
    private readonly supabase: SupabaseFactory,
    private readonly breakRules: BreakRuleService,
    private readonly env: Env,
  ) {}

  /** Own planned shifts; default: today + the next 4 weeks. */
  async listMine(db: SupabaseClient, userId: string, from?: string, to?: string): Promise<ShiftDto[]> {
    const zone = this.env.APP_TIMEZONE;
    const range: DateRange =
      from && to
        ? localDateRange(from, to, zone)
        : (() => {
            const start = DateTime.now().setZone(zone).startOf('day');
            return { from: start.toJSDate(), to: start.plus({ weeks: 4 }).toJSDate() };
          })();

    return this.query(db, range, { userId, status: 'scheduled' });
  }

  async list(db: SupabaseClient, query: ListShiftsQuery): Promise<ShiftDto[]> {
    const zone = this.env.APP_TIMEZONE;
    const range =
      query.from && query.to ? localDateRange(query.from, query.to, zone) : weekRange(zone, query.week);
    return this.query(db, range, { userId: query.userId, status: query.status });
  }

  async create(actorId: string, body: CreateShiftBody): Promise<ShiftDto> {
    await this.assertEmployeeExists(body.userId);
    const row = unwrap<ShiftRow>(
      await this.supabase.service
        .from('shifts')
        .insert({
          user_id: body.userId,
          planned_start: body.plannedStart,
          planned_end: body.plannedEnd,
          location: body.location,
          notes: body.notes ?? null,
          created_by: actorId,
        })
        .select(SHIFT_SELECT)
        .single(),
    );
    return toShift(row, await this.breakRules.domainRules());
  }

  async update(id: string, body: UpdateShiftBody): Promise<ShiftDto> {
    const current = unwrapMaybe<ShiftRow>(
      await this.supabase.service.from('shifts').select('*').eq('id', id).maybeSingle(),
    );
    if (!current) throw notFound('Shift not found');

    const start = new Date(body.plannedStart ?? current.planned_start);
    const end = new Date(body.plannedEnd ?? current.planned_end);
    if (end <= start) throw badRequest('The shift must end after it starts');
    if (end.getTime() - start.getTime() > MAX_SHIFT_MS) throw badRequest('A shift can be at most 16 hours long');

    const patch: Record<string, unknown> = {};
    if (body.plannedStart !== undefined) patch.planned_start = body.plannedStart;
    if (body.plannedEnd !== undefined) patch.planned_end = body.plannedEnd;
    if (body.location !== undefined) patch.location = body.location;
    if (body.notes !== undefined) patch.notes = body.notes;
    if (body.status !== undefined) patch.status = body.status;

    const row = unwrap<ShiftRow>(
      await this.supabase.service.from('shifts').update(patch).eq('id', id).select(SHIFT_SELECT).single(),
    );
    return toShift(row, await this.breakRules.domainRules());
  }

  private async query(
    db: SupabaseClient,
    range: DateRange,
    filter: { userId?: string; status?: 'scheduled' | 'cancelled' },
  ): Promise<ShiftDto[]> {
    const rows = await fetchAll<ShiftRow>((from, to) => {
      let q = db
        .from('shifts')
        .select(SHIFT_SELECT)
        .lt('planned_start', range.to.toISOString())
        .gt('planned_end', range.from.toISOString())
        .order('planned_start')
        .range(from, to);
      if (filter.userId) q = q.eq('user_id', filter.userId);
      if (filter.status) q = q.eq('status', filter.status);
      return q;
    });
    const rules = await this.breakRules.domainRules();
    return rows.map((row) => toShift(row, rules));
  }

  private async assertEmployeeExists(userId: string): Promise<void> {
    const profile = unwrapMaybe<{ id: string }>(
      await this.supabase.service.from('profiles').select('id').eq('id', userId).maybeSingle(),
    );
    if (!profile) throw badRequest('Employee not found');
  }
}
