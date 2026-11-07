import { env, aiIsLive } from '@/lib/env';
import { api } from '@/lib/db';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  let db = 'ok';
  try { await api('ping'); } catch (e: any) { db = String(e?.message || 'error').slice(0, 120); }
  return json({
    ok: db === 'ok', db, db_mode: env.dbMode,
    ai: aiIsLive() ? 'live' : 'mock',
    models: { intent: env.modelIntent, card: env.modelCard, quick: env.modelQuick },
    moderator_pin_set: Boolean(env.moderatorPin),
    version: env.appVersion,
  }, db === 'ok' ? 200 : 503);
}
