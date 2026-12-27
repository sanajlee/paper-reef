-- Additive migration. Does not modify archive or daily catch records.
create table if not exists public.paper_reef_discovery_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.paper_reef_discovery_preferences enable row level security;
revoke all on public.paper_reef_discovery_preferences from anon;
grant select, insert, update on public.paper_reef_discovery_preferences to authenticated;
drop policy if exists "Own discovery preferences read" on public.paper_reef_discovery_preferences;
create policy "Own discovery preferences read" on public.paper_reef_discovery_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Own discovery preferences insert" on public.paper_reef_discovery_preferences;
create policy "Own discovery preferences insert" on public.paper_reef_discovery_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Own discovery preferences update" on public.paper_reef_discovery_preferences;
create policy "Own discovery preferences update" on public.paper_reef_discovery_preferences
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
