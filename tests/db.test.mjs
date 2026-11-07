// Runs the migrations in an in-memory Postgres (PGlite) and walks through one session's data path.
//   node tests/db.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`create role anon; create role authenticated;`);
for (const f of fs.readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(path.join('supabase/migrations', f), 'utf8'));

const KEY = 'k'.repeat(40);
const boot = async (k) => (await db.query('select public.is4_bootstrap($1) r', [k])).rows[0].r;
assert.equal((await boot(KEY)).status, 'stored');
assert.equal((await boot(KEY)).status, 'matches');
assert.equal((await boot('x'.repeat(40))).status, 'different_key_already_set');
const api = async (op, args = {}, key = KEY) => (await db.query('select public.is4_api($1,$2,$3::jsonb) r', [key, op, JSON.stringify(args)])).rows[0].r;
await assert.rejects(api('ping', {}, 'y'.repeat(40)), /forbidden/);

const personas = [{ id: 'family', mode: 'family', rel: 'Mom' }];
const w1 = await api('workspace_create', { id: 'wtest0001', origin: 'study', me: {}, personas });
const w2 = await api('workspace_create', { id: 'wtest0002', origin: 'study', me: {}, personas });
const d1 = await api('workspace_create', { id: 'wtest0003', origin: 'dev', me: {}, personas });
assert.equal(w1.pid, 'P01'); assert.equal(w2.pid, 'P02'); assert.equal(d1.pid, 'DEV01');
assert.equal(w1.me.pid, 'P01');

await api('workspace_patch', { workspace_id: w1.id, me: { name: 'Should not be stored', city: 'Pittsburgh', neighborhood: 'Shadyside' } });
const g = await api('workspace_get', { workspace_id: w1.id });
assert.equal(g.workspace.me.name, undefined, 'name must never be stored');
assert.equal(g.workspace.me.neighborhood, 'Shadyside');

await api('session_start', { workspace_id: w1.id, session: { id: 's1', mode: 'user' } });
const ev = (i, type, data = {}, draft = 'd1') => ({ id: 'e' + i, type, seq: i, client_ts: Date.now() + i * 1000, perf_ms: i * 1000, session_id: 's1', chat_id: 'p1', chat_rel: 'Close friend', draft_id: draft, mode: 'user', condition: 'ai', data });
const events = [
  ev(1, 'share.sheet_opened', { url: 'https://x.example.com', content_kind: 'place', message_text: "Let's go" }),
  ev(2, 'share.intent_shown', { primary: 'PROPOSE·activity' }),
  ev(3, 'share.card_ready', { content_nature: 'decision' }),
  ev(4, 'share.field_edited', { key: 'summary' }),
  ev(5, 'share.field_removed', { key: 'f:|price:1' }),
  ev(6, 'share.field_added', { method: 'ai', request: 'parking?' }),
  ev(7, 'ui.click', {}),
  ev(8, 'share.sent_card', { level: 'full' }),
];
assert.equal((await api('events_insert', { workspace_id: w1.id, events })).inserted, 8);
assert.equal((await api('events_insert', { workspace_id: w1.id, events })).inserted, 0, 're-sent batch is ignored');

await api('message_put', { workspace_id: w1.id, message: { id: 'm1', conv: 'p1', kind: 'card', ts: Date.now(), card: { action: { type: 'time_options', state: null } } } });
await api('message_patch', { workspace_id: w1.id, id: 'm1', patch: { card: { action: { state: 'Sat 12:00' } } } });
const g2 = await api('workspace_get', { workspace_id: w1.id });
assert.equal(g2.messages[0].card.action.state, 'Sat 12:00');
assert.equal(g2.messages[0].card.action.type, 'time_options', 'deep merge keeps siblings');

await api('ai_call_insert', { workspace_id: w1.id, task: 'intent', model: 'mock', prompt: 'p', output: { a: 1 }, latency_ms: 5 });
assert.equal(await api('ai_count_hour', { workspace_id: w1.id }), 1);

const share = (await db.query(`select * from is4.v_shares where pid='P01'`)).rows[0];
assert.equal(share.outcome, 'share.sent_card');
assert.equal(Number(share.n_control_ops), 3);
assert.equal(share.first_intent, 'PROPOSE·activity');
assert.equal(share.chat_rel, 'Close friend');
const ps = (await db.query(`select * from is4.v_persona_summary where pid='P01'`)).rows[0];
assert.equal(Number(ps.sent_card), 1);

const ex = await api('export', { workspace_id: w1.id });
assert.equal(ex.events.length, 8); assert.equal(ex.ai_calls.length, 1); assert.equal(ex.messages.length, 1);
assert.equal((await api('workspace_by_pid', { pid: 'P02' })).id, w2.id);

await api('settings_put', { key: 'personas', value: { personas } });
assert.equal((await api('settings_get', { key: 'personas' })).personas[0].mode, 'family');

assert.equal((await api('workspace_delete', { workspace_id: w1.id })).deleted, 1);
for (const t of ['events', 'messages', 'ai_calls', 'sessions']) {
  assert.equal(Number((await db.query(`select count(*) n from is4.${t} where workspace_id='${w1.id}'`)).rows[0].n), 0, t + ' removed on withdrawal');
}
console.log('db test: all checks passed');
