import { NextResponse } from 'next/server';
import { getSource } from '@/lib/source';
import { askJson, SELECT_MODEL } from '@/lib/llm';
import { SELECT_PROMPT } from '@/lib/prompts';
import type { CardResponse, Detail, DraftCard, Source } from '@/lib/types';
import { properNouns, sentenceCase } from '@/lib/text';

export const runtime = 'nodejs';
export const maxDuration = 60;

const URL_RE = /https?:\/\/[^\s]+/g;
/** Chips the study showed people reach for most come first. */
const PRIORITY = ['rating', 'address', 'parking'];
/** Fields every card carries when the place has them (hours too, but the model phrases those per day). */
const DEFAULTS = ['type', 'price', 'address'];
/** "Saturday at noon", "tomorrow at 7 pm", "tonight": a time of day the hours can be checked against. */
const TIME_OF_DAY = /\b(\d{1,2}(:\d{2})?\s?(am|pm)|at \d{1,2}\b|noon|midnight|tonight|this morning|this afternoon|this evening|lunch|dinner|breakfast|brunch)\b/i;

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
      because: Array.isArray(d.because) ? d.because.filter((b: unknown) => typeof b === 'string' && b && quoteSource.includes(b)) : [],
      ...(typeof d.about === 'string' && d.about.trim() ? { about: d.about.trim().slice(0, 80) } : {})
    }));
}

export async function POST(req: Request) {
  const t0 = Date.now();
  const body = await req.json().catch(() => ({}));
  const messages: string[] = Array.isArray(body.messages) ? body.messages.map(String).slice(-6) : [];
  const last = messages[messages.length - 1] || '';
  const urls = Array.from(new Set((last.match(URL_RE) || []).map((u) => u.replace(/[?.,!)]+$/, '')))).slice(0, 3);
  const now = nowString();
  const res: CardResponse = { cards: [], links: [], ms: 0 };
  if (!urls.length) return NextResponse.json(res);

  let sources: Source[];
  try {
    sources = await Promise.all(urls.map((u) => getSource(u, now)));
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
      const out = await askJson<{ cards: { id: string; details: unknown; suggestions: unknown }[]; notice?: { headline?: unknown; detail?: unknown } }>(
        SELECT_MODEL(),
        SELECT_PROMPT,
        `<messages>\n${messages.map((m, i) => `${i + 1}. ${m}`).join('\n')}\n</messages>\n<places>${JSON.stringify(
          places.map((p) => ({ id: p.id, type: p.placeType, name: p.header.title, facts: p.facts.map(({ key, label, value }) => ({ key, label, value })) }))
        )}</places>\n<now>${now}</now>`,
        3000,
        0
      );
      if (places.length > 1 && TIME_OF_DAY.test(messages.join(' ')) && out.notice && typeof out.notice.headline === 'string' && out.notice.headline.trim()) {
        res.notice = { headline: out.notice.headline.trim().slice(0, 80), detail: typeof out.notice.detail === 'string' ? out.notice.detail.trim().slice(0, 120) : '' };
      }
      res.cards = places.map((p): DraftCard => {
        const c = out.cards?.find((x) => x.id === p.id);
        const allowed = new Set(p.facts.map((f) => f.key));
        const proper = properNouns(p.header.title, p.facts);
        const tidy = (d: Detail): Detail => ({ ...d, label: sentenceCase(d.label, proper), value: sentenceCase(d.value, proper) });
        const details = clean(c?.details, allowed, quoteSource).slice(0, 6).map(tidy);
        DEFAULTS.forEach((key) => {
          const f = p.facts.find((x) => x.key === key);
          if (f && !details.some((d) => d.key === key)) details.push(tidy({ key: f.key, label: f.label, value: f.value, because: [] }));
        });
        const shown = new Set(details.map((d) => d.key));
        const fromModel = clean(c?.suggestions, allowed, quoteSource).map(tidy);
        // every fact not on the card is a chip: the model's phrasing when it gave one, else the raw fact
        const suggestions: Detail[] = [];
        const pick = (key: string) => {
          if (shown.has(key) || suggestions.some((d) => d.key === key)) return;
          const f = p.facts.find((x) => x.key === key);
          const d = fromModel.find((x) => x.key === key) ?? (f ? tidy({ key: f.key, label: f.label, value: f.value, because: [] }) : null);
          if (d) suggestions.push(d);
        };
        PRIORITY.forEach(pick);
        fromModel.forEach((d) => pick(d.key));
        p.facts.forEach((f) => pick(f.key));
        return { id: p.id, url: p.url, header: p.header, details, suggestions };
      });
    } catch (e) {
      res.error = (e as Error).message;
      res.links = res.links.concat(places.map((p) => ({ id: p.id, url: p.url, header: p.header })));
    }
  }
  res.ms = Date.now() - t0;
  return NextResponse.json(res);
}
