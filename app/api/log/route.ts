import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';

export const runtime = 'nodejs';

const TYPES = new Set([
  'card_shown', 'card_error', 'remove', 'restore', 'restore_all', 'edit', 'restore_edit', 'add_suggestion',
  'add_own', 'link_only', 'show_card', 'send', 'switch_contact', 'photo_pick'
]);

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const sb = db();
  if (!sb || typeof body.session_id !== 'string' || !TYPES.has(body.type)) return NextResponse.json({ ok: false });
  await sb.from('sc2_events').insert({
    session_id: body.session_id,
    type: body.type,
    contact: typeof body.contact === 'string' ? body.contact.slice(0, 40) : null,
    payload: body.payload ?? {}
  });
  return NextResponse.json({ ok: true });
}
