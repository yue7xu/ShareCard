# ShareCard v2

An intelligent link preview for a messaging app. When the sender shares a link to a place, the composer shows a card with the details the receiver needs to decide. The sender can remove, restore, edit, add suggested details or their own, or send the link only.

This repo is the live prototype used in the usability study (Next.js 15 + React 19, Claude API, Google Places API, optional Supabase logging).

---

## Quick start (run it locally)

### 1. Prerequisites

| What | Why | Required? |
|---|---|---|
| **Node.js 18.18+** (20 LTS recommended) and npm | Next.js 15 | Yes |
| **Anthropic API key** ([console.anthropic.com](https://console.anthropic.com)) | Reads web pages and picks the card's details | Yes |
| **Google Maps Platform API key** with **Places API (New)** enabled | Turns Google Maps links into facts (hours, price, address…) | Yes, for Google Maps links |
| **Supabase project** | Event logging and a 24 h place cache | No — the app runs without it; nothing is logged |

### 2. Install

```bash
git clone https://github.com/yue7xu/ShareCard.git
cd ShareCard
npm install
```

### 3. Add your keys

```bash
cp .env.example .env.local
```

Then fill in `.env.local`:

```bash
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_MAPS_API_KEY=AIza...

# Optional — leave blank to run without logging
SUPABASE_URL=
SUPABASE_ANON_KEY=

# Optional model overrides (defaults shown)
CLAUDE_SELECT_MODEL=claude-haiku-5-5
CLAUDE_EXTRACT_MODEL=claude-sonnet-5-5
```

`.env.local` is git-ignored. Keys are only read on the server and never reach the browser.

### 4. Run

```bash
npm run dev
```

Open **http://localhost:3000/?dev=1**.

To check which keys the server can see (names and yes/no only, never values), open http://localhost:3000/api/health:

```json
{ "anthropic": true, "google_maps": true, "supabase": false, "env": "local", ... }
```

### 5. Try it

1. Pick a contact on the left (**Aunt**, **Friend**, or **Judy**). Each thread opens with a few seeded messages that set up a scenario.
2. In the composer, type a message and paste a Google Maps link, e.g.
   `let's get dinner here after my 5pm class https://maps.app.goo.gl/...`
3. Pause typing. After about 1 s a card appears above the composer with 2–5 details picked from your message, plus suggested chips.
4. Hover a detail to see which words in your message made it relevant.
5. Remove / restore / edit a detail, add a suggestion or your own note, or choose **link only**, then send.
6. Use **[Contact] sees** in the top bar to see the receiver's view of the sent card.

Non-Maps links (a restaurant website, a museum page…) also work: the page is read and Claude decides whether it describes one place. If not, a plain link preview is shown.

---

## URL modes

| URL | Use |
|---|---|
| `/?dev=1` | **Developer / demo mode.** No participant code, moderator bar on, nothing written to the database. Chats are kept in localStorage (use **Clear chats** to reset), and you can reply as the contact. |
| `/?p=P07` | Participant session with code `P07` (without `p`, a code prompt is shown). Events are logged if Supabase is set up. |
| `/?p=P07&mod=1` | Participant session plus the moderator bar: receiver view, response time, error notes. |

---

## Optional: Supabase logging

1. Create a Supabase project.
2. Run `supabase/migrations/20261121000001_sc2_logging.sql` in the SQL editor (or `supabase db push`). It creates `sc2_sessions`, `sc2_events`, and `sc2_place_cache` with row-level security: the public key can only insert sessions/events and cannot read them back.
3. Put the project URL and anon (publishable) key in `.env.local`.

Every action is logged to `sc2_events`: `card_shown`, `card_error`, `remove`, `restore`, `restore_all`, `edit`, `restore_edit`, `add_suggestion`, `add_own`, `link_only`, `show_card`, `send`, `switch_contact`.

---

## Deploy (Vercel)

1. Import the repo in Vercel (framework: Next.js, default build settings).
2. Add the same variables from `.env.example` under **Project → Settings → Environment Variables**.
3. Deploy, then check `https://<your-app>.vercel.app/api/health`.

---

## How it works

1. **Stage 1 — per link (cached 24 h)**
   - Google Maps links → Google Places API (Text Search) → facts (type, price, hours, reservations, dietary, parking…).
   - Other links → fetch HTML (no JS), Open Graph + JSON-LD + text → Claude (`EXTRACT_PROMPT`) decides if it's one place and lists stated facts. Not a place → plain link preview.
2. **Stage 2 — every time the sender pauses typing (800 ms)** → Claude (`SELECT_PROMPT`) reads only the sender's own messages in this conversation (last 3 min) and picks 2–5 details + up to 6 suggestions. Each detail carries `because`: the exact words in the message that made it relevant (shown as a highlight on hover).

## Project structure

```
app/
  page.tsx            Messaging UI: contacts, threads, composer, card editing, receiver view
  api/card/           Stage 1 + Stage 2: link → facts → selected details
  api/photo/          Proxies Google Places photos (keeps the API key server-side)
  api/session/        Creates a participant session
  api/log/            Writes interaction events
  api/health/         Shows which keys are configured
components/           PlaceCard (composer card), SentCard (sent bubble), icons
lib/
  places.ts           Google Maps link → Places API → facts
  page.ts             Reads non-Maps web pages
  source.ts           Stage 1 + cache
  prompts.ts          EXTRACT_PROMPT and SELECT_PROMPT
  llm.ts              Claude calls (JSON replies)
  supabase.ts         Optional Supabase client
supabase/migrations/  Logging tables
```

## Troubleshooting

- **No card appears / "ANTHROPIC_API_KEY is not set"** — check `/api/health`, then restart `npm run dev` after editing `.env.local`.
- **Maps link gives an error ("Places API 403…" in the moderator bar)** — make sure **Places API (New)** (not only the legacy Places API) is enabled for your Google key, and billing is on for the Google Cloud project.
- **Card is slow the first time** — the first read of a link calls Places/Claude; later cards for the same link use the cache.
- **Type check** — `npm run typecheck`.
