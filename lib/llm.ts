import Anthropic from '@anthropic-ai/sdk';

let client: Anthropic | null = null;
const thinkingMode = new Map<string, string>();
function anthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  if (!client) client = new Anthropic();
  return client;
}

/** Call Claude and parse the first JSON object in its reply. */
export async function askJson<T>(
  model: string,
  system: string,
  user: string,
  maxTokens = 3000,
  opts: { think?: boolean } = {}
): Promise<T> {
  // No thinking before the answer: these are short, structured tasks and thinking adds ~15 s and eats the token budget.
  // Models differ in how they spell "off" ("between_tools" vs "disabled"), so remember what works per model.
  // opts.think = leave the model's default thinking on (comparison/debug only)
  const tryModes = opts.think ? ['default'] : thinkingMode.has(model) ? [thinkingMode.get(model)!] : ['between_tools', 'disabled'];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let res: any;
  let lastErr: unknown;
  for (const mode of tryModes) {
    try {
      res = await anthropic().messages.create({
        model,
        max_tokens: mode === 'default' ? Math.max(maxTokens, 16000) : maxTokens,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(mode === 'default' ? {} : { thinking: { type: mode } as any }),
        system,
        messages: [{ role: 'user', content: user }]
      });
      if (mode !== 'default') thinkingMode.set(model, mode);
      break;
    } catch (e) {
      lastErr = e;
      if (!/thinking/i.test(String((e as Error).message))) throw e;
    }
  }
  if (!res) throw lastErr;
  const text = res.content
    .map((b: { type: string; text?: string }) => (b.type === 'text' ? b.text : ''))
    .join('');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  const where = `${model}, stop=${res.stop_reason}, blocks=${res.content.map((b: { type: string }) => b.type).join('+')}`;
  if (start < 0 || end < start) throw new Error(`Model did not return JSON (${where}): ${text.slice(0, 160)}`);
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    throw new Error(`Bad JSON (${where}): ${text.slice(start, start + 160)}`);
  }
}

export const SELECT_MODEL = () => process.env.CLAUDE_SELECT_MODEL || 'claude-haiku-5-5';
export const EXTRACT_MODEL = () => process.env.CLAUDE_EXTRACT_MODEL || 'claude-sonnet-5-5';
