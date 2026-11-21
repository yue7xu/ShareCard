-- ShareCard v2 usability logging. Tables are prefixed sc2_ so they can live next to other tables.

create table if not exists public.sc2_sessions (
  id uuid primary key,
  code text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists public.sc2_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sc2_sessions(id) on delete cascade,
  at timestamptz not null default now(),
  type text not null,
  contact text,
  payload jsonb not null default '{}'::jsonb
);
create index if not exists sc2_events_session_idx on public.sc2_events(session_id, at);

create table if not exists public.sc2_place_cache (
  url text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.sc2_sessions enable row level security;
alter table public.sc2_events enable row level security;
alter table public.sc2_place_cache enable row level security;

drop policy if exists sc2_sessions_insert on public.sc2_sessions;
drop policy if exists sc2_events_insert on public.sc2_events;
drop policy if exists sc2_cache_select on public.sc2_place_cache;
drop policy if exists sc2_cache_insert on public.sc2_place_cache;
drop policy if exists sc2_cache_update on public.sc2_place_cache;

-- The app can only add rows to sessions/events; nobody can read them with the public key.
create policy sc2_sessions_insert on public.sc2_sessions for insert to anon with check (true);
create policy sc2_events_insert on public.sc2_events for insert to anon with check (true);

-- The cache holds public page facts only.
create policy sc2_cache_select on public.sc2_place_cache for select to anon using (true);
create policy sc2_cache_insert on public.sc2_place_cache for insert to anon with check (true);
create policy sc2_cache_update on public.sc2_place_cache for update to anon using (true) with check (true);
