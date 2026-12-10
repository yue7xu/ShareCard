# 🪪 ShareCard: AI-Assisted Recipient Design for Sharing Places in Chat

When you share a place in a chat, ShareCard drafts the details your friend needs to decide (hours, price, type, address, and whatever your message calls for) right in the composer. **AI drafts what the receiver needs; you decide what to send.**

<p align="center">
  <img src="media/teaser.gif" alt="ShareCard drafting a card in the composer as the sender types" width="800">
</p>

<p align="center">
  <a href="https://share-card-self.vercel.app/?dev=1"><b>Live Demo</b></a> ·
  <a href="#-getting-started">Run Locally</a> ·
  <a href="#-how-it-works">How It Works</a> ·
  <a href="#-citation">Citation</a>
</p>

---

## 📱 Interface

<p align="center">
  <img src="media/interface.png" alt="ShareCard composer with a drafted card for one restaurant" width="800">
</p>

The prototype is a macOS-style messaging app with three fictional contacts (**Aunt**, **Friend**, **Judy**). Each thread opens with a short seeded conversation that sets up a sharing scenario.

- **Card drafts as you type.** Paste a link and write your message; after a short pause a card appears above the composer.
- **Core fields are always there.** Hours, price, type and address come first, followed by 2–5 details picked from *your* message (e.g. "Vegetarian options" when you mention a vegetarian friend).
- **See why a detail is there.** Hover a field and the words in your message that made it relevant light up.
- **You stay in control.** Remove or restore a detail, edit a value, add a suggested detail (`+ Parking`, `+ Reservations`…), add your own **Note**, pick which photos to include, or **Send link only**.
- **Compare two places side by side.** Paste two links and ShareCard merges them into one card with shared rows. Adding or removing a detail applies to both.

<p align="center">
  <img src="media/compare.png" alt="ShareCard comparing two places side by side" width="800">
</p>

---

## 🚀 Getting Started

### Try the hosted demo

Open **https://share-card-self.vercel.app/?dev=1**. No setup needed. Developer mode writes nothing to the database.

### Run locally

**Prerequisites**

