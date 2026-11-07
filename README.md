# IntentShare v4

A mock desktop messaging app with an intent-aware **share card**: when a message contains a link, the sender previews a card the AI builds from the page, edits it (edit / remove / restore / add detail / change intent / Full · Light · Link only), and sends it. Built for single-participant lab sessions (CMU, IRB STUDY2026_00000385, build brief v4).

Every interaction, every AI call (full prompt + full output), and every sent message is saved. Participant names are never saved; a session is identified by a participant ID (P01, P02… / DEV01… in developer mode).

## Folder map

```
prompts/                 ← the four AI prompts, one file each (edit here)
  intent.md  card.md  add-detail.md  page-knowledge.md  README.md
public/app/              ← the UI (vanilla JS, same code as the v4 artifact)
  index.html  styles.css  app.js  net.js  fixtures.js  taxonomy.json
app/api/                 ← server routes (Next.js)
  ai/[task]   content   workspace   store   dev   health   config
lib/                     ← server code: Claude calls, prompt rendering, page reading, database access
supabase/migrations/     ← database schema (schema "is4"), API function, analysis views
scripts/                 ← npm run setup / npm run admin
tests/                   ← database test, prompt test, end-to-end browser test
docs/                    ← data dictionary, open items
```

## Run it on the laptop

Requires Node 20+.

```bash
npm install
npm run setup        # creates .env.local: asks for the Anthropic API key and a moderator PIN,
                     # generates SERVER_RPC_KEY and registers it with the Supabase database
npm run dev          # http://localhost:3000
```

Check `http://localhost:3000/api/health`: it should say `"db":"ok"` and `"ai":"live"`.

- **No API key** → the app runs a rule-based mock AI (fine for clicking through, not for sessions).
- **No Supabase settings** (`SUPABASE_URL` empty) → data goes to a local Postgres in `./.data` instead. Use this if the IRB does not approve Supabase.
- For a session, run `npm run build && npm start` instead of `npm run dev` (faster, no dev overlay).

## Session flow (moderator)

1. Open `http://localhost:3000`. The participant types their name → **Start**. The name stays on screen only; the session gets the next participant ID.
2. Five fictional contacts appear: Jordan (Close friend), Riley (Friend in class), Casey (Work colleague), Morgan (Manager), Mom.
3. **Developer mode**: ⋯ → Developer mode → moderator PIN. Unlocks sample shares (+ button), persona editing (tap the avatar), study settings, all sessions, and **Download data (JSON)**. Developer-mode sessions are saved as `DEV01…` and are excluded from analysis.
4. Turn developer mode off before handing control to the participant.

## Data

Database: Supabase project **core-share** (us-east-2), schema **`is4`** (not exposed through the Data API; the server reaches it only through `public.is4_api` with `SERVER_RPC_KEY`).

| Table | One row per |
|---|---|
| `workspaces` | participant session (pid, origin, personas, sender neighborhood/city — no name) |
| `sessions` | page load (browser, viewport, time zone) |
| `messages` | sent message (text, card, or plain link) |
| `events` | interaction (every click, edit, AI wait, send …) |
| `ai_calls` | Claude API call: prompt file + version, complete prompt, complete raw output, tokens, latency |
| `settings` | persona template edited in developer mode |
| `content_cache` | pages the server read (not participant data) |

Analysis views: `v_shares` (one row per card preview: control operations, time in sheet, outcome), `v_persona_summary` (participant × persona), `v_ai_usage`, `v_data_quality`. See `docs/DATA-DICTIONARY.md`.

```bash
npm run admin -- list                # all sessions
npm run admin -- export P07          # exports/P07-<date>.json
npm run admin -- export all          # one file with every session (for the CMU Box backup)
npm run admin -- withdraw P07        # deletes P07 and everything recorded for it
```

`exports/` is git-ignored. Keep exports in CMU Box, never in the repo.

## Tests

```bash
npm test                                  # database + prompt rendering
npm i -D playwright && npx playwright install chromium
BASE=http://localhost:3000 PIN=<your PIN> npm run e2e   # full participant + developer flow in a browser
```

## Put it on GitHub

```bash
git init && git add . && git commit -m "IntentShare v4: prototype + data collection"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

`.env.local`, `.data/`, and `exports/` are ignored, so no keys or participant data go into the repo.
