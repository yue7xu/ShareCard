# Session Setup Changes — IRB v1.0

Study: STUDY2026_00000385 · ShareCard / IntentShare v4

## Summary

Implements §0–§6 of the IRB v1.0 session-setup specification.

---

## §1 — Session kinds and combination assignment

**Three session kinds:**
| Kind | Prefix | Used for |
|------|--------|----------|
| `participant` | P01, P02, … | Research sessions (called "research session" in UI) |
| `test` | T01, T02, … | Researcher self-tests (easy deletion, no PIN for withdrawal) |
| `pilot` | PILOT01, PILOT02, … | Pilot / practice runs |

**Combination assignment:**  
Participant number n → combination = `((n − 1) % 9) + 1`.  
Test and pilot sessions default to combination 1; researcher can override.

**Study links:** `config/study-links.ts` holds placeholder URLs for W (warm-up), L1–L3 (task links). Replace placeholders before the field study.

---

## §2 — Session start flow

- **Participant screen:** shows next upcoming session ID (e.g. "Your upcoming session: P01"). No Start button. Researcher creates the session in developer mode.
- **Researcher (dev mode):** form with type selector, optional ID override, combination selector, industry field → "Create session" button.
- **Role picker:** shown immediately after session creation. After all three roles are chosen, phase is automatically set to `practice`.

---

## §3 — Phase system and Moderator panel

**Phases:** `practice → warmup → task1 → task2 → task3 → explore → exit`

**Moderator panel (Shift+M):**
- Opens/closes without PIN.
- Shows current session ID, combination, phase.
- Buttons: Warm-up / Task 1–3 / Explore / Cards — each sets the phase and pre-fills the corresponding study link in the composer.
- Calls `phase_set` on the server if developer token is present.

**Card overview (§3c):**
- Shown automatically in the right panel when phase = `exit`.
- Groups all cards sent in the current attempt by contact (Family / Work / Social).
- Used during the exit interview.

---

## §4 — Developer mode

**Entry:** Shift+D — if not yet authenticated, shows PIN prompt in the ⋯ menu.

**Session list:** shows kind, combination, phase, createdAt. View/Resume buttons open a session.

**Content deletion (§4a):** `content_delete` op in `/api/dev` — redacts message text and AI calls, writes `content.deleted` event. Delete type must be one of: Name / Personal information / Private content / Other.

**Delete participant (§4b):**
- Research sessions: type the PID to confirm.
- Test sessions (`withdraw_test`): single boolean confirm, no PID typing.
- Tombstone prevents the PID from being reused.

**Restart (§4c):**
- `mode: "chats"` — clears messages for the current attempt, increments `attempt_no`, keeps phase.
- `mode: "roles"` — also resets personas (roles), resets phase to `practice`.
- Old data (messages, events) preserved under previous `attempt_no`.

---

## §5 — Database migration

File: `supabase/migrations/0004_session_setup.sql`

New columns on `is4.workspaces`:
- `kind` (text, not null, default `'participant'`)
- `combination` (int, 1–9)
- `combination_overridden` (bool)
- `phase` (text, default `'practice'`)
- `attempt_no` (int, default 1)
- `industry` (text, nullable)

New table: `is4.tombstones (pid, deleted_at)` — prevents PID reuse after withdrawal.

New events columns: `phase`, `expected_contact`, `expected_link`, `contact_mismatch`, `attempt_no`.

New API ops: `workspace_next_pid`, `phase_set`, `combination_override`, `restart`, `content_delete`.

---

## §6 — Tests

`tests/db.test.mjs` updated:
- Uses `kind` instead of `origin` in `workspace_create`.
- Verifies P/T/PILOT prefixes.
- Verifies combination formula: P01→1, P02→2, P10→1.
- Verifies tombstone prevents PID reuse after withdrawal.
- Verifies `phase_set` persists.
- Verifies `restart` increments `attempt_no`.

---

## IRB constraints preserved

- Participant UI never shows: AI, mock, test, phase, task labels.
- No Start button for participants (researcher creates session in dev mode).
- No names stored; `workspace_patch` strips `me.name`.
- No SEQ / forced choice / closeness in app (paper only).
- `.env*` excluded from git; `.env.example` has only placeholders.
