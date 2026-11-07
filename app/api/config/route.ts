import { env } from '@/lib/env';
import { json } from '@/lib/http';
import { STUDY_LINKS, COMBINATIONS, WARMUP_TASK } from '@/config/study-links';

export const dynamic = 'force-dynamic';

// Settings the page reads at start-up (nothing secret).
export async function GET() {
  return json({
    tier: env.defaultTier,
    version: env.appVersion,
    studyLinks: STUDY_LINKS,
    combinations: COMBINATIONS,
    warmupTask: WARMUP_TASK,
  });
}
