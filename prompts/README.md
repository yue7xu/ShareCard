# Prompts

Each file is one prompt template. The server (`lib/prompts.ts`) reads the file, replaces every `{{placeholder}}`, and sends the result to the Claude API as the user message. Text is copied from the IntentShare v4 artifact without changes.

| File | Task (`/api/ai/<task>`) | When it runs | Model tier "default" / "quick" |
|---|---|---|---|
| `intent.md` | `intent` | Card preview opens, message is edited ("Update card"), or the sender answers a clarifying question | `MODEL_INTENT` / `MODEL_QUICK` |
| `card.md` | `card` | Right after intent, and after every intent change, message edit, or pasted page text | `MODEL_CARD` / `MODEL_QUICK` |
| `add-detail.md` | `add_detail` | Sender types into "Add detail" and presses **Ask** | `MODEL_CARD` / `MODEL_QUICK` |
| `page-knowledge.md` | `page_knowledge` | The server couldn't open the link; the AI describes it from what it knows | `MODEL_CARD` / `MODEL_QUICK` |

The taxonomy used in `intent.md` and the per-type card guidance in `card.md` come from `public/app/taxonomy.json` (the same file the page uses for labels), so the two never drift apart.

## Placeholders

| Placeholder | Filled with |
|---|---|
| `{{taxonomy}}` | One line per type from `taxonomy.json`: code, Searle class, source, definition, cues |
| `{{people}}` | The receiver contact (the role the participant chose, gender only when the role implies one, neighborhood + city, work) and the rule on how to use them. Empty if no contact. Contacts have no names, and nothing about the participant (name, location) is sent. |
| `{{message}}` | The sender's message (`"""` inside it is replaced by `'''`) |
| `{{content_kind}}`, `{{content_title}}` | From the content being shared |
| `{{content_extra}}` | `; the sender's link points at m:ss (Ns)` when the URL has `t=`, and `; it replaces an earlier share titled "…"` for corrections |
| `{{units}}` | `id \| position \| text`, one line per content unit (position = `m:ss-m:ss`, `para N`, or the item type) |
| `{{timestamp_rule}}` | The extra rule "The first group must include the unit that covers the sender's timestamp." when the URL has `t=`; otherwise empty |
| `{{intent_json}}`, `{{intent_primary}}`, `{{guide}}`, `{{secondary_guide}}` | The current intent and the card guidance for its type (and the secondary type, if any) |
| `{{request}}`, `{{existing_json}}` | Add detail: what the sender asked for, and the labels already on the card |
| `{{url}}` | Page knowledge: the link |

## Changing a prompt

Edit the `.md` file and restart the server. Each saved AI call stores `prompt_version` (the first 8 characters of the SHA-256 of the template file), so data from before and after a change can be told apart.
