-- =============================================================================
-- 0004 · Storage buckets & Realtime
-- =============================================================================

-- avatars: public read (URLs are rendered in the apps), writes via API only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- exports: private, generated CSV reports, accessed through short-lived signed URLs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exports', 'exports', false, 10485760, array['text/csv'])
on conflict (id) do nothing;

-- Realtime: the dashboard's live "who is clocked in" board.
-- Change events respect RLS, so only staff receive other people's rows.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'time_entries'
  ) then
    alter publication supabase_realtime add table public.time_entries;
  end if;
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'breaks'
  ) then
    alter publication supabase_realtime add table public.breaks;
  end if;
end $$;
