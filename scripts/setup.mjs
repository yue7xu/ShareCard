#!/usr/bin/env node
// One-time setup on the laptop: creates .env.local, generates SERVER_RPC_KEY, and registers it with the database.
//   npm run setup
// Safe to run again: existing values in .env.local are kept.
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import readline from 'node:readline/promises';

const FILE = '.env.local';
const read = (f) => Object.fromEntries((fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '').split('\n')
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));

const example = read('.env.example');
const cur = read(FILE);
const env = { ...example, ...cur };
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = async (k, q, secret) => {
  if (env[k]) return;
  const v = (await rl.question(q + (secret ? ' (input is shown; clear your terminal after)' : '') + ': ')).trim();
  if (v) env[k] = v;
};

console.log('IntentShare v4 setup. Press Enter to skip any question.\n');
await ask('SUPABASE_PUBLISHABLE_KEY', 'Supabase publishable key (Project Settings → API Keys, starts with sb_publishable_)');
await ask('ANTHROPIC_API_KEY', 'Anthropic API key (console.anthropic.com → API keys)', true);
await ask('MODERATOR_PIN', 'Moderator PIN for Developer mode (4+ digits)');
if (!env.SERVER_RPC_KEY) { env.SERVER_RPC_KEY = randomBytes(32).toString('hex'); console.log('Generated SERVER_RPC_KEY.'); }
rl.close();

const order = Object.keys(example).concat(Object.keys(env).filter((k) => !(k in example)));
fs.writeFileSync(FILE, [...new Set(order)].map((k) => `${k}=${env[k] ?? ''}`).join('\n') + '\n', { mode: 0o600 });
console.log(`Wrote ${FILE}.`);

if (env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is4_bootstrap`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: env.SERVER_RPC_KEY }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) console.error('Database registration failed:', r.status, j);
  else if (j.status === 'different_key_already_set') console.error('The database already has a different SERVER_RPC_KEY. Put that key in .env.local, or ask Claude to reset it.');
  else console.log('Database key:', j.status, '✓');
} else {
  console.log('No Supabase settings: the app will use a local database in ./.data.');
}
if (!env.MODERATOR_PIN) console.log('No MODERATOR_PIN: Developer mode stays locked until you add one to .env.local.');
console.log('\nNext: npm run dev, then open http://localhost:3000 and check http://localhost:3000/api/health');
