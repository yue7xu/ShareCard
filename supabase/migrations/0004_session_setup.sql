-- IRB v1.0 session setup changes: session kinds, combination, phase, attempt, tombstones, content deletion.

-- ---------------------------------------------------------------- workspaces additions

alter table is4.workspaces
  add column if not exists kind        text not null default 'participant'
                                       check (kind in ('participant', 'test', 'pilot')),
  add column if not exists combination int  check (combination between 1 and 9),
  add column if not exists combination_overridden bool not null default false,
  add column if not exists phase       text not null default 'practice'
                                       check (phase in ('practice','warmup','task1','task2','task3','explore','exit')),
  add column if not exists attempt_no  int  not null default 1,
  add column if not exists industry    text;

-- Migrate existing origin values to kind.
-- 'study'  → 'participant', 'pilot' → 'pilot', 'dev' → 'test'
update is4.workspaces set kind = case
  when origin = 'pilot' then 'pilot'
  when origin = 'dev'   then 'test'
  else 'participant'
end where kind = 'participant';  -- only rows not yet set (idempotent)

-- ---------------------------------------------------------------- tombstones (deleted / withdrawn participants)

create table if not exists is4.tombstones (
  pid        text primary key,
  deleted_at timestamptz not null default now()
);

alter table is4.tombstones enable row level security;

-- ---------------------------------------------------------------- events additions

alter table is4.events
  add column if not exists phase            text,
  add column if not exists expected_contact text,
  add column if not exists expected_link    text,
  add column if not exists contact_mismatch bool;

-- ---------------------------------------------------------------- archived attempts

-- Messages and events are linked to workspace + attempt_no.
-- Archived attempts are kept; current attempt_no is on the workspace row.
alter table is4.messages
  add column if not exists attempt_no int not null default 1;

alter table is4.events
  add column if not exists attempt_no int not null default 1;

-- ---------------------------------------------------------------- updated next_pid: kinds + tombstone exclusion
-- Drop the old signature (parameter was named p_origin) before redefining.
drop function if exists is4.next_pid(text);

create or replace function is4.next_pid(p_kind text) returns text
language plpgsql set search_path = '' as $$
declare
  prefix text := case
    when p_kind = 'test'  then 'T'
    when p_kind = 'pilot' then 'PILOT'
    else 'P'
  end;
  pad int := case when p_kind = 'pilot' then 2 else 2 end;
  n int;
begin
  lock table is4.workspaces in share row exclusive mode;
  -- Max of existing workspaces + tombstones for this prefix, then +1.
  select coalesce(
    greatest(
      (select max(substring(pid from length(prefix) + 1)::int)
       from is4.workspaces where pid ~ ('^' || prefix || '[0-9]+$')),
      (select max(substring(pid from length(prefix) + 1)::int)
       from is4.tombstones where pid ~ ('^' || prefix || '[0-9]+$'))
    ), 0) + 1 into n;
  return prefix || lpad(n::text, 2, '0');
end $$;

-- ---------------------------------------------------------------- updated workspace_json: include new fields

create or replace function is4.workspace_json(w is4.workspaces) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', w.id, 'pid', w.pid, 'origin', w.origin, 'kind', w.kind,
    'combination', w.combination, 'combinationOverridden', w.combination_overridden,
    'phase', w.phase, 'attemptNo', w.attempt_no, 'industry', w.industry,
    'me', w.me, 'personas', w.personas, 'pinned', w.pinned,
    'createdAt', (extract(epoch from w.created_at) * 1000)::bigint,
    'withdrawn', w.withdrawn_at is not null,
    'counts', jsonb_build_object(
      'messages', (select count(*) from is4.messages m where m.workspace_id = w.id),
      'events',   (select count(*) from is4.events  e where e.workspace_id = w.id),
      'ai_calls', (select count(*) from is4.ai_calls c where c.workspace_id = w.id)));
$$;

-- ---------------------------------------------------------------- new and updated API ops (appended to is4_api)

