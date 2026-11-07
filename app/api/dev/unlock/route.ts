// POST /api/dev/unlock {pin} → {devToken}. Wrong PINs are slowed down.
import { checkPin, devToken } from '@/lib/auth';
import { json, body } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await body(req);
  if (!checkPin(String(b.pin || ''))) {
    await new Promise((r) => setTimeout(r, 800));
    return json({ error: 'forbidden' }, 403);
  }
  return json({ devToken: devToken() });
}
