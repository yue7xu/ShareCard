// POST /api/workspace
//   {op:"create", kind, pid?, combination?, industry?, defaults:{personas,me}} → {workspace, token}
//       kind: 'participant' | 'test' | 'pilot'. Requires moderator token.
//       pid: optional override; server validates uniqueness. combination: optional override.
//   {op:"open", id} + Authorization: Session <token> → {workspace, messages, token}
//   {op:"next_pid", kind} → {pid}  preview without creating (no auth required for display on waiting screen)
import { api } from '@/lib/db';
import { env } from '@/lib/env';
import { readSession, isDev, sessionToken } from '@/lib/auth';
import { json, body, fail, forbidden, newId } from '@/lib/http';
import { comboForParticipant } from '@/config/study-links';

export const dynamic = 'force-dynamic';

const str = (v: unknown, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
const MODES = ['family', 'work', 'social'];
function cleanPersonas(list: unknown): any[] {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 8).map((p: any) => ({
    id: str(p?.id, 20), mode: str(p?.mode, 10), rel: str(p?.rel),
    city: str(p?.city), neighborhood: str(p?.neighborhood), job: str(p?.job),
  })).filter((p) => p.id && MODES.includes(p.mode));
}

const VALID_KINDS = ['participant', 'test', 'pilot'] as const;
type Kind = typeof VALID_KINDS[number];
function isKind(v: unknown): v is Kind { return VALID_KINDS.includes(v as Kind); }

export async function POST(req: Request) {
  const b = await body(req);

  // next_pid preview — no auth needed, used for waiting screen display
  if (b.op === 'next_pid') {
    const kind = isKind(b.kind) ? b.kind : 'participant';
    try {
      const r = await api('workspace_next_pid', { kind });
      return json(r);
    } catch (e) { return fail(e); }
  }

  if (b.op === 'create') {
    if (!isDev(req)) return forbidden();
    const kind: Kind = isKind(b.kind) ? b.kind : 'participant';
    const tpl = await api('settings_get', { key: 'personas' }).catch(() => null);
    const personas = cleanPersonas(tpl?.personas).length ? cleanPersonas(tpl.personas) : cleanPersonas(b.defaults?.personas);
    if (!personas.length) return json({ error: 'no_personas' }, 400);

    // combination: supplied → use it; participant without override → auto from pid number
    let combination: number | undefined = undefined;
    if (b.combination != null) {
      const c = Number(b.combination);
      if (c >= 1 && c <= 9) combination = c;
    }

    const args: Record<string, any> = {
      id: newId('w'),
      kind,
      personas,
      me: {},
      app_version: env.appVersion,
    };
    if (b.pid && typeof b.pid === 'string') args.pid = b.pid.toUpperCase().trim();
    if (combination != null) args.combination = combination;
    if (b.industry && typeof b.industry === 'string') args.industry = b.industry.slice(0, 100);

    try {
      const w = await api('workspace_create', args);
      return json({ workspace: w, token: sessionToken(w.id) });
    } catch (e: any) {
      if (String(e?.message).includes('pid_conflict') || e?.code === '23505') {
        return json({ error: 'pid_conflict' }, 409);
      }
      return fail(e);
    }
  }

  if (b.op === 'open') {
    const id = readSession(req);
    if (!id || id !== b.id) return forbidden();
    try {
      const r = await api('workspace_get', { workspace_id: id });
      if (!r) return json({ error: 'not_found' }, 404);
      return json({ ...r, token: sessionToken(id) });
    } catch (e) { return fail(e); }
  }

  return json({ error: 'unknown_op' }, 400);
}
