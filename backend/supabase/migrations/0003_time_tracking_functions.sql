-- =============================================================================
-- 0003 · Time-tracking state machine
--
-- Clock-in / clock-out / breaks / corrections are implemented as Postgres
-- functions so each transition is ONE atomic transaction that uses the
-- database clock (now()) — never a client-supplied timestamp.
-- Combined with the partial unique indexes + exclusion constraints from 0001,
-- double clock-ins, overlapping entries and parallel breaks are impossible
-- even under concurrent requests.
--
-- All functions are SECURITY DEFINER and executable by service_role ONLY:
-- the Fastify API is the single write gateway.
-- Errors are raised with stable machine-readable messages that the API maps
-- to HTTP status codes.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Break rules
-- ---------------------------------------------------------------------------
insert into public.break_rules (min_work_minutes, required_break_minutes)
values (360, 30), (540, 45)
on conflict (min_work_minutes) do nothing;

-- Required break for a given amount of (net) worked minutes.
create or replace function private.required_break_minutes(p_worked_minutes numeric)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select r.required_break_minutes
      from public.break_rules r
     where r.min_work_minutes <= p_worked_minutes
     order by r.min_work_minutes desc
     limit 1
  ), 0);
$$;

-- Recomputes break_violation / break_deficit_minutes of a closed entry.
-- The deficit is deducted from paid time ("applies break rules").
create or replace function private.evaluate_break_compliance(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry    public.time_entries;
  v_break    numeric;
  v_worked   numeric;
  v_required integer;
begin
  select * into v_entry from public.time_entries where id = p_entry_id;
  if not found then
    return;
  end if;

  if v_entry.clock_out is null then
    update public.time_entries
       set break_violation = false, break_deficit_minutes = 0
     where id = p_entry_id
       and (break_violation or break_deficit_minutes <> 0);
    return;
  end if;

  select coalesce(round(sum(extract(epoch from (coalesce(b.end_at, v_entry.clock_out) - b.start_at)) / 60)), 0)
    into v_break
    from public.breaks b
   where b.time_entry_id = p_entry_id;

  v_worked   := round(extract(epoch from (v_entry.clock_out - v_entry.clock_in)) / 60) - v_break;
  v_required := private.required_break_minutes(v_worked);

  update public.time_entries
     set break_violation       = v_break < v_required,
         break_deficit_minutes = greatest(0, v_required - v_break)::integer
   where id = p_entry_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- clock_in — server timestamp, linked to today's planned shift
-- p_day_start / p_day_end = "today" in the company time zone (passed by API)
-- ---------------------------------------------------------------------------
create or replace function public.clock_in(
  p_user_id   uuid,
  p_day_start timestamptz,
  p_day_end   timestamptz
)
returns public.time_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift_id uuid;
  v_entry    public.time_entries;
begin
  if exists (select 1 from public.time_entries where user_id = p_user_id and clock_out is null) then
    raise exception 'ALREADY_CLOCKED_IN';
  end if;

  -- today's scheduled shift (or a night shift that is running right now)
  -- that has not been used by another entry yet — closest start wins
  select s.id
    into v_shift_id
    from public.shifts s
   where s.user_id = p_user_id
     and s.status = 'scheduled'
     and (
       (s.planned_start < p_day_end and s.planned_end > p_day_start)
       or now() between s.planned_start and s.planned_end
     )
     and s.planned_end > now() - interval '2 hours'
     and not exists (select 1 from public.time_entries te where te.shift_id = s.id)
   order by abs(extract(epoch from (s.planned_start - now())))
   limit 1;

  insert into public.time_entries (user_id, shift_id, clock_in)
  values (p_user_id, v_shift_id, now())
  returning * into v_entry;

  return v_entry;
exception
  when unique_violation or exclusion_violation then
    raise exception 'ALREADY_CLOCKED_IN';
end;
$$;

-- ---------------------------------------------------------------------------
-- clock_out — closes the open entry (and a running break), applies break rules
-- ---------------------------------------------------------------------------
create or replace function public.clock_out(p_user_id uuid)
returns public.time_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.time_entries;
begin
  select * into v_entry
    from public.time_entries
   where user_id = p_user_id and clock_out is null
   for update;

  if not found then
    raise exception 'NOT_CLOCKED_IN';
  end if;

  update public.breaks
     set end_at = now()
   where time_entry_id = v_entry.id and end_at is null;

  update public.time_entries
     set clock_out = now()
   where id = v_entry.id;

  perform private.evaluate_break_compliance(v_entry.id);

  select * into v_entry from public.time_entries where id = v_entry.id;
  return v_entry;
end;
$$;

-- ---------------------------------------------------------------------------
-- start_break — only on the caller's own OPEN entry, one break at a time
-- ---------------------------------------------------------------------------
create or replace function public.start_break(p_user_id uuid, p_entry_id uuid)
returns public.breaks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.time_entries;
  v_break public.breaks;
begin
  select * into v_entry
    from public.time_entries
   where id = p_entry_id and user_id = p_user_id
   for update;

  if not found then
    raise exception 'ENTRY_NOT_FOUND';
  end if;
  if v_entry.clock_out is not null then
    raise exception 'ENTRY_CLOSED';
  end if;
  if exists (select 1 from public.breaks where time_entry_id = p_entry_id and end_at is null) then
    raise exception 'BREAK_ALREADY_RUNNING';
  end if;

  insert into public.breaks (time_entry_id, start_at)
  values (p_entry_id, now())
  returning * into v_break;

  return v_break;
exception
  when unique_violation or exclusion_violation then
    raise exception 'BREAK_ALREADY_RUNNING';
end;
$$;

-- ---------------------------------------------------------------------------
-- end_break
-- ---------------------------------------------------------------------------
create or replace function public.end_break(p_user_id uuid, p_break_id uuid)
returns public.breaks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_break public.breaks;
begin
  select b.* into v_break
    from public.breaks b
    join public.time_entries te on te.id = b.time_entry_id
   where b.id = p_break_id and te.user_id = p_user_id
   for update of b;

  if not found then
    raise exception 'BREAK_NOT_FOUND';
  end if;
  if v_break.end_at is not null then
    raise exception 'BREAK_ALREADY_ENDED';
  end if;

  update public.breaks
     set end_at = greatest(now(), start_at + interval '1 second')
   where id = p_break_id
  returning * into v_break;

  return v_break;
end;
$$;

-- ---------------------------------------------------------------------------
-- correct_time_entry — admin/manager correction with a mandatory note
-- ---------------------------------------------------------------------------
create or replace function public.correct_time_entry(
  p_entry_id  uuid,
  p_actor_id  uuid,
  p_clock_in  timestamptz,
  p_clock_out timestamptz,
  p_note      text
)
returns public.time_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.time_entries;
  v_in    timestamptz;
  v_out   timestamptz;
begin
  if p_note is null or char_length(trim(p_note)) < 3 then
    raise exception 'CORRECTION_NOTE_REQUIRED';
  end if;

  select * into v_entry from public.time_entries where id = p_entry_id for update;
  if not found then
    raise exception 'ENTRY_NOT_FOUND';
  end if;

  v_in  := coalesce(p_clock_in, v_entry.clock_in);
  v_out := coalesce(p_clock_out, v_entry.clock_out);

  if v_out is not null and v_out <= v_in then
    raise exception 'INVALID_TIME_RANGE';
  end if;
  if v_in > now() or (v_out is not null and v_out > now()) then
    raise exception 'TIME_IN_FUTURE';
  end if;

  -- closing a forgotten entry: end / drop a break that is still running
  if v_entry.clock_out is null and v_out is not null then
    delete from public.breaks
     where time_entry_id = p_entry_id and end_at is null and start_at >= v_out;
    update public.breaks
       set end_at = v_out
     where time_entry_id = p_entry_id and end_at is null;
  end if;

  if exists (
    select 1 from public.breaks b
     where b.time_entry_id = p_entry_id
       and (b.start_at < v_in or (v_out is not null and coalesce(b.end_at, v_out) > v_out))
  ) then
    raise exception 'BREAKS_OUTSIDE_ENTRY';
  end if;

  update public.time_entries
     set clock_in        = v_in,
         clock_out       = v_out,
         status          = 'corrected',
         corrected_by    = p_actor_id,
         correction_note = trim(p_note),
         corrected_at    = now(),
         approved_by     = null,
         approved_at     = null
   where id = p_entry_id;

  perform private.evaluate_break_compliance(p_entry_id);

  select * into v_entry from public.time_entries where id = p_entry_id;
  return v_entry;
end;
$$;

-- ---------------------------------------------------------------------------
-- approve_time_entry
-- ---------------------------------------------------------------------------
create or replace function public.approve_time_entry(p_entry_id uuid, p_actor_id uuid)
returns public.time_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.time_entries;
begin
  select * into v_entry from public.time_entries where id = p_entry_id for update;
  if not found then
    raise exception 'ENTRY_NOT_FOUND';
  end if;
  if v_entry.clock_out is null then
    raise exception 'ENTRY_STILL_OPEN';
  end if;

  update public.time_entries
     set status      = 'approved',
         approved_by = p_actor_id,
         approved_at = now()
   where id = p_entry_id
  returning * into v_entry;

  return v_entry;
end;
$$;

-- ---------------------------------------------------------------------------
-- refresh_break_compliance — used by the seed script after bulk inserts
-- ---------------------------------------------------------------------------
create or replace function public.refresh_break_compliance(p_entry_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid;
  v_count integer := 0;
begin
  foreach v_id in array coalesce(p_entry_ids, '{}') loop
    perform private.evaluate_break_compliance(v_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Only the API (service_role) may execute the state machine
-- ---------------------------------------------------------------------------
revoke execute on function public.clock_in(uuid, timestamptz, timestamptz)                         from public, anon, authenticated;
revoke execute on function public.clock_out(uuid)                                                 from public, anon, authenticated;
revoke execute on function public.start_break(uuid, uuid)                                         from public, anon, authenticated;
revoke execute on function public.end_break(uuid, uuid)                                           from public, anon, authenticated;
revoke execute on function public.correct_time_entry(uuid, uuid, timestamptz, timestamptz, text)  from public, anon, authenticated;
revoke execute on function public.approve_time_entry(uuid, uuid)                                  from public, anon, authenticated;
revoke execute on function public.refresh_break_compliance(uuid[])                                from public, anon, authenticated;
revoke execute on function private.evaluate_break_compliance(uuid)                                from public;
revoke execute on function private.required_break_minutes(numeric)                                from public;

grant execute on function public.clock_in(uuid, timestamptz, timestamptz)                         to service_role;
grant execute on function public.clock_out(uuid)                                                 to service_role;
grant execute on function public.start_break(uuid, uuid)                                         to service_role;
grant execute on function public.end_break(uuid, uuid)                                           to service_role;
grant execute on function public.correct_time_entry(uuid, uuid, timestamptz, timestamptz, text)  to service_role;
grant execute on function public.approve_time_entry(uuid, uuid)                                  to service_role;
grant execute on function public.refresh_break_compliance(uuid[])                                to service_role;
