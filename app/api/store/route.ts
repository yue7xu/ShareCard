// POST /api/store {op, args} + Authorization: Session <token>
// Writes for the open session only: events, message_put, message_patch, workspace_patch, session_start.
import { writeStore } from '@/lib/store';
import { readSession } from '@/lib/auth';
import { body, fail, forbidden } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const id = readSession(req);
  if (!id) return forbidden();
  const b = await body(req);
  try { return await writeStore(id, String(b.op), b.args || {}); } catch (e) { return fail(e); }
}