| What | Why | Required? |
|---|---|---|
| **Node.js 18.18+** (20 LTS recommended) and npm | Next.js 15 | Yes |
| **Anthropic API key** ([console.anthropic.com](https://console.anthropic.com)) | Reads web pages and picks the card's details | Yes |
| **Google Maps Platform API key** with **Places API (New)** enabled | Turns Google Maps links into facts (hours, price, address…) | Yes, for Google Maps links |
| **Supabase project** | Event logging and a 24 h place cache | No: the app runs without it, and nothing is logged |

**1. Install**

```bash
git clone https://github.com/yue7xu/ShareCard.git
cd ShareCard
npm install
```

**2. Add your keys**

```bash
cp .env.example .env.local
```

Then fill in `.env.local` (it is git-ignored, and keys are only read on the server):

```bash
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_MAPS_API_KEY=AIza...

# Optional: leave blank to run without logging
SUPABASE_URL=
SUPABASE_ANON_KEY=

# Optional model overrides (defaults shown)
CLAUDE_SELECT_MODEL=claude-haiku-5-5
CLAUDE_EXTRACT_MODEL=claude-sonnet-5-5
```

**3. Run**

```bash
npm run dev
```

Open **http://localhost:3000/?dev=1**. To check which keys the server can see (names and yes/no only), open http://localhost:3000/api/health.

**4. Try a scenario**

1. Pick **Aunt** on the left. She just landed and asks for a restaurant near her hotel.
2. Type a message and paste a Google Maps link, e.g. `Let's have dinner here, I can pick you up at 6 https://maps.app.goo.gl/...`
3. Pause typing. The card drafts itself in about a second or two.
4. Hover a field, remove one, add a suggestion or a Note, then send.
5. Click **Aunt sees** in the top bar to see what the receiver gets.
6. Switch to **Friend** and paste *two* Maps links to see the side-by-side comparison.

Non-Maps links (a museum or restaurant website) also work: the page is read, and Claude decides whether it describes one place. If not, you get a plain link preview, like in iMessage.

### URL modes

| URL | Use |
|---|---|
| `/?dev=1` | **Developer / demo mode.** No participant code, moderator bar on, nothing logged. Chats are kept in localStorage (**Clear chats** resets them), and you can reply as the contact. |
| `/?p=P07` | Participant session with code `P07` (without `p`, a code prompt is shown). Events are logged when Supabase is configured. |
| `/?p=P07&mod=1` | Participant session plus the moderator bar: receiver view, response time, error notes. |

### Deploy your own (Vercel)

1. Import the repo in Vercel (framework: Next.js, default build settings).
2. Add the variables from `.env.example` under **Project → Settings → Environment Variables**.
3. Deploy, then check `https://<your-app>.vercel.app/api/health`.

---

## 🧠 How It Works

<!-- Two-stage pipeline -->
```
 link ──► Stage 1: read the place (once per link, cached 24 h) ──► facts
                                                                    │
 sender's own recent messages ──► Stage 2: pick what matters ◄──────┘
                                   (every typing pause, 800 ms)
                                              │
                                              ▼
                       card: core fields + 2–5 details (+ "because")
                             + up to 6 suggested chips
```

1. **Stage 1: read the place (per link, cached 24 h in `sc2_place_cache`)**
   - Google Maps links → Google Places API (Text Search) → a fixed set of facts (type, price, hours, reservations, dietary, parking, accessibility…) and photos.
   - Other links → fetch HTML (no JS) → Open Graph + JSON-LD + page text → Claude (`EXTRACT_PROMPT`) decides whether it's one place and lists only stated facts. If it isn't a place, a plain link preview is shown.
2. **Stage 2: pick the details (each time the sender pauses typing, 800 ms)** → Claude (`SELECT_PROMPT`) reads **only the sender's own messages** in this conversation (last 3 min) and picks 2–5 details plus up to 6 suggestions. Each detail carries `because`: the exact words in the message that made it relevant, shown as a highlight on hover.

Prompts live in [`lib/prompts.ts`](lib/prompts.ts).

---

## 📊 Interaction Logging

For usability sessions (`/?p=<code>`), every action is written to Supabase table `sc2_events` with a timestamp and the contact:

`card_shown` (message, details, suggestions, latency) · `card_error` · `remove` · `restore` · `restore_all` · `edit` · `restore_edit` · `add_suggestion` · `add_own` · `photo_pick` · `link_only` · `show_card` · `send` (final card, removed, edits, added) · `switch_contact`

To set it up, run [`supabase/migrations/20261121000001_sc2_logging.sql`](supabase/migrations/20261121000001_sc2_logging.sql) in the Supabase SQL editor (or `supabase db push`). Row-level security lets the public key **insert** sessions and events but never read them back.

---

## 🗂 Repository Structure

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
media/                README images
```

## 🛠 Troubleshooting

- **No card appears / "ANTHROPIC_API_KEY is not set".** Check `/api/health`, then restart `npm run dev` after editing `.env.local`.
- **Maps link gives an error ("Places API 403…" in the moderator bar).** Make sure **Places API (New)** (not only the legacy Places API) is enabled for your key and billing is on for the Google Cloud project.
- **First card for a link is slow.** The first read calls Places and Claude; later cards for the same link use the cache.
- **Type check:** `npm run typecheck`.

---

## 📄 Citation

A paper describing this work is in preparation. If you use this code, please cite:

```bibtex
@misc{xu2026sharecard,
  title  = {ShareCard: AI-Assisted Recipient Design for Sharing Places in Chat},
  author = {Xu, Yue and Gao, Gaode and Saffer, Dan and Myers, Brad A.},
  year   = {2026},
  note   = {Manuscript in preparation},
  howpublished = {\url{https://github.com/yue7xu/ShareCard}}
}
```

## 🙏 Acknowledgements

This work was done at the Human-Computer Interaction Institute, Carnegie Mellon University, advised by Brad A. Myers and Dan Saffer. We thank everyone who took part in the contextual interviews, pilots, and usability sessions.
