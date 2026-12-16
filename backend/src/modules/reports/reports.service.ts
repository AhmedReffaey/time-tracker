import type { SupabaseClient } from '@supabase/supabase-js';
import type { FastifyBaseLogger } from 'fastify';
import { DateTime } from 'luxon';
import type { Env } from '../../config/env.js';
import { minutesToHours, toCsv, type CsvValue } from '../../domain/csv.js';
import { buildReport, type GroupBy, type Report } from '../../domain/report.js';
import { toTimeEntry, type TimeEntryDto } from '../../lib/mappers.js';
import { ENTRY_SELECT, type ProfileRow, type ShiftRow, type TimeEntryRow } from '../../lib/rows.js';
import { shiftNetMinutes } from '../../domain/time-calc.js';
import { fetchAll, unwrap, type SupabaseFactory } from '../../lib/supabase.js';
import {
  daysInRange,
  localDateRange,
  periodOf,
  periodsInRange,
  todayRange,
  weekRange,
  type DateRange,
} from '../../lib/time.js';
import type { BreakRuleService } from '../break-rules/break-rules.service.js';

export interface ReportQuery {
  from?: string;
  to?: string;
  groupBy: GroupBy;
  userId?: string;
}

export interface SummaryDto extends Report {
  range: { from: string; to: string; timezone: string; groupBy: GroupBy };
}

export interface KpiDto {
  generatedAt: string;
  clockedInNow: number;
  onBreakNow: number;
  hoursThisWeekMinutes: number;
  overtimeThisWeekMinutes: number;
  lateArrivalsToday: number;
  shiftsToday: number;
  pendingApprovals: number;
  activeEmployees: number;
  week: { from: string; to: string };
  dailyThisWeek: { date: string; label: string; workedMinutes: number; overtimeMinutes: number; lateArrivals: number }[];
}

export interface CsvExport {
  filename: string;
  csv: string;
  /** short-lived signed URL of the copy stored in Supabase Storage (null if storing failed) */
  storageUrl: string | null;
}

const EXPORT_BUCKET = 'exports';
const ENTRY_FOR_REPORT = `*, breaks(*), shift:shifts(id, planned_start, planned_end, location, status)`;

export class ReportService {
  constructor(
    private readonly supabase: SupabaseFactory,
    private readonly breakRules: BreakRuleService,
    private readonly env: Env,
    private readonly log: FastifyBaseLogger,
  ) {}

  async summary(db: SupabaseClient, query: ReportQuery): Promise<SummaryDto> {
    const zone = this.env.APP_TIMEZONE;
    const range = this.resolveRange(query);
    const now = new Date();

    const [entryRows, shiftRows, profileRows, rules] = await Promise.all([
      this.entriesIn(db, range, query.userId),
      fetchAll<ShiftRow>((from, to) => {
        let q = db
          .from('shifts')
          .select('id, user_id, planned_start, planned_end')
          .eq('status', 'scheduled')
          .gte('planned_start', range.from.toISOString())
          .lt('planned_start', range.to.toISOString())
          .order('planned_start')
          .order('id')
          .range(from, to);
        if (query.userId) q = q.eq('user_id', query.userId);
        return q;
      }),
      (query.userId
        ? db.from('profiles').select('*').eq('id', query.userId)
        : db.from('profiles').select('*').order('full_name')
      ).then((result) => unwrap<ProfileRow[]>(result)),
      this.breakRules.domainRules(),
    ]);

    const withEntries = new Set(entryRows.map((row) => row.user_id));
    const employees = profileRows
      .filter((p) => query.userId || p.role === 'employee' || withEntries.has(p.id))
      .map((p) => ({
        id: p.id,
        fullName: p.full_name,
        email: p.email,
        weeklyTargetHours: Number(p.weekly_target_hours),
      }));

    const report = buildReport({
      entries: entryRows.map((row) => {
        const dto = toTimeEntry(row, rules, { now, lateGraceMinutes: this.env.LATE_GRACE_MINUTES });
        return { userId: row.user_id, clockIn: new Date(row.clock_in), breakViolation: row.break_violation, metrics: dto.metrics };
      }),
      shifts: shiftRows.map((row) => ({
        userId: row.user_id,
        plannedStart: new Date(row.planned_start),
        plannedMinutes: Math.round(
          shiftNetMinutes({ plannedStart: new Date(row.planned_start), plannedEnd: new Date(row.planned_end) }, rules),
        ),
      })),
      employees,
      periods: periodsInRange(range, query.groupBy, zone),
      periodOf: (date) => periodOf(date, query.groupBy, zone),
      rangeDays: daysInRange(range),
    });

    return {
      range: {
        from: DateTime.fromJSDate(range.from, { zone }).toISODate()!,
        to: DateTime.fromJSDate(range.to, { zone }).minus({ days: 1 }).toISODate()!,
        timezone: zone,
        groupBy: query.groupBy,
      },
      ...report,
    };
  }

