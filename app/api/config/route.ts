import { env } from '@/lib/env';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

// Settings the page reads at start-up (nothing secret).
export async function GET() {
  return json({ tier: env.defaultTier, version: env.appVersion });
}
