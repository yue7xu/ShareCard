// POST /api/ai/<task>  body {input, tier, meta}  →  {output, model, latency_ms, prompt_version}
// task: intent | card | add_detail | page_knowledge. The prompt text is built on the server from prompts/*.md.
import { env } from '@/lib/env';
import { api } from '@/lib/db';
import { readSession, isDev } from '@/lib/auth';
import { runTask, AiError } from '@/lib/claude';
import { isTask } from '@/lib/prompts';
import { json, body, forbidden } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ task: string }> }) {
  const { task } = await ctx.params;
  if (!isTask(task)) return json({ error: 'unknown_task' }, 404);
  const workspaceId = readSession(req);
  if (!workspaceId && !isDev(req)) return forbidden();
  const b = await body(req);
  const tier = b.tier === 'quick' ? 'quick' : b.tier === 'default' ? 'default' : env.defaultTier;
  if (workspaceId) {
    try {
      const n = await api('ai_count_hour', { workspace_id: workspaceId });
      if (Number(n) >= env.aiPerHour) return json({ error: 'rate_limited' }, 429);
    } catch {}
  }
  try {
    const r = await runTask(task, b.input || {}, tier, { ...(b.meta || {}), workspaceId });
    return json(r);
  } catch (e: any) {
    const code = e instanceof AiError ? e.code : 'api_error';
    return json({ error: code }, code === 'rate_limited' ? 429 : 502);
  }
}
