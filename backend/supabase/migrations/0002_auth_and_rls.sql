-- =============================================================================
-- 0002 · Auth integration, JWT role claim & Row Level Security
--
-- Security model
--   * The role lives in profiles.role and is mirrored into
--     auth.users.raw_app_meta_data.role → it is part of every JWT
--     (`app_metadata.role`). app_metadata can only be written server-side,
--     so a user can never grant themselves a role.
--   * Clients (anon / authenticated) are READ-ONLY on every table and RLS
--     scopes what they see: employees → own rows, admin/manager → everything.
--   * Every write goes through the Fastify API (service role) after the API
--     has verified the JWT and the role.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- New auth user → profile (role is ALWAYS employee on sign-up)
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- profiles.role → JWT claim (auth.users.raw_app_meta_data.role)
-- ---------------------------------------------------------------------------
create or replace function private.sync_role_claim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
                             || jsonb_build_object('role', new.role::text)
   where id = new.id;
  return new;
end;
$$;

drop trigger if exists profiles_sync_role_claim on public.profiles;
create trigger profiles_sync_role_claim
  after insert or update of role on public.profiles
  for each row execute function private.sync_role_claim();

-- ---------------------------------------------------------------------------
-- RLS helpers (read the role from the verified JWT)
-- ---------------------------------------------------------------------------
create or replace function private.jwt_role()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', 'employee');
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.jwt_role() in ('admin', 'manager');
$$;

grant usage on schema private to authenticated;
grant execute on function private.jwt_role() to authenticated;
grant execute on function private.is_staff() to authenticated;
revoke execute on function private.handle_new_user() from public;
revoke execute on function private.sync_role_claim() from public;

-- ---------------------------------------------------------------------------
-- Privileges: clients may only SELECT; nothing for anon
-- ---------------------------------------------------------------------------
revoke all on public.profiles, public.shifts, public.time_entries, public.breaks, public.break_rules
  from anon, authenticated;
grant select on public.profiles, public.shifts, public.time_entries, public.breaks, public.break_rules
  to authenticated;
grant all on public.profiles, public.shifts, public.time_entries, public.breaks, public.break_rules
  to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.shifts       enable row level security;
alter table public.time_entries enable row level security;
alter table public.breaks       enable row level security;
alter table public.break_rules  enable row level security;

drop policy if exists "profiles: self or staff can read" on public.profiles;
create policy "profiles: self or staff can read" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists "shifts: owner or staff can read" on public.shifts;
create policy "shifts: owner or staff can read" on public.shifts
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists "time_entries: owner or staff can read" on public.time_entries;
create policy "time_entries: owner or staff can read" on public.time_entries
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists "breaks: owner or staff can read" on public.breaks;
create policy "breaks: owner or staff can read" on public.breaks
  for select to authenticated
  using (
    exists (
      select 1 from public.time_entries te
       where te.id = breaks.time_entry_id
         and (te.user_id = (select auth.uid()) or (select private.is_staff()))
    )
  );

drop policy if exists "break_rules: any signed-in user can read" on public.break_rules;
create policy "break_rules: any signed-in user can read" on public.break_rules
  for select to authenticated
  using (true);
