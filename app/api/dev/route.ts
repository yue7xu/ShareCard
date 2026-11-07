// POST /api/dev {op, args} + X-Dev-Token. Moderator-only operations.
//   workspace_list                        all sessions (newest first)
//   workspace_open {id}                   session data + token
//   template_put {personas}               persona template for new sessions
//   export {id?}                          one session or bulk (kind_filter: 'participant' | null)
//   withdraw {id, confirm:"<pid>"}        hard-delete + tombstone (participant sessions)
//   withdraw_test {id}                    hard-delete test session, single confirm
//   phase_set {workspace_id, phase}       set current phase
//   combination_override {workspace_id, combination}
//   content_delete {workspace_id, message_id, delete_type}
//   restart {workspace_id, mode}          mode: 'chats' | 'roles'
import { api } from '@/lib/db';
import { isDev, sessionToken } from '@/lib/auth';
import { json, body, fail, forbidden } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!isDev(req)) return forbidden();
  const { op, args = {} } = await body(req);
  try {
    switch (op) {
      case 'workspace_list':
        return json(await api('workspace_list', { limit: 300 }));

      case 'workspace_open': {
        const r = await api('workspace_get', { workspace_id: args.id });
        return r ? json({ ...r, token: sessionToken(args.id) }) : json({ error: 'not_found' }, 404);
      }

      case 'template_put': {
        const personas = Array.isArray(args.personas) ? args.personas.map((p: any) => ({ ...p, rel: '' })) : [];
        return json(await api('settings_put', { key: 'personas', value: { personas, me: {}, updated_at: Date.now() } }));
      }

      case 'export': {
        // Single-session export by id, or bulk with kind_filter ('participant' by default for auto).
        const exportArgs: Record<string, any> = {};
        if (args.id) exportArgs.workspace_id = args.id;
        if (args.kind_filter !== undefined) exportArgs.kind_filter = args.kind_filter;
        return json(await api('export', exportArgs));
      }

      case 'withdraw': {
        const r = await api('workspace_get', { workspace_id: args.id });
        if (!r) return json({ error: 'not_found' }, 404);
        if (args.confirm !== r.workspace.pid) return json({ error: 'confirm_pid' }, 400);
        return json(await api('workspace_delete', { workspace_id: args.id }));
      }

      case 'withdraw_test': {
        // Test sessions: single confirm (boolean), no PID typing required.
        if (!args.confirmed) return json({ error: 'not_confirmed' }, 400);
        const r = await api('workspace_get', { workspace_id: args.id });
        if (!r) return json({ error: 'not_found' }, 404);
        if (r.workspace.kind !== 'test') return json({ error: 'not_test_session' }, 400);
        return json(await api('workspace_delete', { workspace_id: args.id }));
      }

      case 'phase_set': {
        const valid = ['practice', 'warmup', 'task1', 'task2', 'task3', 'explore', 'exit'];
        if (!valid.includes(args.phase)) return json({ error: 'invalid_phase' }, 400);
        return json(await api('phase_set', { workspace_id: args.workspace_id, phase: args.phase }));
      }

      case 'combination_override': {
        const c = Number(args.combination);
        if (c < 1 || c > 9) return json({ error: 'invalid_combination' }, 400);
        return json(await api('combination_override', { workspace_id: args.workspace_id, combination: c }));
      }

      case 'content_delete': {
        const DELETE_TYPES = ['Name', 'Personal information', 'Private content', 'Other'];
        if (!DELETE_TYPES.includes(args.delete_type)) return json({ error: 'invalid_delete_type' }, 400);
        const result = await api('content_delete', { workspace_id: args.workspace_id, message_id: args.message_id });
        // Write the content.deleted event (no original text stored).
        await api('events_insert', {
          workspace_id: args.workspace_id,
          events: [{
            id: `del-${args.message_id}-${Date.now()}`,
            type: 'content.deleted',
            client_ts: String(Date.now()),
            phase: args.phase || null,
            expected_contact: args.expected_contact || null,
            data: { delete_type: args.delete_type, message_id: args.message_id },
          }],
        });
        return json(result);
      }

      case 'restart': {
        if (!['chats', 'roles'].includes(args.mode)) return json({ error: 'invalid_mode' }, 400);
        return json(await api('restart', { workspace_id: args.workspace_id, mode: args.mode }));
      }

      default:
        return json({ error: 'unknown_op' }, 400);
    }
  } catch (e) { return fail(e); }
}
