-- The single entry point the server uses: public.is4_api(p_key, p_op, p_args) -> jsonb.

create or replace function is4.assert_server(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or length(p_key) < 32
     or p_key is distinct from (select value from is4.config where key = 'server_key') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

-- Recursive merge used for message patches like {"card":{"action":{"state":"Sat 12:00"}}}.
create or replace function is4.deep_merge(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' then
      (select coalesce(jsonb_object_agg(k,
          case when a ? k and b ? k then is4.deep_merge(a->k, b->k)
               when b ? k then b->k else a->k end), '{}'::jsonb)
       from (select jsonb_object_keys(a) k union select jsonb_object_keys(b)) keys)
    else b end;
$$;

create or replace function is4.ts(ms text) returns timestamptz
language sql immutable set search_path = '' as $$
  select case when ms ~ '^[0-9]+(\.[0-9]+)?$' then to_timestamp(ms::double precision / 1000.0) else null end;
$$;

-- Next participant ID: P01, P02… for study/pilot; DEV01… for developer mode. Gaps are fine.
create or replace function is4.next_pid(p_origin text) returns text
language plpgsql set search_path = '' as $$
declare
  prefix text := case when p_origin = 'dev' then 'DEV' else 'P' end;
  n int;
begin
  lock table is4.workspaces in share row exclusive mode;
  select coalesce(max(substring(pid from length(prefix) + 1)::int), 0) + 1 into n
  from is4.workspaces where pid ~ ('^' || prefix || '[0-9]+$');
  return prefix || lpad(n::text, 2, '0');
end $$;

create or replace function is4.workspace_json(w is4.workspaces) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'pid', w.pid, 'origin', w.origin, 'me', w.me, 'personas', w.personas,
    'pinned', w.pinned, 'createdAt', (extract(epoch from w.created_at) * 1000)::bigint, 'withdrawn', w.withdrawn_at is not null,
    'counts', jsonb_build_object(
      'messages', (select count(*) from is4.messages m where m.workspace_id = w.id),
      'events', (select count(*) from is4.events e where e.workspace_id = w.id),
      'ai_calls', (select count(*) from is4.ai_calls c where c.workspace_id = w.id)));
$$;

create or replace function public.is4_api(p_key text, p_op text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a jsonb := coalesce(p_args, '{}'::jsonb);
  w is4.workspaces;
  ws text := a->>'workspace_id';
  r jsonb;
  n int;
begin
  perform is4.assert_server(p_key);

  if p_op = 'ping' then
    return jsonb_build_object('ok', true, 'now', now());

  elsif p_op = 'workspace_create' then
    insert into is4.workspaces (id, pid, origin, me, personas, app_version)
    values (a->>'id', is4.next_pid(coalesce(a->>'origin', 'study')), coalesce(a->>'origin', 'study'),
            coalesce(a->'me', '{}'::jsonb), coalesce(a->'personas', '[]'::jsonb), a->>'app_version')
    returning * into w;
    update is4.workspaces set me = jsonb_set(me, '{pid}', to_jsonb(w.pid)) where id = w.id returning * into w;
    return is4.workspace_json(w);

  elsif p_op = 'workspace_get' then
    select * into w from is4.workspaces where id = ws;
    if w.id is null then return null; end if;
    return jsonb_build_object('workspace', is4.workspace_json(w),
      'messages', coalesce((select jsonb_agg(m.doc order by m.client_ts) from is4.messages m where m.workspace_id = ws), '[]'::jsonb));

  elsif p_op = 'workspace_by_pid' then
    select * into w from is4.workspaces where pid = a->>'pid';
    return case when w.id is null then null else is4.workspace_json(w) end;

  elsif p_op = 'workspace_list' then
    return coalesce((select jsonb_agg(is4.workspace_json(x) order by x.created_at desc)
                     from (select * from is4.workspaces order by created_at desc limit coalesce((a->>'limit')::int, 200)) x), '[]'::jsonb);

  elsif p_op = 'workspace_patch' then
    update is4.workspaces set
      personas = coalesce(a->'personas', personas),
      me = case when a ? 'me' then (a->'me') - 'name' || jsonb_build_object('pid', pid) else me end,
      pinned = coalesce(a->'pinned', pinned),
      updated_at = now()
    where id = ws returning * into w;
    return is4.workspace_json(w);

  elsif p_op = 'workspace_delete' then          -- withdrawal: removes the session and everything under it
    delete from is4.workspaces where id = ws;
    get diagnostics n = row_count;
    return jsonb_build_object('deleted', n);

  elsif p_op = 'session_start' then
    insert into is4.sessions (id, workspace_id, mode, user_agent, viewport, tz)
    values (a->'session'->>'id', ws, a->'session'->>'mode', a->'session'->>'user_agent', a->'session'->>'viewport', a->'session'->>'tz')
    on conflict (id) do nothing;
    return jsonb_build_object('ok', true);

  elsif p_op = 'events_insert' then
    insert into is4.events (id, workspace_id, session_id, seq, type, client_ts, perf_ms, chat_id, chat_rel, draft_id, mode, condition, data)
    select e->>'id', ws, e->>'session_id', (e->>'seq')::int, e->>'type', is4.ts(e->>'client_ts'), (e->>'perf_ms')::int,
           e->>'chat_id', e->>'chat_rel', e->>'draft_id', e->>'mode', e->>'condition', coalesce(e->'data', '{}'::jsonb)
    from jsonb_array_elements(coalesce(a->'events', '[]'::jsonb)) e
    where e->>'id' is not null and e->>'type' is not null
    on conflict (id) do nothing;
    get diagnostics n = row_count;
    return jsonb_build_object('inserted', n);

  elsif p_op = 'message_put' then
    insert into is4.messages (id, workspace_id, chat_id, kind, client_ts, doc)
    values (a->'message'->>'id', ws, a->'message'->>'conv', a->'message'->>'kind', is4.ts(a->'message'->>'ts'), a->'message')
    on conflict (id) do update set doc = excluded.doc, updated_at = now()
    where is4.messages.workspace_id = excluded.workspace_id;
    return jsonb_build_object('ok', true);

  elsif p_op = 'message_patch' then
    update is4.messages set doc = is4.deep_merge(doc, coalesce(a->'patch', '{}'::jsonb)), updated_at = now()
    where id = a->>'id' and workspace_id = ws;
    return jsonb_build_object('ok', true);

  elsif p_op = 'ai_call_insert' then
    insert into is4.ai_calls (workspace_id, task, tier, model, prompt_file, prompt_version, prompt, input, raw_output, output,
      stop_reason, input_tokens, output_tokens, latency_ms, error, request_id, client_request_id, session_id, chat_id, chat_rel, draft_id, mode)
    values (case when exists (select 1 from is4.workspaces where id = ws) then ws else null end,
      a->>'task', a->>'tier', a->>'model', a->>'prompt_file', a->>'prompt_version', a->>'prompt', a->'input', a->>'raw_output', a->'output',
      a->>'stop_reason', (a->>'input_tokens')::int, (a->>'output_tokens')::int, (a->>'latency_ms')::int, a->>'error', a->>'request_id',
      a->>'client_request_id', a->>'session_id', a->>'chat_id', a->>'chat_rel', a->>'draft_id', a->>'mode')
    returning jsonb_build_object('id', id) into r;
    return r;

  elsif p_op = 'ai_count_hour' then
    return to_jsonb((select count(*) from is4.ai_calls where workspace_id = ws and created_at > now() - interval '1 hour'));

  elsif p_op = 'settings_get' then
    return (select value from is4.settings where key = a->>'key');

  elsif p_op = 'settings_put' then
    insert into is4.settings (key, value) values (a->>'key', a->'value')
    on conflict (key) do update set value = excluded.value, updated_at = now();
    return jsonb_build_object('ok', true);

  elsif p_op = 'content_get' then
    return (select jsonb_build_object('content', content, 'fetched_at', fetched_at) from is4.content_cache
            where url = a->>'url' and fetched_at > now() - interval '7 days');

  elsif p_op = 'content_put' then
    insert into is4.content_cache (url, adapter, content) values (a->>'url', a->>'adapter', a->'content')
    on conflict (url) do update set adapter = excluded.adapter, content = excluded.content, fetched_at = now();
    return jsonb_build_object('ok', true);

  elsif p_op = 'export' then                    -- everything saved for one session (developer mode download)
    select * into w from is4.workspaces where id = ws;
    if w.id is null then return null; end if;
    return jsonb_build_object(
      'exported_at', now(),
      'workspace', is4.workspace_json(w),
      'sessions', coalesce((select jsonb_agg(to_jsonb(s) order by s.started_at) from is4.sessions s where s.workspace_id = ws), '[]'::jsonb),
      'messages', coalesce((select jsonb_agg(m.doc order by m.client_ts) from is4.messages m where m.workspace_id = ws), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.client_ts, e.seq) from is4.events e where e.workspace_id = ws), '[]'::jsonb),
      'ai_calls', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from is4.ai_calls c where c.workspace_id = ws), '[]'::jsonb));

  else
    raise exception 'unknown op %', p_op;
  end if;
end $$;

-- One-time setup: stores SERVER_RPC_KEY the first time it is called (npm run setup). After that it only
-- confirms the key matches, so nobody else can set it.
create or replace function public.is4_bootstrap(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur text;
begin
  if p_key is null or length(p_key) < 32 then raise exception 'key too short'; end if;
  select value into cur from is4.config where key = 'server_key';
  if cur is null then
    insert into is4.config (key, value) values ('server_key', p_key);
    return jsonb_build_object('status', 'stored');
  end if;
  return jsonb_build_object('status', case when cur = p_key then 'matches' else 'different_key_already_set' end);
end $$;

revoke all on function public.is4_api(text, text, jsonb) from public;
revoke all on function public.is4_bootstrap(text) from public;
grant execute on function public.is4_api(text, text, jsonb) to anon, authenticated;
grant execute on function public.is4_bootstrap(text) to anon, authenticated;
