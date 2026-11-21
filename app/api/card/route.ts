import { NextResponse } from 'next/server';
import { getSource } from '@/lib/source';
import { askJson, SELECT_MODEL } from '@/lib/llm';
import { SELECT_PROMPT } from '@/lib/prompts';
import type { CardResponse, Detail, DraftCard, Source } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const URL_RE = /https?:\/\/[^\s]+/g;

function nowString() {
  return new Date().toLocaleString('en-US', {
    timeZone: 'America/New_York', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'
  });
}

function clean(list: unknown, allowed: Set<string>, quoteSource: string): Detail[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((d) => d && typeof d.key === 'string' && typeof d.value === 'string' && allowed.has(d.key))
    .map((d) => ({
      key: d.key,
      label: String(d.label || d.key),
      value: d.value,
      // keep only quotes that really appear in the sender's words
      because: Array.isArray(d.because) ? d.because.filter((b: unknown) => typeof b === 'string' && b && quoteSource.includes(b)) : []
    }));
}

export async function POST(req: Request) {
  const t0 = Date.now();
  const body = await req.json().catch(() => ({}));
  const messages: string[] = Array.isArray(body.messages) ? body.messages.map(String).slice(-6) : [];
  const last = messages[messages.length - 1] || '';
  const urls = Array.from(new Set((last.match(URL_RE) || []).map((u) => u.replace(/[?.,!)]+$/, '')))).slice(0, 3);
  const now = nowString();
  const think = body.think === true;
  const res: CardResponse = { cards: [], links: [], ms: 0 };
  if (!urls.length) return NextResponse.json(res);

  let sources: Source[];
  try {
    sources = await Promise.all(urls.map((u) => getSource(u, now, think)));
  } catch (e) {
    res.error = (e as Error).message;
    res.links = urls.map((u) => ({ id: u, url: u, header: null }));
    res.ms = Date.now() - t0;
    return NextResponse.json(res);
  }

  const places = sources.filter((s): s is Extract<Source, { kind: 'place' }> => s.kind === 'place');
  res.links = sources.filter((s) => s.kind === 'link').map((s) => ({ id: s.id, url: s.url, header: s.header }));

  if (places.length) {
    const quoteSource = messages.join('\n');
    try {
      const out = await askJson<{ cards: { id: string; details: unknown; suggestions: unknown }[] }>(
        SELECT_MODEL(),
        SELECT_PROMPT,
        `<messages>\n${messages.map((m, i) => `${i + 1}. ${m}`).join('\n')}\n</messages>\n<places>${JSON.stringify(
          places.map((p) => ({ id: p.id, type: p.placeType, name: p.header.title, facts: p.facts.map(({ key, label, value }) => ({ key, label, value })) }))
        )}</places>\n<now>${now}</now>`,
        3000,
        { think }
      );
      res.cards = places.map((p): DraftCard => {
        const c = out.cards?.find((x) => x.id === p.id);
        const allowed = new Set(p.facts.map((f) => f.key));
        return {
          id: p.id,
          url: p.url,
          header: p.header,
          details: clean(c?.details, allowed, quoteSource).slice(0, 5),
          suggestions: clean(c?.suggestions, allowed, quoteSource).slice(0, 6)
        };
      });
    } catch (e) {
      res.error = (e as Error).message;
      res.links = res.links.concat(places.map((p) => ({ id: p.id, url: p.url, header: p.header })));
    }
  }
  res.ms = Date.now() - t0;
  return NextResponse.json(res);
}