create or replace function public.is4_api(p_key text, p_op text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a   jsonb := coalesce(p_args, '{}'::jsonb);
  w   is4.workspaces;
  ws  text := a->>'workspace_id';
  r   jsonb;
  n   int;
  pid_val text;
begin
  perform is4.assert_server(p_key);

  if p_op = 'ping' then
    return jsonb_build_object('ok', true, 'now', now());

  elsif p_op = 'workspace_create' then
    -- kind / combination / industry supplied by researcher via dev mode.
    declare
      v_kind text := coalesce(a->>'kind', 'participant');
      v_combo int;
      v_pid   text;
      v_n     int;
    begin
      -- Respect a manually supplied pid if provided; otherwise auto-generate.
      if a->>'pid' is not null and a->>'pid' ~ '^(P|T|PILOT)[0-9]+$' then
        v_pid := a->>'pid';
        -- Reject if already in use or tombstoned.
        if exists (select 1 from is4.workspaces where pid = v_pid)
           or exists (select 1 from is4.tombstones where pid = v_pid) then
          raise exception 'pid_conflict' using errcode = '23505';
        end if;
      else
        v_pid := is4.next_pid(v_kind);
      end if;
      -- Combination: participant auto-calculates from pid number, others default to 1.
      if a->'combination' is not null then
        v_combo := (a->>'combination')::int;
      elsif v_kind = 'participant' then
        v_n := substring(v_pid from '[0-9]+$')::int;
        v_combo := ((v_n - 1) % 9) + 1;
      else
        v_combo := 1;
      end if;
      insert into is4.workspaces (id, pid, origin, kind, combination, industry, me, personas, app_version)
      values (a->>'id',
              v_pid,
              case v_kind when 'test' then 'dev' when 'pilot' then 'pilot' else 'study' end,
              v_kind,
              v_combo,
              a->>'industry',
              coalesce(a->'me', '{}'::jsonb),
              coalesce(a->'personas', '[]'::jsonb),
              a->>'app_version')
      returning * into w;
      update is4.workspaces set me = jsonb_set(me, '{pid}', to_jsonb(w.pid)) where id = w.id returning * into w;
      return is4.workspace_json(w);
    end;

  elsif p_op = 'workspace_get' then
    select * into w from is4.workspaces where id = ws;
    if w.id is null then return null; end if;
    return jsonb_build_object('workspace', is4.workspace_json(w),
      'messages', coalesce((select jsonb_agg(m.doc order by m.client_ts)
                            from is4.messages m
                            where m.workspace_id = ws and m.attempt_no = w.attempt_no), '[]'::jsonb));

  elsif p_op = 'workspace_by_pid' then
    select * into w from is4.workspaces where pid = a->>'pid';
    return case when w.id is null then null else is4.workspace_json(w) end;

  elsif p_op = 'workspace_list' then
    return coalesce((select jsonb_agg(is4.workspace_json(x) order by x.created_at desc)
                     from (select * from is4.workspaces order by created_at desc limit coalesce((a->>'limit')::int, 200)) x), '[]'::jsonb);

  elsif p_op = 'workspace_patch' then
    update is4.workspaces set
      personas  = coalesce(a->'personas', personas),
      me        = case when a ? 'me' then (a->'me') - 'name' || jsonb_build_object('pid', pid) else me end,
      pinned    = coalesce(a->'pinned', pinned),
      updated_at = now()
    where id = ws returning * into w;
    return is4.workspace_json(w);

  elsif p_op = 'workspace_delete' then
    -- Withdrawal: hard-delete everything, leave tombstone.
    select pid into pid_val from is4.workspaces where id = ws;
    delete from is4.workspaces where id = ws;
    get diagnostics n = row_count;
    if n > 0 and pid_val is not null then
      insert into is4.tombstones (pid) values (pid_val) on conflict (pid) do nothing;
    end if;
    return jsonb_build_object('deleted', n, 'tombstone', pid_val);

  elsif p_op = 'workspace_next_pid' then
    -- Preview the next auto-generated PID for a given kind (no side effects).
    return jsonb_build_object('pid', is4.next_pid(coalesce(a->>'kind', 'participant')));

  elsif p_op = 'phase_set' then
    update is4.workspaces set phase = a->>'phase', updated_at = now()
    where id = ws returning * into w;
    return is4.workspace_json(w);

  elsif p_op = 'combination_override' then
    update is4.workspaces set
      combination = (a->>'combination')::int,
      combination_overridden = true,
      updated_at = now()
    where id = ws returning * into w;
    return is4.workspace_json(w);

  elsif p_op = 'restart' then
    -- mode: 'chats' (keep roles, reset phase) or 'roles' (back to role picker).
    -- Archives current attempt by incrementing attempt_no; old messages/events stay.
    declare v_new_attempt int; begin
      select attempt_no + 1 into v_new_attempt from is4.workspaces where id = ws;
      update is4.workspaces set
        attempt_no = v_new_attempt,
        phase      = case when a->>'mode' = 'roles' then 'practice' else phase end,
        personas   = case when a->>'mode' = 'roles'
                          then (select jsonb_agg(p - 'rel' || '{"rel":""}'::jsonb)
                                from jsonb_array_elements(personas) p)
                          else personas end,
        updated_at = now()
      where id = ws returning * into w;
      return is4.workspace_json(w);
    end;

  elsif p_op = 'content_delete' then
    -- Redact content from one message and its AI calls; keep the event skeleton.
    -- Writes a content.deleted event (via events_insert, called separately by the server).
    declare v_msg_id text := a->>'message_id'; begin
      -- Null out the doc content fields but keep id, conv, kind, timestamps.
      update is4.messages set
        doc = jsonb_build_object(
          'id', doc->>'id', 'conv', doc->>'conv', 'kind', doc->>'kind',
          'ts', doc->>'ts', 'from', doc->>'from', 'deleted', true),
        updated_at = now()
      where id = v_msg_id and workspace_id = ws;
      -- Redact AI call inputs/outputs that reference this draft.
      update is4.ai_calls set
        prompt = null, input = null, raw_output = null, output = null
      where workspace_id = ws and draft_id = (
        select doc->>'draft_id' from is4.messages where id = v_msg_id);
      -- Redact event data payloads that contain the message id.
      update is4.events set data = '{}'::jsonb
      where workspace_id = ws and (data->>'message_id' = v_msg_id or draft_id = (
        select doc->>'draft_id' from is4.messages where id = v_msg_id))
      and type not in ('content.deleted');
      get diagnostics n = row_count;
      return jsonb_build_object('ok', true, 'events_redacted', n);
    end;

  elsif p_op = 'session_start' then
    insert into is4.sessions (id, workspace_id, mode, user_agent, viewport, tz)
    values (a->'session'->>'id', ws, a->'session'->>'mode',
            a->'session'->>'user_agent', a->'session'->>'viewport', a->'session'->>'tz')
    on conflict (id) do nothing;
    return jsonb_build_object('ok', true);

  elsif p_op = 'events_insert' then
    insert into is4.events (id, workspace_id, session_id, seq, type, client_ts, perf_ms,
                            chat_id, chat_rel, draft_id, mode, condition,
                            phase, expected_contact, expected_link, contact_mismatch,
                            attempt_no, data)
    select e->>'id', ws, e->>'session_id', (e->>'seq')::int, e->>'type',
           is4.ts(e->>'client_ts'), (e->>'perf_ms')::int,
           e->>'chat_id', e->>'chat_rel', e->>'draft_id', e->>'mode', e->>'condition',
           e->>'phase', e->>'expected_contact', e->>'expected_link',
           (e->>'contact_mismatch')::bool,
           coalesce((e->>'attempt_no')::int, 1),
           coalesce(e->'data', '{}'::jsonb)
    from jsonb_array_elements(coalesce(a->'events', '[]'::jsonb)) e
    where e->>'id' is not null and e->>'type' is not null
    on conflict (id) do nothing;
    get diagnostics n = row_count;
    return jsonb_build_object('inserted', n);

  elsif p_op = 'message_put' then
    insert into is4.messages (id, workspace_id, chat_id, kind, client_ts, attempt_no, doc)
    values (a->'message'->>'id', ws, a->'message'->>'conv', a->'message'->>'kind',
            is4.ts(a->'message'->>'ts'),
            coalesce((a->>'attempt_no')::int, 1),
            a->'message')
    on conflict (id) do update set doc = excluded.doc, updated_at = now()
    where is4.messages.workspace_id = excluded.workspace_id;
    return jsonb_build_object('ok', true);

  elsif p_op = 'message_patch' then
    update is4.messages set
      doc = is4.deep_merge(doc, coalesce(a->'patch', '{}'::jsonb)),
      updated_at = now()
    where id = a->>'id' and workspace_id = ws;
    return jsonb_build_object('ok', true);

  elsif p_op = 'ai_call_insert' then
    insert into is4.ai_calls (workspace_id, task, tier, model, prompt_file, prompt_version, prompt, input,
      raw_output, output, stop_reason, input_tokens, output_tokens, latency_ms, error, request_id,
      client_request_id, session_id, chat_id, chat_rel, draft_id, mode)
    values (case when exists (select 1 from is4.workspaces where id = ws) then ws else null end,
      a->>'task', a->>'tier', a->>'model', a->>'prompt_file', a->>'prompt_version', a->>'prompt', a->'input',
      a->>'raw_output', a->'output', a->>'stop_reason',
      (a->>'input_tokens')::int, (a->>'output_tokens')::int, (a->>'latency_ms')::int,
      a->>'error', a->>'request_id', a->>'client_request_id',
      a->>'session_id', a->>'chat_id', a->>'chat_rel', a->>'draft_id', a->>'mode')
    returning jsonb_build_object('id', id) into r;
    return r;

  elsif p_op = 'ai_count_hour' then
    return to_jsonb((select count(*) from is4.ai_calls
                     where workspace_id = ws and created_at > now() - interval '1 hour'));

  elsif p_op = 'settings_get' then
    return (select value from is4.settings where key = a->>'key');

  elsif p_op = 'settings_put' then
    insert into is4.settings (key, value) values (a->>'key', a->'value')
    on conflict (key) do update set value = excluded.value, updated_at = now();
    return jsonb_build_object('ok', true);

  elsif p_op = 'content_get' then
    return (select jsonb_build_object('content', content, 'fetched_at', fetched_at)
            from is4.content_cache
            where url = a->>'url' and fetched_at > now() - interval '7 days');

  elsif p_op = 'content_put' then
    insert into is4.content_cache (url, adapter, content) values (a->>'url', a->>'adapter', a->'content')
    on conflict (url) do update set adapter = excluded.adapter, content = excluded.content, fetched_at = now();
    return jsonb_build_object('ok', true);

  elsif p_op = 'export' then
    -- kind filter: null = all, 'participant' = research sessions only (default for auto export).
    declare v_kind_filter text := a->>'kind_filter'; begin
      select * into w from is4.workspaces where id = ws;
      if w.id is null and ws is not null then return null; end if;
      if ws is not null then
        -- Single-workspace export.
        return jsonb_build_object(
          'exported_at', now(),
          'workspace', is4.workspace_json(w),
          'sessions',  coalesce((select jsonb_agg(to_jsonb(s) order by s.started_at)
                                 from is4.sessions s where s.workspace_id = ws), '[]'::jsonb),
          'messages',  coalesce((select jsonb_agg(m.doc order by m.client_ts)
                                 from is4.messages m where m.workspace_id = ws), '[]'::jsonb),
          'events',    coalesce((select jsonb_agg(to_jsonb(e) order by e.client_ts, e.seq)
                                 from is4.events e where e.workspace_id = ws), '[]'::jsonb),
          'ai_calls',  coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at)
                                 from is4.ai_calls c where c.workspace_id = ws), '[]'::jsonb));
      else
        -- Bulk export (all sessions, filtered by kind).
        return jsonb_build_object(
          'exported_at', now(),
          'workspaces', coalesce((select jsonb_agg(is4.workspace_json(x) order by x.created_at)
                                  from is4.workspaces x
                                  where v_kind_filter is null or x.kind = v_kind_filter), '[]'::jsonb));
      end if;
    end;

  else
    raise exception 'unknown op %', p_op;
  end if;
end $$;

revoke all on function public.is4_api(text, text, jsonb) from public;
grant execute on function public.is4_api(text, text, jsonb) to anon, authenticated;
