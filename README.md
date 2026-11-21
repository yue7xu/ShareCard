# ShareCard v2

An intelligent link preview for a messaging app. When the sender shares a link to a place, the composer shows a card with the details the receiver needs to decide. The sender can remove, restore, edit, add suggested details or their own, or send the link only.

## How it works

1. **Stage 1 — per link (cached 24 h in `sc2_place_cache`)**
   - Google Maps links → Google Places API (Text Search) → facts (type, price, hours, reservations, dietary, parking…).
   - Other links → fetch HTML (no JS), Open Graph + JSON-LD + text → Claude (`EXTRACT_PROMPT`) decides if it's one place and lists stated facts. Not a place → plain link preview.
2. **Stage 2 — every time the sender pauses typing (800 ms)** → Claude (`SELECT_PROMPT`) reads only the sender's own messages in this conversation (last 3 min) and picks 2–5 details + up to 6 suggestions. Each detail carries `because`: the exact words in the message that made it relevant (shown as a highlight on hover).

Every action is logged to `sc2_events` (card_shown, remove, restore, edit, add_suggestion, add_own, link_only, send…).

## URLs

- `/?p=P07` — participant session with code P07 (otherwise a code prompt is shown)
- `/?p=P07&mod=1` — moderator bar: "[Contact] sees" receiver view, error notes

## Setup

1. Supabase: run `supabase/migrations/20261121000001_sc2_logging.sql` in the SQL editor (or `supabase db push`).
2. Environment variables (Vercel → Settings → Environment Variables): see `.env.example`.
   - `ANTHROPIC_API_KEY`, `GOOGLE_MAPS_API_KEY` (enable "Places API (New)") — server-only.
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
3. `npm install && npm run dev`.
