import { createHash } from 'crypto';
import { db } from './supabase';
import { fromMaps, isMapsUrl } from './places';
import { readPage } from './page';
import { askJson, EXTRACT_MODEL } from './llm';
import { EXTRACT_PROMPT } from './prompts';
import type { Fact, Source } from './types';

const CACHE_HOURS = 24;
const mem = new Map<string, { at: number; data: Source }>();

export function idFor(url: string) {
  return createHash('sha1').update(url).digest('hex').slice(0, 10);
}

async function cached(url: string): Promise<Source | null> {
  const m = mem.get(url);
  if (m && Date.now() - m.at < CACHE_HOURS * 3600e3) return m.data;
  const sb = db();
  if (!sb) return null;
  const { data } = await sb.from('sc2_place_cache').select('data, created_at').eq('url', url).maybeSingle();
  if (data && Date.now() - new Date(data.created_at).getTime() < CACHE_HOURS * 3600e3) {
    mem.set(url, { at: Date.now(), data: data.data as Source });
    return data.data as Source;
  }
  return null;
}

async function store(url: string, s: Source) {
  mem.set(url, { at: Date.now(), data: s });
  const sb = db();
  if (sb) await sb.from('sc2_place_cache').upsert({ url, data: s, created_at: new Date().toISOString() });
}

/** Stage 1: turn a link into either a place with facts, or a plain link preview. */
export async function getSource(url: string, now: string, think = false): Promise<Source> {
  const cacheKey = think ? url + '#think' : url;
  const hit = await cached(cacheKey);
  if (hit) return hit;
  const id = idFor(url);
  let s: Source;
  if (isMapsUrl(url)) {
    const p = await fromMaps(url);
    s = p
      ? { kind: 'place', id, url, placeType: p.placeType, header: p.header, facts: p.facts }
      : { kind: 'link', id, url, header: { title: 'Google Maps', site: 'google.com', image: null } };
  } else {
    let page;
    try {
      page = await readPage(url);
    } catch {
      s = { kind: 'link', id, url, header: null };
      await store(cacheKey, s);
      return s;
    }
    const out = await askJson<{ in_scope: boolean; place_type?: string; facts?: Fact[] }>(
      EXTRACT_MODEL(),
      EXTRACT_PROMPT,
      `<og>${JSON.stringify(page.og)}</og>\n<jsonld>${page.jsonld}</jsonld>\n<page>${page.text}</page>\n<now>${now}</now>`,
      4000,
      { think }
    );
    s =
      out.in_scope && out.facts?.length && page.header
        ? { kind: 'place', id, url, placeType: out.place_type || 'place', header: page.header, facts: out.facts }
        : { kind: 'link', id, url, header: page.header };
  }
  await store(cacheKey, s);
  return s;
}
