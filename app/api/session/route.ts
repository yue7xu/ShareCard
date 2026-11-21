import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { db } from '@/lib/supabase';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const code = String(body.code || '').trim().slice(0, 32) || 'anon';
  const id = randomUUID();
  const sb = db();
  if (sb) {
    await sb.from('sc2_sessions').insert({ id, code, user_agent: (req.headers.get('user-agent') || '').slice(0, 300) });
  }
  return NextResponse.json({ id });
}
