import * as cheerio from 'cheerio';
import type { Header } from './types';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

export type PageData = { header: Header | null; jsonld: string; text: string; og: Record<string, string> };

/** Fetch a web page (no JavaScript) and return its Open Graph tags, JSON-LD and visible text. */
export async function readPage(url: string): Promise<PageData> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  let html = '';
  let finalUrl = url;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US' }, signal: ctrl.signal, redirect: 'follow' });
    finalUrl = res.url || url;
    html = await res.text();
  } finally {
    clearTimeout(t);
  }
  const $ = cheerio.load(html);
  const og: Record<string, string> = {};
  $('meta').each((_, el) => {
    const p = $(el).attr('property') || $(el).attr('name');
    const c = $(el).attr('content');
    if (p && c && /^(og:|twitter:|description$)/.test(p)) og[p] = c;
  });
  const jsonld = $('script[type="application/ld+json"]')
    .map((_, el) => $(el).text())
    .get()
    .join('\n')
    .slice(0, 8000);
  $('script, style, noscript, svg, iframe').remove();
  const text = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 14000);
  const host = new URL(finalUrl).hostname.replace(/^www\./, '');
  const title = og['og:title'] || og['twitter:title'] || $('title').first().text().trim();
  let image = og['og:image'] || og['twitter:image'] || null;
  if (image && image.startsWith('/')) image = new URL(image, finalUrl).toString();
  const header = title ? { title, site: og['og:site_name'] || host, image, images: image ? [image] : [] } : null;
  return { header, jsonld, text, og };
}
