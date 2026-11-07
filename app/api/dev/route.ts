// POST /api/dev {op, args} + X-Dev-Token. Moderator-only operations.
//   workspace_list               every session (newest first) with counts
//   workspace_open {id}          a session's data + a session token (so the moderator can continue it)
//   template_put {personas, me}  persona template for new sessions
//   export {id}                  everything saved for one session (JSON)
//   withdraw {id, confirm:"<pid>"}  delete one session and all its data (participant withdrawal)
import { api } from '@/lib/db';
import { isDev, sessionToken } from '@/lib/auth';
import { json, body, fail, forbidden } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!isDev(req)) return forbidden();
  const { op, args = {} } = await body(req);
  try {
    switch (op) {
      case 'workspace_list': return json(await api('workspace_list', { limit: 300 }));
      case 'workspace_open': {
        const r = await api('workspace_get', { workspace_id: args.id });
        return r ? json({ ...r, token: sessionToken(args.id) }) : json({ error: 'not_found' }, 404);
      }
      case 'template_put': {
        // The template keeps the contacts' fixed details only: no role (chosen per session) and nothing about the participant.
        const personas = Array.isArray(args.personas) ? args.personas.map((p: any) => ({ ...p, rel: '' })) : [];
        return json(await api('settings_put', { key: 'personas', value: { personas, me: {}, updated_at: Date.now() } }));
      }
      case 'export': return json(await api('export', { workspace_id: args.id }));
      case 'withdraw': {
        const r = await api('workspace_get', { workspace_id: args.id });
        if (!r) return json({ error: 'not_found' }, 404);
        if (args.confirm !== r.workspace.pid) return json({ error: 'confirm_pid' }, 400);
        return json(await api('workspace_delete', { workspace_id: args.id }));
      }
      default: return json({ error: 'unknown_op' }, 400);
    }
  } catch (e) { return fail(e); }
}
