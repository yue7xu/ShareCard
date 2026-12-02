import type { Fact, Header } from './types';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

export function isMapsUrl(url: string): boolean {
  return /(maps\.app\.goo\.gl|goo\.gl\/maps|google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i.test(url);
}

const FIELDS = [
  'id', 'displayName', 'formattedAddress', 'shortFormattedAddress', 'primaryTypeDisplayName', 'types',
  'priceLevel', 'priceRange', 'regularOpeningHours.weekdayDescriptions', 'rating', 'userRatingCount',
  'reservable', 'servesVegetarianFood', 'outdoorSeating', 'goodForGroups', 'goodForChildren',
  'parkingOptions', 'accessibilityOptions', 'editorialSummary', 'photos', 'allowsDogs', 'takeout',
  'dineIn', 'googleMapsUri', 'websiteUri'
].map((f) => 'places.' + f).join(',');

type Resolved = { name: string | null; lat: number | null; lng: number | null; finalUrl: string };

/** maps.app.goo.gl answers a desktop browser UA with a JavaScript page and never redirects; link unfurlers get the 302. */
const UNFURL_UA = 'facebookexternalhit/1.1';

/** Follow a Google Maps link (incl. maps.app.goo.gl short links) and pull out the place name and coordinates. */
async function resolveMapsUrl(url: string): Promise<Resolved> {
  let finalUrl = url;
  let html = '';
  for (const ua of [UNFURL_UA, UA]) {
    try {
      const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': ua, 'Accept-Language': 'en-US' } });
      finalUrl = res.url || url;
      html = await res.text();
    } catch {
      /* keep the original url */
    }
    if (/\/maps\/(place|search)\/|[?&]q=|@-?\d/.test(decodeURIComponent(finalUrl))) break;
  }
  const decoded = decodeURIComponent(finalUrl);
  let name: string | null = null;
  const placeMatch = decoded.match(/\/maps\/place\/([^/@?]+)/);
  if (placeMatch) name = placeMatch[1].replace(/\+/g, ' ');
  if (!name) {
    const q = new URL(finalUrl).searchParams.get('q') || new URL(finalUrl).searchParams.get('query');
    if (q) name = q;
  }
  if (!name && html) {
    const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    if (og) name = og[1].split(' · ')[0].trim();
  }
  const at = decoded.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  return { name, lat: at ? parseFloat(at[1]) : null, lng: at ? parseFloat(at[2]) : null, finalUrl };
}

const PRICE_LEVEL: Record<string, string> = {
  PRICE_LEVEL_FREE: 'Free',
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$'
};

function money(p: any): string | null {
  if (!p || p.units === undefined) return null;
  return '$' + p.units;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function factsFromPlace(p: any): Fact[] {
  const f: Fact[] = [];
  const add = (key: string, label: string, value: string | null | undefined) => {
    if (value) f.push({ key, label, value });
  };
  add('type', 'Type', specificType(p));
  const pr = p.priceRange;
  const range = pr ? [money(pr.startPrice), money(pr.endPrice)].filter(Boolean).join('–') : '';
  if (range) add('price', 'Price per person', range);
  else add('price', 'Price', PRICE_LEVEL[p.priceLevel]);
  add('hours', 'Hours', p.regularOpeningHours?.weekdayDescriptions?.join('; '));
  add('address', 'Address', p.shortFormattedAddress || p.formattedAddress);
  if (p.rating) add('rating', 'Rating', `${p.rating} (${p.userRatingCount ?? 0} reviews)`);
  if (p.reservable !== undefined) add('reservations', 'Reservations', p.reservable ? 'Accepted' : 'Walk-in only');
  if (p.servesVegetarianFood) add('dietary', 'Dietary', 'Vegetarian options');
  const seating: string[] = [];
  if (p.outdoorSeating) seating.push('Outdoor seating');
  if (p.dineIn === false) seating.push('No dine-in');
  if (seating.length) add('seating', 'Seating', seating.join(', '));
  const good: string[] = [];
  if (p.goodForGroups) good.push('groups');
  if (p.goodForChildren) good.push('kids');
  if (good.length) add('goodfor', 'Good for', good.join(', '));
  const po = p.parkingOptions;
  if (po) {
    const parts: string[] = [];
    if (po.freeParkingLot) parts.push('free lot');
    if (po.paidParkingLot) parts.push('paid lot');
    if (po.freeStreetParking) parts.push('free street');
    if (po.paidStreetParking) parts.push('paid street');
    if (po.freeGarageParking) parts.push('free garage');
    if (po.paidGarageParking) parts.push('paid garage');
    if (po.valetParking) parts.push('valet');
    add('parking', 'Parking', parts.join(', '));
  }
  if (p.accessibilityOptions?.wheelchairAccessibleEntrance) add('access', 'Accessibility', 'Wheelchair-accessible entrance');
  if (p.allowsDogs) add('dogs', 'Dogs', 'Allowed');
  if (p.takeout) add('takeout', 'Takeout', 'Available');
  add('about', 'About', p.editorialSummary?.text);
  return f;
}

const GENERIC_TYPES = new Set(['Restaurant', 'Cafe', 'Café', 'Bar', 'Food', 'Store', 'Shop', 'Point of interest', 'Establishment']);
const SKIP_TYPES = new Set(['restaurant', 'food', 'point_of_interest', 'establishment', 'meal_takeaway', 'meal_delivery', 'store', 'bar', 'cafe']);

/** "Middle Eastern restaurant" rather than "Restaurant": the most specific entry in `types` when the display name is generic. */
function specificType(p: any): string | undefined {
  const shown: string | undefined = p.primaryTypeDisplayName?.text;
  if (shown && !GENERIC_TYPES.has(shown)) return shown;
  const t: string[] = p.types || [];
  const specific = t.find((x) => !SKIP_TYPES.has(x) && /_(restaurant|cafe|coffee_shop|bar|bakery|shop|store|house|grill|kitchen)$/.test(x)) || t.find((x) => !SKIP_TYPES.has(x) && /_/.test(x));
  if (!specific) return shown;
  const words = specific.split('_');
  const last = words.pop()!;
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') + ' ' + last;
}

function placeType(p: any): string {
  const t: string[] = p.types || [];
  if (t.some((x) => /cafe|coffee/.test(x))) return 'cafe';
  if (t.some((x) => /restaurant|food|bar|bakery/.test(x))) return 'restaurant';
  if (t.some((x) => /museum|art_gallery/.test(x))) return 'museum';
  return 'place';
}

export async function fromMaps(
  url: string
): Promise<{ header: Header; facts: Fact[]; placeType: string } | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) throw new Error('GOOGLE_MAPS_API_KEY is not set');
  const r = await resolveMapsUrl(url);
  if (!r.name) return null;
  const body: any = { textQuery: r.name, maxResultCount: 1, languageCode: 'en' };
  if (r.lat !== null && r.lng !== null) {
    body.locationBias = { circle: { center: { latitude: r.lat, longitude: r.lng }, radius: 500 } };
  }
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error('Places API ' + res.status + ': ' + (await res.text()).slice(0, 200));
  const data = await res.json();
  const p = data.places?.[0];
  if (!p) return null;
  const photos: string[] = (p.photos || []).slice(0, 6).map((ph: { name: string }) => '/api/photo?name=' + encodeURIComponent(ph.name));
  return {
    header: {
      title: p.displayName?.text || r.name,
      site: 'Google Maps',
      image: photos[0] ?? null,
      images: photos,
      kind: specificType(p) || undefined
    },
    facts: factsFromPlace(p),
    placeType: placeType(p)
  };
}
