/**
 * Executes the real SQL migrations against an in-process Postgres (PGlite)
 * and tests the time-tracking state machine, the role claim sync and RLS.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const migrationsDir = join(root, 'supabase', 'migrations');

let db: PGlite;

async function asRole(role: 'service_role' | 'authenticated' | 'anon', claims: Record<string, unknown> = {}) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]);
  await db.exec(`set role ${role}`);
}

async function asOwner() {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claims', '', false)`);
}

async function createUser(email: string, fullName: string): Promise<string> {
  await asOwner();
  const res = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ full_name: fullName })],
  );
  return res.rows[0]!.id;
}

async function errorOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error('expected the query to fail');
}

beforeAll(async () => {
  db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
  await db.exec(readFileSync(join(import.meta.dirname, 'supabase-stub.sql'), 'utf8'));
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await asOwner();
  await db.exec('delete from auth.users');
});

describe('profiles & role claim', () => {
  it('creates an employee profile on sign-up and mirrors the role into app_metadata', async () => {
    const id = await createUser('sara@example.com', 'Sara Ahmed');
    const profile = await db.query<{ role: string; full_name: string }>(
      'select role, full_name from public.profiles where id = $1',
      [id],
    );
    expect(profile.rows[0]).toEqual({ role: 'employee', full_name: 'Sara Ahmed' });

    const claim = await db.query<{ role: string }>(
      `select raw_app_meta_data ->> 'role' as role from auth.users where id = $1`,
      [id],
    );
    expect(claim.rows[0]!.role).toBe('employee');

    await db.query(`update public.profiles set role = 'admin' where id = $1`, [id]);
    const promoted = await db.query<{ role: string }>(
      `select raw_app_meta_data ->> 'role' as role from auth.users where id = $1`,
      [id],
    );
    expect(promoted.rows[0]!.role).toBe('admin');
  });

  it('ignores a role smuggled in through user metadata', async () => {
    await asOwner();
    const res = await db.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ('evil@example.com', '{"full_name":"Evil","role":"admin"}') returning id`,
    );
    const profile = await db.query<{ role: string }>('select role from public.profiles where id = $1', [
      res.rows[0]!.id,
    ]);
    expect(profile.rows[0]!.role).toBe('employee');
  });
});

describe('time-tracking state machine', () => {
  const today = () => ({
    start: new Date(new Date().setHours(0, 0, 0, 0)).toISOString(),
    end: new Date(new Date().setHours(24, 0, 0, 0)).toISOString(),
  });

  it('clocks in with the server time and links the running shift', async () => {
    const userId = await createUser('emp@example.com', 'Emp');
    const shift = await db.query<{ id: string }>(
      `insert into public.shifts (user_id, planned_start, planned_end, location)
       values ($1, now() - interval '30 minutes', now() + interval '7 hours', 'HQ') returning id`,
      [userId],
    );
    await asRole('service_role');
    const { start, end } = today();
    const entry = await db.query<{ shift_id: string; clock_out: string | null }>(
      'select * from public.clock_in($1, $2, $3)',
      [userId, start, end],
    );
    expect(entry.rows[0]!.shift_id).toBe(shift.rows[0]!.id);
    expect(entry.rows[0]!.clock_out).toBeNull();

    expect(await errorOf(db.query('select * from public.clock_in($1, $2, $3)', [userId, start, end]))).toContain(
      'ALREADY_CLOCKED_IN',
    );
  });

  it('runs one break at a time and closes it on clock-out', async () => {
    const userId = await createUser('emp2@example.com', 'Emp 2');
    await asRole('service_role');
    const { start, end } = today();
    const entry = await db.query<{ id: string }>('select * from public.clock_in($1, $2, $3)', [userId, start, end]);
    const entryId = entry.rows[0]!.id;

    await db.query('select * from public.start_break($1, $2)', [userId, entryId]);
    expect(await errorOf(db.query('select * from public.start_break($1, $2)', [userId, entryId]))).toContain(
      'BREAK_ALREADY_RUNNING',
    );

    const other = await createUser('other@example.com', 'Other');
    await asRole('service_role');
    expect(await errorOf(db.query('select * from public.start_break($1, $2)', [other, entryId]))).toContain(
      'ENTRY_NOT_FOUND',
    );

    await db.query('select * from public.clock_out($1)', [userId]);
    const open = await db.query('select 1 from public.breaks where time_entry_id = $1 and end_at is null', [entryId]);
    expect(open.rows).toHaveLength(0);

    expect(await errorOf(db.query('select * from public.clock_out($1)', [userId]))).toContain('NOT_CLOCKED_IN');
  });

  it('applies break rules on clock-out (7 h without a break → 30 min deficit)', async () => {
    const userId = await createUser('long@example.com', 'Long Day');
    await db.query(
      `insert into public.time_entries (user_id, clock_in) values ($1, now() - interval '7 hours')`,
      [userId],
    );
    await asRole('service_role');
    const res = await db.query<{ break_violation: boolean; break_deficit_minutes: number }>(
      'select * from public.clock_out($1)',
      [userId],
    );
    expect(res.rows[0]).toMatchObject({ break_violation: true, break_deficit_minutes: 30 });
  });

  it('accepts a compliant break', async () => {
    const userId = await createUser('good@example.com', 'Good Day');
    const entry = await db.query<{ id: string }>(
      `insert into public.time_entries (user_id, clock_in) values ($1, now() - interval '7 hours') returning id`,
      [userId],
    );
    await db.query(
      `insert into public.breaks (time_entry_id, start_at, end_at)
       values ($1, now() - interval '4 hours', now() - interval '3 hours 30 minutes')`,
      [entry.rows[0]!.id],
    );
    await asRole('service_role');
    const res = await db.query<{ break_violation: boolean; break_deficit_minutes: number }>(
      'select * from public.clock_out($1)',
      [userId],
    );
    expect(res.rows[0]).toMatchObject({ break_violation: false, break_deficit_minutes: 0 });
  });

  it('requires a note for corrections and only approves closed entries', async () => {
    const userId = await createUser('fix@example.com', 'Fix Me');
    const adminId = await createUser('admin@example.com', 'Admin');
    const entry = await db.query<{ id: string }>(
      `insert into public.time_entries (user_id, clock_in) values ($1, now() - interval '3 hours') returning id`,
      [userId],
    );
    const entryId = entry.rows[0]!.id;
    await asRole('service_role');

    expect(await errorOf(db.query('select * from public.approve_time_entry($1, $2)', [entryId, adminId]))).toContain(
      'ENTRY_STILL_OPEN',
    );
    expect(
      await errorOf(
        db.query('select * from public.correct_time_entry($1, $2, null, now() - interval \'1 hour\', $3)', [
          entryId,
          adminId,
          ' ',
        ]),
      ),
    ).toContain('CORRECTION_NOTE_REQUIRED');

    const corrected = await db.query<{ status: string; corrected_by: string; clock_out: string }>(
      `select * from public.correct_time_entry($1, $2, null, now() - interval '1 hour', 'Forgot to clock out')`,
      [entryId, adminId],
    );
    expect(corrected.rows[0]).toMatchObject({ status: 'corrected', corrected_by: adminId });
    expect(corrected.rows[0]!.clock_out).not.toBeNull();

    const approved = await db.query<{ status: string }>('select * from public.approve_time_entry($1, $2)', [
      entryId,
      adminId,
    ]);
    expect(approved.rows[0]!.status).toBe('approved');
  });

  it('rejects corrections that would overlap another entry', async () => {
    const userId = await createUser('overlap@example.com', 'Overlap');
    const adminId = await createUser('admin2@example.com', 'Admin');
    await db.query(
      `insert into public.time_entries (user_id, clock_in, clock_out)
       values ($1, now() - interval '10 hours', now() - interval '8 hours')`,
      [userId],
    );
    const second = await db.query<{ id: string }>(
      `insert into public.time_entries (user_id, clock_in, clock_out)
       values ($1, now() - interval '6 hours', now() - interval '4 hours') returning id`,
      [userId],
    );
    await asRole('service_role');
    const message = await errorOf(
      db.query(`select * from public.correct_time_entry($1, $2, now() - interval '9 hours', null, 'move it')`, [
        second.rows[0]!.id,
        adminId,
      ]),
    );
    expect(message).toMatch(/time_entries_no_overlap|exclusion/);
  });
});

describe('row level security', () => {
  it('employees read only their own rows, staff read everything, nobody writes directly', async () => {
    const a = await createUser('a@example.com', 'A');
    const b = await createUser('b@example.com', 'B');
    await db.query(
      `insert into public.time_entries (user_id, clock_in, clock_out)
       values ($1, now() - interval '5 hours', now() - interval '1 hour'),
              ($2, now() - interval '5 hours', now() - interval '1 hour')`,
      [a, b],
    );

    await asRole('authenticated', { sub: a, app_metadata: { role: 'employee' } });
    const own = await db.query<{ user_id: string }>('select user_id from public.time_entries');
    expect(own.rows.map((r) => r.user_id)).toEqual([a]);
    const profiles = await db.query('select id from public.profiles');
    expect(profiles.rows).toHaveLength(1);

    expect(
      await errorOf(db.query(`insert into public.time_entries (user_id, clock_in) values ($1, now())`, [a])),
    ).toMatch(/permission denied/);
    expect(await errorOf(db.query(`update public.profiles set role = 'admin' where id = $1`, [a]))).toMatch(
      /permission denied/,
    );
    expect(
      await errorOf(db.query('select * from public.clock_in($1, now(), now())', [a])),
    ).toMatch(/permission denied/);

    await asRole('authenticated', { sub: b, app_metadata: { role: 'manager' } });
    const all = await db.query('select user_id from public.time_entries');
    expect(all.rows).toHaveLength(2);

    await asRole('anon');
    expect(await errorOf(db.query('select * from public.time_entries'))).toMatch(/permission denied/);
  });
});
