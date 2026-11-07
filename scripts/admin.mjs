#!/usr/bin/env node
// Researcher commands (read .env.local):
//   npm run admin -- list                 all sessions with counts
//   npm run admin -- export P07           one session → exports/P07-<date>.json
//   npm run admin -- export all           every session → exports/all-<date>.json (for the CMU Box backup)
//   npm run admin -- withdraw P07         delete P07 and everything recorded for it (asks you to type the ID again)
import fs from 'node:fs';
import readline from 'node:readline/promises';

const env = Object.fromEntries((fs.existsSync('.env.local') ? fs.readFileSync('.env.local', 'utf8') : '').split('\n')
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.SERVER_RPC_KEY) {
  console.error('This command needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SERVER_RPC_KEY in .env.local (run npm run setup).');
  console.error('With the local database, use Developer mode → Download data instead.');
  process.exit(1);
}
async function api(op, args = {}) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is4_api`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: env.SERVER_RPC_KEY, p_op: op, p_args: args }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(t);
  return t ? JSON.parse(t) : null;
}
const today = new Date().toISOString().slice(0, 10);
const [cmd, arg] = process.argv.slice(2);

if (cmd === 'list') {
  const list = await api('workspace_list', { limit: 500 });
  console.table(list.map((w) => ({ pid: w.pid, origin: w.origin, created: new Date(w.createdAt).toLocaleString(), ...w.counts })));
} else if (cmd === 'export' && arg) {
  fs.mkdirSync('exports', { recursive: true });
  const list = arg === 'all' ? await api('workspace_list', { limit: 500 }) : [await api('workspace_by_pid', { pid: arg })];
  if (!list[0]) { console.error('No session', arg); process.exit(1); }
  const out = [];
  for (const w of list) out.push(await api('export', { workspace_id: w.id }));
  const file = `exports/${arg === 'all' ? 'all' : arg}-${today}.json`;
  fs.writeFileSync(file, JSON.stringify(arg === 'all' ? out : out[0], null, 2), { mode: 0o600 });
  console.log('Wrote', file, `(${out.length} session${out.length === 1 ? '' : 's'}). It contains participant data: keep it in CMU Box, not in the repo.`);
} else if (cmd === 'withdraw' && arg) {
  const w = await api('workspace_by_pid', { pid: arg });
  if (!w) { console.error('No session', arg); process.exit(1); }
  console.log(`${w.pid}: ${w.counts.messages} messages, ${w.counts.events} events, ${w.counts.ai_calls} AI calls. This cannot be undone.`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const again = (await rl.question(`Type ${w.pid} to delete it: `)).trim();
  rl.close();
  if (again !== w.pid) { console.log('Nothing deleted.'); process.exit(0); }
  console.log(await api('workspace_delete', { workspace_id: w.id }));
} else {
  console.log('Usage: npm run admin -- list | export <P07|all> | withdraw <P07>');
}
