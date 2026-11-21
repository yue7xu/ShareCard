import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Which settings this deployment can see. Names and yes/no only — never values. */
export async function GET() {
  const names = Object.keys(process.env)
    .filter((k) => /SUPABASE|GOOGLE|ANTHROPIC|CLAUDE|POSTGRES/i.test(k))
    .sort();
  return NextResponse.json({
    anthropic: !!process.env.ANTHROPIC_API_KEY,
    google_maps: !!(process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_API_KEY),
    supabase: !!(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL),
    env: process.env.VERCEL_ENV || 'local',
    names
  });
}
