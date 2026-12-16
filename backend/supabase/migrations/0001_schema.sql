-- =============================================================================
-- 0001 · Core schema
-- profiles · shifts · time_entries · breaks · break_rules
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum ('employee', 'manager', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.entry_status as enum ('pending', 'approved', 'corrected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.shift_status as enum ('scheduled', 'cancelled');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles — extends auth.users
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  full_name           text not null check (char_length(full_name) between 1 and 120),
  email               text not null,
  role                public.app_role not null default 'employee',
  weekly_target_hours numeric(5, 2) not null default 40 check (weekly_target_hours between 0 and 80),
  avatar_url          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- break_rules — e.g. 30 min required after 6 h of work
-- ---------------------------------------------------------------------------
create table if not exists public.break_rules (
  id                     uuid primary key default gen_random_uuid(),
  min_work_minutes       integer not null unique check (min_work_minutes > 0),
  required_break_minutes integer not null check (required_break_minutes > 0),
  created_at             timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- shifts — planned work
-- ---------------------------------------------------------------------------
create table if not exists public.shifts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  planned_start timestamptz not null,
  planned_end   timestamptz not null,
  location      text not null check (char_length(location) between 1 and 120),
  status        public.shift_status not null default 'scheduled',
  notes         text check (notes is null or char_length(notes) <= 500),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint shifts_time_order check (planned_end > planned_start),
  constraint shifts_max_length check (planned_end - planned_start <= interval '16 hours'),
  -- an employee can never have two overlapping scheduled shifts
  constraint shifts_no_overlap exclude using gist (
    user_id with =,
    tstzrange(planned_start, planned_end) with &&
  ) where (status = 'scheduled')
);

create index if not exists shifts_user_start_idx on public.shifts (user_id, planned_start);
create index if not exists shifts_start_idx on public.shifts (planned_start);

create trigger shifts_touch_updated_at
  before update on public.shifts
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- time_entries — actual worked time
-- ---------------------------------------------------------------------------
create table if not exists public.time_entries (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references public.profiles (id) on delete cascade,
  shift_id              uuid references public.shifts (id) on delete set null,
  clock_in              timestamptz not null,
  clock_out             timestamptz,
  status                public.entry_status not null default 'pending',
  corrected_by          uuid references public.profiles (id) on delete set null,
  correction_note       text check (correction_note is null or char_length(correction_note) between 3 and 500),
  corrected_at          timestamptz,
  approved_by           uuid references public.profiles (id) on delete set null,
  approved_at           timestamptz,
  break_violation       boolean not null default false,
  break_deficit_minutes integer not null default 0 check (break_deficit_minutes >= 0),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint time_entries_time_order check (clock_out is null or clock_out > clock_in),
  constraint time_entries_correction_note check (
    corrected_by is null or correction_note is not null
  ),
  constraint time_entries_approved_closed check (status <> 'approved' or clock_out is not null),
  -- entries of one employee never overlap (an open entry is [clock_in, ∞))
  constraint time_entries_no_overlap exclude using gist (
    user_id with =,
    tstzrange(clock_in, clock_out) with &&
  )
);

-- at most one running entry per employee — makes double clock-in impossible
create unique index if not exists time_entries_one_open_per_user
  on public.time_entries (user_id) where clock_out is null;
create index if not exists time_entries_user_clock_in_idx on public.time_entries (user_id, clock_in desc);
create index if not exists time_entries_clock_in_idx on public.time_entries (clock_in desc);
create index if not exists time_entries_status_idx on public.time_entries (status);
create index if not exists time_entries_shift_idx on public.time_entries (shift_id);

create trigger time_entries_touch_updated_at
  before update on public.time_entries
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- breaks
-- ---------------------------------------------------------------------------
create table if not exists public.breaks (
  id            uuid primary key default gen_random_uuid(),
  time_entry_id uuid not null references public.time_entries (id) on delete cascade,
  start_at      timestamptz not null,
  end_at        timestamptz,
  created_at    timestamptz not null default now(),
  constraint breaks_time_order check (end_at is null or end_at > start_at),
  constraint breaks_no_overlap exclude using gist (
    time_entry_id with =,
    tstzrange(start_at, end_at) with &&
  )
);

create unique index if not exists breaks_one_open_per_entry
  on public.breaks (time_entry_id) where end_at is null;
create index if not exists breaks_entry_idx on public.breaks (time_entry_id);
