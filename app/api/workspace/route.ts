// POST /api/workspace
//   {op:"create", origin, defaults:{personas, me}} → {workspace, token}
//       The server picks the participant ID and the personas (developer-mode template if saved, else the page's defaults).
//       origin "dev" needs the moderator token; otherwise every session is "study".
//   {op:"open", id} + Authorization: Session <token> → {workspace, messages, token}
import { api } from '@/lib/db';
import { env } from '@/lib/env';
import { readSession, isDev, sessionToken } from '@/lib/auth';
import { json, body, fail, forbidden, newId } from '@/lib/http';

export const dynamic = 'force-dynamic';

const str = (v: unknown, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
// ShareCard (IRB v0.9): three contacts, one per life mode, with no names. The role (rel) is chosen by the
// participant after Start, so a new workspace's contacts arrive with rel "". Old templates (with names and
// no life mode) are ignored.
const MODES = ['family', 'work', 'social'];
function cleanPersonas(list: unknown): any[] {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 8).map((p: any) => ({
    id: str(p?.id, 20), mode: str(p?.mode, 10), rel: str(p?.rel),
    city: str(p?.city), neighborhood: str(p?.neighborhood), job: str(p?.job),
  })).filter((p) => p.id && MODES.includes(p.mode));
}

export async function POST(req: Request) {
  const b = await body(req);
  try {
    if (b.op === 'create') {
      const dev = isDev(req);
      const origin = b.origin === 'dev' && dev ? 'dev' : b.origin === 'pilot' && dev ? 'pilot' : 'study';
      const tpl = await api('settings_get', { key: 'personas' }).catch(() => null);
      const personas = cleanPersonas(tpl?.personas).length ? cleanPersonas(tpl.personas) : cleanPersonas(b.defaults?.personas);
      if (!personas.length) return json({ error: 'no_personas' }, 400);
      const me = {};   // nothing about the participant: no name, no location
      const w = await api('workspace_create', { id: newId('w'), origin, me, personas, app_version: env.appVersion });
      return json({ workspace: w, token: sessionToken(w.id) });
    }
    if (b.op === 'open') {
      const id = readSession(req);
      if (!id || id !== b.id) return forbidden();
      const r = await api('workspace_get', { workspace_id: id });
      if (!r) return json({ error: 'not_found' }, 404);
      return json({ ...r, token: sessionToken(id) });
    }
    return json({ error: 'unknown_op' }, 400);
  } catch (e) { return fail(e); }
}
