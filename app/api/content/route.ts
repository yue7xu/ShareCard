// POST /api/content {url, fresh}  →  ContentObject (container-only when the page can't be read)
import { resolveContent } from '@/lib/content';
import { readSession, isDev } from '@/lib/auth';
import { json, body, forbidden } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: Request) {
  if (!readSession(req) && !isDev(req)) return forbidden();
  const b = await body(req);
  if (typeof b.url !== 'string' || b.url.length > 2000) return json({ error: 'bad_url' }, 400);
  return json(await resolveContent(b.url, { fresh: !!b.fresh }));
}
