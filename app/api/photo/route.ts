export const runtime = 'nodejs';

/** Proxies a Google Places photo so the API key never reaches the browser. */
export async function GET(req: Request) {
  const name = new URL(req.url).searchParams.get('name') || '';
  const key = process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key || !/^places\/[^/]+\/photos\/[^/]+$/.test(name)) return new Response('Not found', { status: 404 });
  const r = await fetch(`https://places.googleapis.com/v1/${name}/media?maxWidthPx=800&key=${key}`);
  if (!r.ok || !r.body) return new Response('Not found', { status: 404 });
  return new Response(r.body, {
    headers: { 'Content-Type': r.headers.get('content-type') || 'image/jpeg', 'Cache-Control': 'public, max-age=86400' }
  });
}
