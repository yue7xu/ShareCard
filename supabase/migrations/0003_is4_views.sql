-- Analysis views (brief v4 §9). Filter on origin = 'study' for paper data; 'dev' is moderator testing.

-- One row per share preview (draft): what the sender did in the sheet and how it ended. RQ2 (controllability) + RQ3.
create or replace view is4.v_shares with (security_invoker = true) as
with d as (
  select e.workspace_id, e.draft_id,
         min(e.client_ts) filter (where e.type = 'share.sheet_opened')                         as opened_at,
         max(e.client_ts) filter (where e.type in ('share.sent_card','share.sent_plain','share.closed')) as ended_at,
         (array_agg(e.chat_id order by e.client_ts) filter (where e.type = 'share.sheet_opened'))[1]  as chat_id,
         (array_agg(e.chat_rel order by e.client_ts) filter (where e.type = 'share.sheet_opened'))[1] as chat_rel,
         (array_agg(e.data->>'url' order by e.client_ts) filter (where e.type = 'share.sheet_opened'))[1] as url,
         (array_agg(e.data->>'content_kind' order by e.client_ts) filter (where e.type = 'share.sheet_opened'))[1] as content_kind,
         (array_agg(e.data->>'message_text' order by e.client_ts) filter (where e.type = 'share.sheet_opened'))[1] as first_message,
         (array_agg(e.data->>'primary' order by e.client_ts) filter (where e.type = 'share.intent_shown'))[1] as first_intent,
         (array_agg(e.data->>'content_nature' order by e.client_ts desc) filter (where e.type = 'share.card_ready'))[1] as content_nature,
         (array_agg(e.type order by e.client_ts desc) filter (where e.type in ('share.sent_card','share.sent_plain','share.closed')))[1] as outcome,
         (array_agg(e.data order by e.client_ts desc) filter (where e.type in ('share.sent_card','share.sent_plain','share.closed')))[1] as outcome_data,
         count(*) filter (where e.type = 'share.field_edited')       as n_edit,
         count(*) filter (where e.type = 'share.field_reverted')     as n_revert,
         count(*) filter (where e.type = 'share.field_removed')      as n_remove,
         count(*) filter (where e.type = 'share.field_restored')     as n_restore,
         count(*) filter (where e.type = 'share.field_added' and e.data->>'method' = 'manual') as n_add_manual,
         count(*) filter (where e.type = 'share.field_added' and e.data->>'method' = 'ai')     as n_add_ask,
         count(*) filter (where e.type = 'share.option_added')       as n_option_add,
         count(*) filter (where e.type = 'share.option_removed')     as n_option_remove,
         count(*) filter (where e.type = 'share.option_restored')    as n_option_restore,
         count(*) filter (where e.type = 'share.intent_changed')     as n_intent_change,
         count(*) filter (where e.type = 'share.note_edited')        as n_note_edit,
         count(*) filter (where e.type = 'share.ai_level_changed')   as n_level_change,
         count(*) filter (where e.type = 'share.gap_answered')       as n_gap_answer,
         count(*) filter (where e.type = 'share.read_fallback_pasted') as n_paste,
         count(*) filter (where e.type = 'share.read_failed')        as n_read_failed,
         count(*) filter (where e.type = 'ui.click')                 as n_clicks,
         sum((e.data->>'wait_ms')::int) filter (where e.type = 'ai.response') as ai_wait_ms
  from is4.events e
  where e.draft_id is not null
  group by e.workspace_id, e.draft_id
)
select w.pid, w.origin, d.*,
       extract(epoch from (d.ended_at - d.opened_at)) as s_in_sheet,
       d.n_edit + d.n_revert + d.n_remove + d.n_restore + d.n_add_manual + d.n_add_ask + d.n_option_add + d.n_option_remove
         + d.n_option_restore + d.n_intent_change + d.n_note_edit + d.n_level_change as n_control_ops,
       coalesce(d.outcome_data->>'level', null) as final_level
from d join is4.workspaces w on w.id = d.workspace_id
where d.opened_at is not null;

-- One row per participant × persona: how many shares and how they ended. RQ1 (generality) + RQ3 (Link only).
create or replace view is4.v_persona_summary with (security_invoker = true) as
select pid, origin, chat_rel,
       count(*)                                                as shares_opened,
       count(*) filter (where outcome = 'share.sent_card')     as sent_card,
       count(*) filter (where outcome = 'share.sent_plain')    as sent_link_only,
       count(*) filter (where outcome = 'share.closed')        as cancelled,
       round(avg(n_control_ops), 2)                            as avg_control_ops,
       round(avg(s_in_sheet)::numeric, 1)                      as avg_s_in_sheet
from is4.v_shares
group by pid, origin, chat_rel;

-- AI cost and latency per participant.
create or replace view is4.v_ai_usage with (security_invoker = true) as
select w.pid, w.origin, c.task, c.model, count(*) as calls, count(*) filter (where c.error is not null) as errors,
       percentile_cont(0.5) within group (order by c.latency_ms) as p50_ms,
       sum(c.input_tokens) as input_tokens, sum(c.output_tokens) as output_tokens
from is4.ai_calls c join is4.workspaces w on w.id = c.workspace_id
group by w.pid, w.origin, c.task, c.model;

-- Gaps in seq = lost events.
create or replace view is4.v_data_quality with (security_invoker = true) as
select w.pid, e.session_id, count(*) as events, max(e.seq) as max_seq, max(e.seq) - count(*) as missing_seq,
       max(e.server_ts - e.client_ts) as max_upload_delay
from is4.events e join is4.workspaces w on w.id = e.workspace_id
group by w.pid, e.session_id;
