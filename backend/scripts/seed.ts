/**
 * Demo data: 1 admin, 1 manager, 6 employees, two weeks of shifts & time
 * entries (incl. overtime, late arrivals, missed breaks, corrections,
 * approvals), a live "today" and two weeks of upcoming shifts.
 *
 * Re-runnable: seeded accounts are deleted (cascade) and recreated, so the
 * "today" part is always relative to the moment you run it.
 * Deterministic: a seeded PRNG keeps the data stable between runs.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DateTime } from 'luxon';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ZONE = process.env.APP_TIMEZONE ?? 'Africa/Cairo';

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('✖ SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see .env.example)');
  process.exit(1);
}

const db: SupabaseClient = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(20261216);
const chance = (p: number) => random() < p;
const between = (min: number, max: number) => Math.round(min + random() * (max - min));
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------
type Role = 'employee' | 'manager' | 'admin';
interface SeedUser {
  email: string;
  password: string;
  fullName: string;
  role: Role;
  weeklyTargetHours: number;
  /** local shift template: start hour, length in hours */
  template?: { start: number; hours: number; location: string };
}

const LOCATIONS = ['Cairo HQ · Floor 3', 'New Cairo Branch', 'Smart Village Office', 'Warehouse · 6th of October'] as const;

const USERS: SeedUser[] = [
  { email: 'admin@example.com', password: 'Admin123!', fullName: 'Nour El-Din Fahmy', role: 'admin', weeklyTargetHours: 40 },
  { email: 'manager@example.com', password: 'Manager123!', fullName: 'Karim Mansour', role: 'manager', weeklyTargetHours: 40 },
  {
    email: 'employee@example.com',
    password: 'Employee123!',
    fullName: 'Omar Hassan',
    role: 'employee',
    weeklyTargetHours: 40,
    template: { start: 9, hours: 8.5, location: LOCATIONS[0] },
  },
  {
    email: 'sara.ahmed@example.com',
    password: 'Employee123!',
    fullName: 'Sara Ahmed',
    role: 'employee',
    weeklyTargetHours: 40,
    template: { start: 8, hours: 8.5, location: LOCATIONS[0] },
  },
  {
    email: 'youssef.ali@example.com',
    password: 'Employee123!',
    fullName: 'Youssef Ali',
    role: 'employee',
    weeklyTargetHours: 40,
    template: { start: 10, hours: 8.5, location: LOCATIONS[1] },
  },
  {
    email: 'mariam.khaled@example.com',
    password: 'Employee123!',
    fullName: 'Mariam Khaled',
    role: 'employee',
    weeklyTargetHours: 32,
    template: { start: 9, hours: 6.5, location: LOCATIONS[2] },
  },
  {
    email: 'ahmed.fathy@example.com',
    password: 'Employee123!',
    fullName: 'Ahmed Fathy',
    role: 'employee',
    weeklyTargetHours: 40,
    template: { start: 12, hours: 8.5, location: LOCATIONS[3] },
  },
  {
    email: 'laila.samir@example.com',
    password: 'Employee123!',
    fullName: 'Laila Samir',
    role: 'employee',
    weeklyTargetHours: 20,
    template: { start: 13, hours: 5, location: LOCATIONS[1] },
  },
];

const CORRECTION_NOTES = [
  'Forgot to clock out — confirmed with team lead',
  'Clock-in on wrong device, adjusted to badge log',
  'Client visit before arriving at the office',
  'App was offline at the warehouse, time from paper sheet',
];

