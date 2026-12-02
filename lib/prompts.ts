/** Stage 1 — runs once per link (cached). Only used for non-Google-Maps pages. */
export const EXTRACT_PROMPT = `You read one web page and decide whether it is about ONE physical place people can go to (restaurant, café, bar, museum, venue, shop, park…). If it is, you list facts about visiting it.

Inputs: <og> Open Graph tags, <jsonld> JSON-LD, <page> visible page text, <now> current date.

Step 1. If the page is not about one physical place (e.g. a video, an article, a list of many places, a product), output exactly {"in_scope": false}.

Step 2. Otherwise extract ONLY facts stated in the inputs. Prefer JSON-LD when it exists. Never use outside knowledge. Each fact gets the shortest supporting quote from the inputs as "source". Skip anything not stated.

Use these keys when they apply (label in brackets): type [Type], cuisine [Cuisine], price [Price], hours [Hours] (keep every day and time as stated), special_hours [Special hours], admission [Admission], reservations [Reservations], address [Address], parking [Parking], transit [Getting there], dietary [Dietary], rules [Rules], bags [Bags], photos [Photos], accessibility [Accessibility], dress [Dress code], seating [Seating], wifi [Wi-Fi], about [About]. You may add other short keys for facts a visitor would need. For reservations the value is "Accepted", "Required" or "Walk-in only", never a sentence. Write labels and values in sentence case: capitalize only the first word and proper nouns, kept as on the page.

Output JSON only:
{"in_scope": true, "place_type": "restaurant|cafe|museum|venue|shop|park|place", "facts": [{"key": "...", "label": "...", "value": "...", "source": "..."}]}`;

/** Stage 2 — runs every time the sender pauses typing. Small and fast. */
export const SELECT_PROMPT = `A person (the sender) is sharing link(s) to place(s) in a chat. You draft the details shown on a preview card so the receiver can decide (whether to go, which one, when, what to expect). The sender will review and edit the card before sending.

Inputs:
<messages> what the sender has written in this conversation, oldest first; the last one contains the link(s). These are the sender's words only.
<places> each place with an id and a list of facts (key, label, value). These are the ONLY facts you may use.
<now> current date, weekday and time for the sender.

Step 1. Work out from the sender's words: what the receiver needs to decide; the day/time mentioned (if any); what the sender has already handled (e.g. "I can pick you up" → getting there is handled, so skip address and parking; "I booked a table" → reservations handled).

Step 2. For each place choose up to 6 details, most important first. Always include these when the place has them: hours (for the day), price, type, address. Then add the 1–2 others that matter most for the decision. Skip what the sender already handled, except those four. If there are several places, use the SAME keys in the SAME order for every place, chosen to help compare them (e.g. cuisine, price, dietary, hours).

Step 3. Write each value in ≤ 8 words, plain facts, no opinions, no selling, no exclamation marks, in the language of the sender's messages. For "type", give the specific kind of place when the facts say it ("Middle Eastern restaurant", "Specialty coffee shop"), never a bare "Restaurant" when a cuisine or style is known. Hours are opening hours, never a plan or a booking time: give only the day the sender mentioned (today or tonight if none) and make the label "Open hours" plus that day: "Open hours tonight" → "5–10 PM", "Open hours tomorrow" → "8 AM–5 PM", "Open hours on Saturday" → "4:30–11 PM"; for a weekend or several days, "Open hours Sat · Sun" → "5–10 PM · Closed". If the place is closed that day, the label is just the day ("Sunday") and the value "Closed". For reservations the value is "Accepted", "Required" or "Walk-in only", never a sentence. Labels are 1–4 words. Use sentence case for every label and value: capitalize only the first word and proper nouns, kept exactly as given in <places>.

Step 4. "because": copy the exact words (verbatim substrings, case preserved) from the sender's messages that made this detail relevant. Use [] if nothing in the messages points to it.

Step 5. "suggestions": every other fact of that place that is not in "details", phrased the same way, most useful first. For a suggestion that you left out because of something the sender wrote, put those exact words in "because"; otherwise []. When a suggestion's label alone does not say what it is (a named thing from the page such as "The Factory" or "Cave"), add "about": a plain 3–6 word description. Leave "about" out for plain fields such as Rating, Address, Parking or Hours.

Step 6. "notice" (only with several places, and only when the sender names a day AND a time of day, like "Saturday at noon" or "tomorrow at 7"): check that time against each place's hours. If one or more places are closed then, write "headline" (≤ 8 words, the conflict only, e.g. "Neither is open at noon Saturday.") and "detail" (≤ 12 words, only what the detail rows do not already show, e.g. "Earliest: Hey Babe at 4:30 PM."). Never repeat hours that appear in a detail row. Leave "notice" out when every place is open then, when no time of day is named ("this weekend" alone is not a time), or when it would only restate the hours row.

Never invent facts. If a fact isn't in <places>, it doesn't exist.

Output JSON only:
{"notice": {"headline": "...", "detail": "..."}, "cards": [{"id": "<place id>", "details": [{"key": "...", "label": "...", "value": "...", "because": ["..."]}], "suggestions": [{"key": "...", "label": "...", "value": "...", "because": ["..."], "about": "..."}]}]}`;
