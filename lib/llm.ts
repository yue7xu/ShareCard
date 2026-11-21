import Anthropic from '@anthropic-ai/sdk';

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  if (!client) client = new Anthropic();
  return client;
}

/** Call Claude and parse the first JSON object in its reply. */
export async function askJson<T>(model: string, system: string, user: string, maxTokens = 1500): Promise<T> {
  const res = await anthropic().messages.create({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }]
  });
  const text = res.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Model did not return JSON');
  return JSON.parse(text.slice(start, end + 1)) as T;
}

export const SELECT_MODEL = () => process.env.CLAUDE_SELECT_MODEL || 'claude-haiku-5-5';
export const EXTRACT_MODEL = () => process.env.CLAUDE_EXTRACT_MODEL || 'claude-sonnet-5-5';
