# IntentShare v4 · data dictionary

Database: Supabase `core-share`, schema `is4` (or the local PGlite copy in `./.data`). All timestamps are `timestamptz` (UTC).
Paper data = `workspaces.origin = 'study'`. `dev` = moderator testing (DEV01…), `pilot` = pilot sessions created from developer mode.

## Identity and privacy

- A session's only identity is `pid` (P01, P02…). The name typed on the start screen stays in the browser's memory and is never sent to the server or to the AI (the API also strips any `name` field from `me`).
- Sent to the AI on every call: the receiver persona (fictional name, relationship, gender, neighborhood + city, job) and the sender's neighborhood + city (a fixed default, editable in developer mode). See `prompts/README.md`.
- Withdrawal: `npm run admin -- withdraw P07` deletes the session and every row that belongs to it (cascade).

## Common event fields

Every row in `events`: `id` (from the browser; re-sent batches are ignored), `workspace_id`, `session_id` (page load), `seq` (per page load; a gap = lost events, see `v_data_quality`), `type`, `client_ts` (browser clock), `perf_ms` (monotonic ms since page load — use for durations), `server_ts`, `chat_id` (persona p1–p5), `chat_rel` (relationship at that moment), `draft_id` (one composition, from first keystroke to send/cancel), `mode` (`user` / `dev`), `condition` (`ai` / `baseline`), `data` (payload below).

## Event catalogue

| Type | When | `data` |
|---|---|---|
| `setup.created` / `setup.resumed` / `dev.session_opened` | session starts / is reopened | origin, pid |
| `app.session_start` / `app.session_end` | page ready / closed | viewport, dpr, lang, tz, tier / ms |
| `app.visibility`, `app.focus`, `app.blur`, `app.error` | tab hidden/visible, window focus, JS error | state / message, line |
| `ui.click` | **every click** | target (`data-track` id or label), x, y, viewport |
| `ui.key` | Enter in the composer, Escape | key, target |
| `persona_selected` | chat switched | chat_id, rel |
| `contact.profile_open` | avatar tapped | chat_id |
| `compose.focus`, `compose.input`, `compose.paste`, `compose.attach`, `compose.plus_open`, `compose.sample_loaded` | composer activity (input = full draft snapshot 500 ms after typing stops, with key and delete counts) | text, length, keys, deletes / url / scenario |
| `share.link_detected` | link in the draft | url, host, with_text |
| `share.trigger_shown` / `share.trigger_hidden` | "Preview card" button appears / goes | kind, url, trigger_mode |
| `share.sheet_opened` | preview opens | via (`send_button` / `preview_link` / `share_as_button`), url, trigger_kind, message_text, content_kind, snapshot |
| `ai.request` / `ai.response` / `ai.error` | browser side of each AI call | task, client_request_id (joins `ai_calls.client_request_id`), wait_ms, model, code |
| `share.server_read` | server tried to read the page | url, ok, adapter, units, ms, code |
| `share.knowledge_fallback` / `share.read_from_knowledge` | AI described the link from knowledge | recognized, units, title |
| `share.read_failed`, `share.read_retry`, `share.read_fallback_pasted` | "Couldn't read …" banner, Try again, Use this | host / chars, units |
| `share.intent_shown` | intent pill appears | primary, secondary, alternatives, confidence, indirect, evidence, intent_line |
| `share.card_ready` | card appears or is rebuilt | version, level, level_source, content_nature, fields, anchors, summary, kept_own, kept_edits |
| `share.intent_picker_open/close`, `share.intent_more`, `share.intent_changed` | intent pill → pick / More / own sentence | from, to, method (`alternative` / `list` / `sentence`), text, n |
| `share.gap_shown` / `share.gap_answered` | clarifying question | question, options / answer, source |
| `share.ai_level_changed` | Full / Light / Link only | from, to, content_nature |
| `share.edit_started`, `share.field_edited`, `share.field_reverted` | ✎ / save / ↺ | key, from, to |
| `share.field_removed`, `share.field_restored` | × / "+ item" in Removed (key `*` = Restore all) | key, label, hidden_count |
| `share.add_opened`, `share.field_added` | Add detail → Add / Ask | method (`manual` / `ai`), label / request, added, note |
| `share.option_added`, `share.option_removed`, `share.option_restored` | action options (times, replies) | label, index |
| `share.note_edited` | message edited → Update card | from, to |
| `share.sent_card` | Send | card_id, primary, edited (intent), regenerations, level, hidden, edited_keys, added, note_edited, items_total, time_to_send_ms |
| `share.sent_plain` | Link only + Send (or baseline) | reason, level, read_failed, time_to_send_ms |
| `share.closed` | Cancel / chat switched | reason, regenerations, level, hidden, edits, added |
| `msg.sent` | any message delivered | message_id, kind, length, card_id |
| `card.chip_click`, `card.chapter_click`, `card.open_original`, `card.action_click` | sender clicks inside a sent card | card_id, … |
| `dev.unlocked`, `dev.unlock_failed`, `dev.enter`, `dev.exit`, `dev.persona_edited`, `data.downloaded` | developer mode | — |
| `study.condition_changed`, `study.trigger_changed`, `study.tier_changed` | developer-mode settings | value |

## `ai_calls`

`task` (`intent`, `card`, `add_detail`, `page_knowledge`), `tier`, `model` (`mock` when no key), `prompt_file`, `prompt_version` (first 8 hex of the template's SHA-256), `prompt` (exact text sent), `input` (structured inputs; content units abbreviated because they are in `prompt`), `raw_output`, `output` (parsed JSON), `stop_reason`, `input_tokens`, `output_tokens`, `latency_ms` (server side), `error`, `request_id` (Anthropic), `client_request_id`, `session_id`, `chat_id`, `chat_rel`, `draft_id`, `mode`.

## Views

| View | Row | Columns |
|---|---|---|
| `v_shares` | card preview (draft) | pid, origin, chat_rel, url, content_kind, first_message, first_intent, content_nature, outcome, final_level, s_in_sheet, n_edit, n_revert, n_remove, n_restore, n_add_manual, n_add_ask, n_option_*, n_intent_change, n_note_edit, n_level_change, **n_control_ops** (sum), n_gap_answer, n_paste, n_read_failed, n_clicks, ai_wait_ms |
| `v_persona_summary` | participant × persona | shares_opened, sent_card, sent_link_only, cancelled, avg_control_ops, avg_s_in_sheet |
| `v_ai_usage` | participant × task × model | calls, errors, p50_ms, tokens |
| `v_data_quality` | page load | events, missing_seq, max_upload_delay |
