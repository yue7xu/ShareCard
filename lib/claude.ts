// Claude API call for one task: render the prompt file, call the model, parse the JSON reply,
// and save the complete record (prompt, raw output, parsed output, tokens, latency) in is4.ai_calls.
import Anthropic from '@anthropic-ai/sdk';
import { env, aiIsLive } from './env';
import { api } from './db';
import { render, type Task } from './prompts';
import { mock } from './mock';

let client: Anthropic | null = null;
const anthropic = () => (client ||= new Anthropic({ apiKey: env.anthropicKey, maxRetries: 0 }));

export class AiError extends Error {
  constructor(public code: string, message?: string) { super(message || code); }
}

const MAX_TOKENS: Record<Task, number> = { intent: 800, card: 2000, add_detail: 600, page_knowledge: 900 };
const TIMEOUT_MS: Record<Task, number> = { intent: 15000, card: 40000, add_detail: 20000, page_knowledge: 25000 };

export function modelFor(task: Task, tier: string) {
  if (tier === 'quick') return env.modelQuick;
  return task === 'intent' ? env.modelIntent : env.modelCard;
}

function errCode(e: any): string {
  if (e instanceof AiError) return e.code;
  const s = e?.status;
  if (s === 429) return 'rate_limited';
  if (s === 529 || s === 503) return 'overloaded';
  if (s === 401 || s === 403) return 'auth';
  if (e?.name === 'AbortError' || /timed? ?out/i.test(String(e?.message))) return 'timeout';
  return 'api_error';
}

// The prompts end with "Reply with only this JSON"; tolerate code fences or a sentence around it.
export function parseJson(raw: string): any {
  const t = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  throw new AiError('invalid_json');
}

export type Meta = { workspaceId?: string | null; client_request_id?: string; session_id?: string; chat_id?: string; chat_rel?: string; draft_id?: string; mode?: string };

export async function runTask(task: Task, input: any, tier: string, meta: Meta) {
  const { prompt, file, version } = render(task, input);
  const live = aiIsLive();
  const model = live ? modelFor(task, tier) : 'mock';
  const started = Date.now();
  let raw = '', output: any = null, stop: string | null = null, usage: any = null, requestId: string | null = null, error: string | null = null;
  try {
    if (!live) {
      await new Promise((r) => setTimeout(r, task === 'intent' ? 250 : 500)); // keeps the loading states visible
      output = mock(task, input);
      raw = JSON.stringify(output);
      stop = 'end_turn';
    } else {
      let last: any = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp: any = await anthropic().messages.create({
            model, max_tokens: MAX_TOKENS[task],
            messages: [{ role: 'user', content: prompt }],
          }, { timeout: TIMEOUT_MS[task] });
          requestId = resp._request_id || null;
          stop = resp.stop_reason; usage = resp.usage;
          raw = (resp.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
          if (stop === 'refusal') throw new AiError('refused');
          output = parseJson(raw);
          last = null;
          break;
        } catch (e: any) {
          last = e;
          const code = errCode(e);
          if (attempt === 0 && ['rate_limited', 'overloaded', 'timeout', 'api_error', 'invalid_json'].includes(code)) {
            await new Promise((r) => setTimeout(r, 700 + Math.random() * 600));
            continue;
          }
          break;
        }
      }
      if (last) throw last;
    }
  } catch (e: any) {
    error = errCode(e);
  }
  const latency = Date.now() - started;
  try {
    await api('ai_call_insert', {
      workspace_id: meta.workspaceId || null, task, tier, model, prompt_file: file, prompt_version: version, prompt,
      input: stripForLog(input), raw_output: raw || null, output, stop_reason: stop,
      input_tokens: usage?.input_tokens ?? null, output_tokens: usage?.output_tokens ?? null, latency_ms: latency, error, request_id: requestId,
      client_request_id: meta.client_request_id || null, session_id: meta.session_id || null, chat_id: meta.chat_id || null,
      chat_rel: meta.chat_rel || null, draft_id: meta.draft_id || null, mode: meta.mode || null,
    });
  } catch (e) { console.error('ai_call log failed', e); }
  if (error) throw new AiError(error);
  return { output, model, latency_ms: latency, prompt_version: version };
}

// The full content units are already inside `prompt`; keep the structured input small.
function stripForLog(input: any) {
  if (!input?.content?.units) return input;
  return { ...input, content: { ...input.content, units: `[${input.content.units.length} units, see prompt]` } };
}
