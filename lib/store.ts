import { api } from './db';
import { json } from './http';

const OPS: Record<string, string> = {
  events: 'events_insert', message_put: 'message_put', message_patch: 'message_patch',
  workspace_patch: 'workspace_patch', session_start: 'session_start',
};

export async function writeStore(workspaceId: string, op: string, args: any) {
  const dbOp = OPS[op];
  if (!dbOp) return json({ error: 'unknown_op' }, 400);
  if (op === 'events' && (!Array.isArray(args?.events) || args.events.length > 500)) return json({ error: 'bad_events' }, 400);
  if (op === 'workspace_patch' && args?.me) delete args.me.name;   // a name must never reach the database
  return json(await api(dbOp, { ...args, workspace_id: workspaceId }));
}