  async exportCsv(db: SupabaseClient, actorId: string, query: ReportQuery): Promise<CsvExport> {
    const summary = await this.summary(db, query);
    const headers = [
      'Period',
      'Employee',
      'Entries',
      'Worked hours',
      'Planned hours',
      'Overtime hours',
      'Break hours',
      'Late arrivals',
      'Break violations',
    ];
    const rows: CsvValue[][] = summary.rows.map((r) => [
      r.label,
      r.fullName,
      r.entries,
      minutesToHours(r.workedMinutes),
      minutesToHours(r.plannedMinutes),
      minutesToHours(r.overtimeMinutes),
      minutesToHours(r.breakMinutes),
      r.lateArrivals,
      r.breakViolations,
    ]);
    const t = summary.totals;
    rows.push([
      'TOTAL',
      '',
      t.entries,
      minutesToHours(t.workedMinutes),
      minutesToHours(t.plannedMinutes),
      minutesToHours(t.overtimeMinutes),
      minutesToHours(t.breakMinutes),
      t.lateArrivals,
      t.breakViolations,
    ]);

    const csv = toCsv(headers, rows);
    const filename = `time-report_${summary.range.from}_${summary.range.to}_${summary.range.groupBy}.csv`;
    const storageUrl = await this.store(actorId, filename, csv);
    return { filename, csv, storageUrl };
  }

  async kpis(db: SupabaseClient): Promise<KpiDto> {
    const zone = this.env.APP_TIMEZONE;
    const now = new Date();
    const today = todayRange(zone, now);
    const week = weekRange(zone, undefined, now);

    const [rules, weekRows, openRows, pending, employees, shiftsToday] = await Promise.all([
      this.breakRules.domainRules(),
      this.entriesIn(db, week),
      db
        .from('time_entries')
        .select('id, breaks(id, end_at)')
        .is('clock_out', null)
        .then((result) => unwrap<TimeEntryRow[]>(result)),
      db.from('time_entries').select('id', { count: 'exact', head: true }).in('status', ['pending', 'corrected']).not('clock_out', 'is', null),
      db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'employee'),
      db
        .from('shifts')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'scheduled')
        .gte('planned_start', today.from.toISOString())
        .lt('planned_start', today.to.toISOString()),
    ]);

    const entries = weekRows.map((row) => toTimeEntry(row, rules, { now, lateGraceMinutes: this.env.LATE_GRACE_MINUTES }));
    const days = periodsInRange(week, 'day', zone).map((p) => ({
      date: p.key,
      label: DateTime.fromISO(p.key, { zone }).toFormat('ccc'),
      workedMinutes: 0,
      overtimeMinutes: 0,
      lateArrivals: 0,
    }));
    for (const entry of entries) {
      const day = days.find((d) => d.date === periodOf(new Date(entry.clockIn), 'day', zone).key);
      if (!day) continue;
      day.workedMinutes += entry.metrics.workedMinutes;
      day.overtimeMinutes += entry.metrics.overtimeMinutes;
      day.lateArrivals += entry.metrics.isLate ? 1 : 0;
    }

    return {
      generatedAt: now.toISOString(),
      clockedInNow: openRows.length,
      onBreakNow: openRows.filter((row) => row.breaks?.some((b) => b.end_at === null)).length,
      hoursThisWeekMinutes: entries.reduce((t, e) => t + e.metrics.workedMinutes, 0),
      overtimeThisWeekMinutes: entries.reduce((t, e) => t + e.metrics.overtimeMinutes, 0),
      lateArrivalsToday: entries.filter((e) => new Date(e.clockIn) >= today.from && e.metrics.isLate).length,
      shiftsToday: shiftsToday.count ?? 0,
      pendingApprovals: pending.count ?? 0,
      activeEmployees: employees.count ?? 0,
      week: { from: week.from.toISOString(), to: week.to.toISOString() },
      dailyThisWeek: days,
    };
  }

  /** The live "who is clocked in" board. */
  async clockedIn(db: SupabaseClient): Promise<TimeEntryDto[]> {
    const [rows, rules] = await Promise.all([
      db
        .from('time_entries')
        .select(ENTRY_SELECT)
        .is('clock_out', null)
        .order('clock_in')
        .then((result) => unwrap<TimeEntryRow[]>(result)),
      this.breakRules.domainRules(),
    ]);
    const now = new Date();
    return rows.map((row) => toTimeEntry(row, rules, { now, lateGraceMinutes: this.env.LATE_GRACE_MINUTES }));
  }

  // ---------------------------------------------------------------------------

  private resolveRange(query: ReportQuery): DateRange {
    const zone = this.env.APP_TIMEZONE;
    if (query.from && query.to) return localDateRange(query.from, query.to, zone);
    // default: the last 4 weeks including the current one
    const current = weekRange(zone);
    return { from: DateTime.fromJSDate(current.from, { zone }).minus({ weeks: 3 }).toJSDate(), to: current.to };
  }

  private entriesIn(db: SupabaseClient, range: DateRange, userId?: string): Promise<TimeEntryRow[]> {
    return fetchAll<TimeEntryRow>((from, to) => {
      let q = db
        .from('time_entries')
        .select(ENTRY_FOR_REPORT)
        .gte('clock_in', range.from.toISOString())
        .lt('clock_in', range.to.toISOString())
        .order('clock_in')
        .order('id')
        .range(from, to);
      if (userId) q = q.eq('user_id', userId);
      return q;
    });
  }

  private async store(actorId: string, filename: string, csv: string): Promise<string | null> {
    const storage = this.supabase.service.storage.from(EXPORT_BUCKET);
    const path = `${actorId}/${Date.now()}-${filename}`;
    const { error } = await storage.upload(path, Buffer.from(csv, 'utf8'), { contentType: 'text/csv', upsert: false });
    if (error) {
      this.log.warn({ err: error }, 'storing CSV export failed');
      return null;
    }
    const { data, error: signError } = await storage.createSignedUrl(path, 60 * 60, { download: filename });
    if (signError) {
      this.log.warn({ err: signError }, 'signing CSV export URL failed');
      return null;
    }
    return data.signedUrl;
  }
}
