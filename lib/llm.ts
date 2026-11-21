import Anthropic from '@anthropic-ai/sdk';

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  if (!client) client = new Anthropic();
  return client;
}

/** Call Claude and parse the first JSON object in its reply. */
export async function askJson<T>(model: string, system: string, user: string, maxTokens = 3000): Promise<T> {
  const res = await anthropic().messages.create({
    model,
    max_tokens: maxTokens,
    // No thinking before the answer: these are short, structured tasks and thinking adds ~15 s and eats the token budget.
    // Current models take "between_tools" (no pre-answer thinking) instead of "disabled".
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    thinking: { type: 'between_tools' } as any,
    system,
    messages: [{ role: 'user', content: user }]
  });
  const text = res.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  const where = `${model}, stop=${res.stop_reason}, blocks=${res.content.map((b) => b.type).join('+')}`;
  if (start < 0 || end < start) throw new Error(`Model did not return JSON (${where}): ${text.slice(0, 160)}`);
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    throw new Error(`Bad JSON (${where}): ${text.slice(start, start + 160)}`);
  }
}

export const SELECT_MODEL = () => process.env.CLAUDE_SELECT_MODEL || 'claude-haiku-5-5';
export const EXTRACT_MODEL = () => process.env.CLAUDE_EXTRACT_MODEL || 'claude-sonnet-5-5';