/** Egyptian work week: Sunday – Thursday */
const isWorkday = (day: DateTime) => day.weekday !== 5 && day.weekday !== 6;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function must<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function removeSeedUsers(): Promise<void> {
  const emails = new Set(USERS.map((u) => u.email));
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listing users: ${error.message}`);
    for (const user of data.users) {
      if (user.email && emails.has(user.email)) {
        const { error: delError } = await db.auth.admin.deleteUser(user.id);
        if (delError) throw new Error(`deleting ${user.email}: ${delError.message}`);
      }
    }
    if (data.users.length < 1000) break;
  }
}

async function createSeedUser(user: SeedUser): Promise<string> {
  const { data, error } = await db.auth.admin.createUser({
    email: user.email,
    password: user.password,
    email_confirm: true,
    user_metadata: { full_name: user.fullName },
  });
  if (error || !data.user) throw new Error(`creating ${user.email}: ${error?.message}`);
  await must(
    db
      .from('profiles')
      .update({ role: user.role, weekly_target_hours: user.weeklyTargetHours, full_name: user.fullName })
      .eq('id', data.user.id),
    `profile of ${user.email}`,
  );
  return data.user.id;
}

interface ShiftInsert {
  user_id: string;
  planned_start: string;
  planned_end: string;
  location: string;
  status?: 'scheduled' | 'cancelled';
  notes?: string | null;
  created_by: string;
}

interface EntryPlan {
  shiftIndex: number;
  user_id: string;
  clock_in: DateTime;
  clock_out: DateTime | null;
  status: 'pending' | 'approved' | 'corrected';
  breaks: { start: DateTime; end: DateTime | null }[];
  corrected?: { note: string };
  approved?: boolean;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(`Seeding ${SUPABASE_URL} (time zone ${ZONE})\n`);

  await removeSeedUsers();
  const ids = new Map<string, string>();
  for (const user of USERS) {
    ids.set(user.email, await createSeedUser(user));
    console.log(`✔ ${user.role.padEnd(8)} ${user.email}`);
  }
  const adminId = ids.get('admin@example.com')!;
  const managerId = ids.get('manager@example.com')!;

  const now = DateTime.now().setZone(ZONE);
  const today = now.startOf('day');
  const shifts: ShiftInsert[] = [];
  const plans: EntryPlan[] = [];

  const employees = USERS.filter((u) => u.role === 'employee');

  for (const employee of employees) {
    const userId = ids.get(employee.email)!;
    const tpl = employee.template!;

    // ---- two weeks of history ---------------------------------------------
    for (let offset = 14; offset >= 1; offset--) {
      const day = today.minus({ days: offset });
      if (!isWorkday(day)) continue;

      const start = day.set({ hour: tpl.start, minute: 0 });
      const end = start.plus({ minutes: tpl.hours * 60 });
      const location = chance(0.85) ? tpl.location : pick(LOCATIONS);
      const shiftIndex = shifts.push({
        user_id: userId,
        planned_start: start.toISO()!,
        planned_end: end.toISO()!,
        location,
        created_by: managerId,
      }) - 1;

      if (chance(0.06)) continue; // absent

      const late = chance(0.2);
      const overtime = chance(0.27);
      const clockIn = start.plus({ minutes: late ? between(8, 42) : between(-12, 4) });
      const clockOut = end.plus({ minutes: overtime ? between(35, 150) : between(-6, 10) });
      const worked = clockOut.diff(clockIn, 'minutes').minutes;

      const breaks: EntryPlan['breaks'] = [];
      const breakStyle = random();
      if (worked >= 300 && breakStyle < 0.82) {
        const breakStart = clockIn.plus({ minutes: between(200, 260) });
        breaks.push({ start: breakStart, end: breakStart.plus({ minutes: pick([30, 30, 35, 45]) }) });
      } else if (worked >= 300 && breakStyle < 0.9) {
        const first = clockIn.plus({ minutes: between(110, 150) });
        const second = clockIn.plus({ minutes: between(280, 320) });
        breaks.push({ start: first, end: first.plus({ minutes: 15 }) }, { start: second, end: second.plus({ minutes: 20 }) });
      } else if (worked < 300) {
        const breakStart = clockIn.plus({ minutes: between(120, 150) });
        if (chance(0.5)) breaks.push({ start: breakStart, end: breakStart.plus({ minutes: 15 }) });
      } // else: missed break → break-rule violation

      const olderWeek = offset > 7;
      const roll = random();
      let status: EntryPlan['status'];
      if (olderWeek) status = roll < 0.72 ? 'approved' : roll < 0.9 ? 'corrected' : 'pending';
      else status = roll < 0.25 ? 'approved' : roll < 0.33 ? 'corrected' : 'pending';

      plans.push({
        shiftIndex,
        user_id: userId,
        clock_in: clockIn,
        clock_out: clockOut,
        status,
        breaks,
        ...(status === 'corrected' ? { corrected: { note: pick(CORRECTION_NOTES) } } : {}),
        approved: status === 'approved',
      });
    }

    // ---- upcoming two weeks (incl. the rest of today) -----------------------
    for (let offset = 1; offset <= 14; offset++) {
      const day = today.plus({ days: offset });
      if (!isWorkday(day)) continue;
      const start = day.set({ hour: tpl.start, minute: 0 });
      shifts.push({
        user_id: userId,
        planned_start: start.toISO()!,
        planned_end: start.plus({ minutes: tpl.hours * 60 }).toISO()!,
        location: tpl.location,
        created_by: managerId,
        ...(offset === 3 && employee.email === 'laila.samir@example.com'
          ? { status: 'cancelled' as const, notes: 'Public holiday cover no longer needed' }
          : {}),
      });
    }
  }

  // ---- today: a live picture for the dashboard -----------------------------
  const roundDown = (dt: DateTime, minutes: number) =>
    dt.set({ minute: Math.floor(dt.minute / minutes) * minutes, second: 0, millisecond: 0 });
  const earliest = today.plus({ minutes: 30 });
  const clamp = (dt: DateTime) => (dt < earliest ? earliest : dt);

  const todayPlan: { email: string; startOffsetMin: number; lengthMin: number; live?: { lateMin: number; onBreak?: boolean } }[] = [
    // the demo employee: shift running now, NOT clocked in yet → demo clock-in
    { email: 'employee@example.com', startOffsetMin: 0, lengthMin: 510 },
    { email: 'sara.ahmed@example.com', startOffsetMin: -150, lengthMin: 510, live: { lateMin: -4 } },
    { email: 'youssef.ali@example.com', startOffsetMin: -95, lengthMin: 510, live: { lateMin: 23 } },
    { email: 'mariam.khaled@example.com', startOffsetMin: -200, lengthMin: 390, live: { lateMin: 2, onBreak: true } },
    { email: 'ahmed.fathy@example.com', startOffsetMin: 120, lengthMin: 510 },
  ];

  for (const plan of todayPlan) {
    const userId = ids.get(plan.email)!;
    const start = clamp(roundDown(now.plus({ minutes: plan.startOffsetMin }), 15));
    const end = start.plus({ minutes: plan.lengthMin });
    const shiftIndex = shifts.push({
      user_id: userId,
      planned_start: start.toISO()!,
      planned_end: end.toISO()!,
      location: USERS.find((u) => u.email === plan.email)!.template!.location,
      created_by: managerId,
    }) - 1;

    if (!plan.live) continue;
    const clockIn = clamp(start.plus({ minutes: plan.live.lateMin }));
    if (clockIn >= now.minus({ minutes: 5 })) continue;
    const breaks: EntryPlan['breaks'] = [];
    if (plan.live.onBreak && now.diff(clockIn, 'minutes').minutes > 30) {
      breaks.push({ start: now.minus({ minutes: 12 }), end: null });
    }
    plans.push({ shiftIndex, user_id: userId, clock_in: clockIn, clock_out: null, status: 'pending', breaks });
  }

  // ---- write ---------------------------------------------------------------
  const insertedShifts = (await must(db.from('shifts').insert(shifts).select('id'), 'inserting shifts')) ?? [];

  const entryRows = plans.map((p) => {
    const correctedIn = p.corrected ? p.clock_in.minus({ minutes: between(5, 20) }) : p.clock_in;
    return {
      user_id: p.user_id,
      shift_id: insertedShifts[p.shiftIndex]!.id,
      clock_in: correctedIn.toISO()!,
      clock_out: p.clock_out?.toISO() ?? null,
      status: p.status,
      ...(p.corrected
        ? {
            corrected_by: managerId,
            correction_note: p.corrected.note,
            corrected_at: (p.clock_out ?? now).plus({ days: 1 }).toISO(),
          }
        : {}),
      ...(p.approved ? { approved_by: adminId, approved_at: (p.clock_out ?? now).plus({ days: 2 }).toISO() } : {}),
    };
  });
  const insertedEntries = (await must(db.from('time_entries').insert(entryRows).select('id'), 'inserting time entries')) ?? [];

  const breakRows = plans.flatMap((p, i) =>
    p.breaks.map((b) => ({
      time_entry_id: insertedEntries[i]!.id,
      start_at: b.start.toISO()!,
      end_at: b.end?.toISO() ?? null,
    })),
  );
  if (breakRows.length) await must(db.from('breaks').insert(breakRows), 'inserting breaks');

  const closedIds = insertedEntries.filter((_, i) => plans[i]!.clock_out !== null).map((e) => e.id);
  await must(db.rpc('refresh_break_compliance', { p_entry_ids: closedIds }), 'evaluating break rules');

  const { count: violations } = await db
    .from('time_entries')
    .select('id', { count: 'exact', head: true })
    .eq('break_violation', true);

  console.log(`
✔ ${shifts.length} shifts, ${plans.length} time entries, ${breakRows.length} breaks
  late arrivals: ${plans.filter((p) => p.clock_in > DateTime.fromISO(shifts[p.shiftIndex]!.planned_start).plus({ minutes: 5 })).length}
  overtime days: ${plans.filter((p) => p.clock_out && p.clock_out > DateTime.fromISO(shifts[p.shiftIndex]!.planned_end).plus({ minutes: 30 })).length}
  live (clocked in now): ${plans.filter((p) => !p.clock_out).length}
  break-rule violations: ${violations ?? 0}

Test credentials
  admin     admin@example.com      Admin123!
  manager   manager@example.com    Manager123!
  employee  employee@example.com   Employee123!   (shift running now — ready to clock in)
  (all other employees use Employee123!)
`);
}

main().catch((err: Error) => {
  console.error(`✖ Seed failed: ${err.message}`);
  process.exit(1);
});
