// navigator.sendBeacon can't set headers, so the token travels in the body: {token, events}.
import { readSession } from '@/lib/auth';
import { body, fail, forbidden } from '@/lib/http';
import { writeStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await body(req);
  const id = readSession(req, typeof b.token === 'string' ? b.token : '');
  if (!id) return forbidden();
  try { return await writeStore(id, 'events', { events: b.events }); } catch (e) { return fail(e); }
}
