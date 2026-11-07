-- IntentShare v4 · single-participant lab sessions (IRB STUDY2026_00000385, build brief v4 §4)
-- Everything lives in schema is4, which is NOT exposed through the Supabase Data API.
-- The Next.js server reaches it only through public.is4_api(p_key, p_op, p_args), which checks SERVER_RPC_KEY.
-- No participant names are stored anywhere: a session is identified by its participant ID (P01, P02… / DEV01…).

create schema if not exists is4;
revoke all on schema is4 from public;

create table if not exists is4.config (
  key   text primary key,
  value text not null
);

-- One row per participant session (the artifact's "workspace").
create table if not exists is4.workspaces (
  id            text primary key,
  pid           text not null unique,                 -- P01… (study / pilot) or DEV01… (developer mode)
  origin        text not null default 'study' check (origin in ('study', 'pilot', 'dev')),
  me            jsonb not null default '{}'::jsonb,   -- {pid, city, neighborhood}; never a name
  personas      jsonb not null default '[]'::jsonb,   -- the 5 mock contacts as used in this session
  pinned        jsonb not null default '{}'::jsonb,   -- {chatId: title}
  app_version   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  withdrawn_at  timestamptz
);

-- One row per page load.
create table if not exists is4.sessions (
  id            text primary key,
  workspace_id  text not null references is4.workspaces(id) on delete cascade,
  mode          text,                                 -- user | dev
  user_agent    text,
  viewport      text,
  tz            text,
  started_at    timestamptz not null default now()
);
create index if not exists sessions_ws on is4.sessions(workspace_id);

-- One row per sent message (text, card, or plain link). doc = the full message as the page stores it.
create table if not exists is4.messages (
  id            text primary key,
  workspace_id  text not null references is4.workspaces(id) on delete cascade,
  chat_id       text,                                 -- persona id (p1…p5)
  kind          text not null check (kind in ('text', 'card', 'plain')),
  client_ts     timestamptz,
  doc           jsonb not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists messages_ws on is4.messages(workspace_id, client_ts);

-- Append-only interaction log. id comes from the browser, so re-sent batches are ignored.
create table if not exists is4.events (
  id            text primary key,
  workspace_id  text not null references is4.workspaces(id) on delete cascade,
  session_id    text,
  seq           integer,
  type          text not null,
  client_ts     timestamptz,
  perf_ms       integer,
  server_ts     timestamptz not null default now(),
  chat_id       text,
  chat_rel      text,
  draft_id      text,
  mode          text,
  condition     text,
  data          jsonb not null default '{}'::jsonb
);
create index if not exists events_ws_ts on is4.events(workspace_id, client_ts);
create index if not exists events_type on is4.events(type);
create index if not exists events_draft on is4.events(draft_id);

-- Every Claude API call: the complete prompt as sent and the complete raw output.
create table if not exists is4.ai_calls (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       text references is4.workspaces(id) on delete cascade,
  task               text not null,                  -- intent | card | add_detail | page_knowledge
  tier               text,
  model              text,
  prompt_file        text,
  prompt_version     text,
  prompt             text,
  input              jsonb,                          -- the structured inputs the page sent
  raw_output         text,
  output             jsonb,
  stop_reason        text,
  input_tokens       integer,
  output_tokens      integer,
  latency_ms         integer,
  error              text,
  request_id         text,
  client_request_id  text,
  session_id         text,
  chat_id            text,
  chat_rel           text,
  draft_id           text,
  mode               text,
  created_at         timestamptz not null default now()
);
create index if not exists ai_calls_ws on is4.ai_calls(workspace_id, created_at);

-- settings: 'personas' = persona template edited in developer mode (new sessions start from it).
create table if not exists is4.settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- Pages the server read (YouTube transcript, Reddit, article text). Not participant data.
create table if not exists is4.content_cache (
  url         text primary key,
  adapter     text,
  content     jsonb not null,
  fetched_at  timestamptz not null default now()
);

alter table is4.config        enable row level security;
alter table is4.workspaces    enable row level security;
alter table is4.sessions      enable row level security;
alter table is4.messages      enable row level security;
alter table is4.events        enable row level security;
alter table is4.ai_calls      enable row level security;
alter table is4.settings      enable row level security;
alter table is4.content_cache enable row level security;
