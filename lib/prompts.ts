// Fills the templates in prompts/*.md. The text logic mirrors the v4 artifact exactly (taxonomyBlock, peopleBlock,
// unitLine, the timestamp rule), so the model sees the same prompt it saw in the artifact.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

type TypeDef = { cls: string; src: string; label: string; def: string; cues: string; action: string; guide: string };
// Same file the page loads for labels, so prompt and UI always agree.
const TYPES = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'app', 'taxonomy.json'), 'utf8')).types as Record<string, TypeDef>;
const TYPE_ORDER = Object.keys(TYPES);

export const PROMPT_FILES = { intent: 'intent.md', card: 'card.md', add_detail: 'add-detail.md', page_knowledge: 'page-knowledge.md' } as const;
export type Task = keyof typeof PROMPT_FILES;
export const isTask = (t: string): t is Task => t in PROMPT_FILES;

const dir = () => path.join(process.cwd(), 'prompts');
function template(task: Task) {
  // Read on every call so an edited prompt takes effect without a rebuild; the version is the file's hash.
  const text = fs.readFileSync(path.join(dir(), PROMPT_FILES[task]), 'utf8');
  return { text, version: createHash('sha256').update(text).digest('hex').slice(0, 8) };
}

const q = (s: unknown) => String(s ?? '').split('"""').join("'''");
const fmt = (s: number) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function getT(url: string): number | null { try { const v = new URL(url).searchParams.get('t'); return v ? parseInt(v, 10) : null; } catch { return null; } }

function taxonomyBlock() {
  return TYPE_ORDER.map((c) => `- ${c} [${TYPES[c].cls}; ${TYPES[c].src}]: the sender wants the receiver to ${TYPES[c].def}. Cues: ${TYPES[c].cues}.`).join('\n');
}

// ShareCard (IRB v0.9): the receiver is a mock contact with no name; nothing about the sender is sent.
export type People = { receiver: { relationshipToSender: string; gender: string | null; lives: string | null; job: string | null } } | null;
function peopleBlock(p: People) {
  if (!p || !p.receiver) return '';
  const r = p.receiver;
  const receiver = { relationshipToSender: r.relationshipToSender ?? null, gender: r.gender || null, lives: r.lives || null, job: r.job || null };
  return `Receiver: ${JSON.stringify(receiver)}
Use the relationship, the receiver's location and job only to choose what is useful and how formal to be (for example how far it is from where the receiver lives, or a work framing for a colleague). Never state facts about the receiver or sender beyond these fields.`;
}

type Unit = { unitId: string; text: string; start?: number; end?: number; paragraphIndex?: number; itemType?: string };
function unitLine(u: Unit) {
  const where = u.start != null ? `${fmt(u.start)}-${fmt(u.end ?? u.start)}` : u.paragraphIndex != null ? `para ${u.paragraphIndex}` : (u.itemType || 'item');
  return `${u.unitId} | ${where} | ${String(u.text).replace(/\n/g, ' ')}`;
}

function fill(text: string, vars: Record<string, string>) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : `{{${k}}}`)).replace(/\n+$/, '');
}

export type Rendered = { prompt: string; file: string; version: string };

export function render(task: Task, input: any): Rendered {
  const t = template(task);
  const people = peopleBlock(input.people || null);
  const content = input.content || {};
  const units: Unit[] = Array.isArray(content.units) ? content.units : [];
  let vars: Record<string, string> = {};
  if (task === 'intent') {
    vars = { taxonomy: taxonomyBlock(), people, message: q(input.message), content_kind: String(content.kind ?? ''), content_title: String(content.title ?? '') };
  } else if (task === 'card') {
    const it = input.intent || {};
    const type = TYPES[it.primary] || TYPES.OTHER;
    const ts = content.sourceUrl ? getT(content.sourceUrl) : null;
    const prev = input.ctx?.previousTitle || content.metadata?.previousTitle;
    vars = {
      message: q(input.message || '(no message)'),
      intent_json: JSON.stringify({ primary: it.primary, secondary: it.secondary, intentLine: it.intentLine, slots: it.slots, confidence: it.confidence, editedBySender: !!it.editedBySender }),
      intent_primary: String(it.primary),
      guide: type.guide,
      secondary_guide: it.secondary && TYPES[it.secondary] ? 'Secondary act ' + it.secondary + ': ' + TYPES[it.secondary].guide : '',
      people,
      content_kind: String(content.kind ?? ''), content_title: String(content.title ?? ''),
      content_extra: (ts != null ? `; the sender's link points at ${fmt(ts)} (${ts}s)` : '') + (prev ? `; it replaces an earlier share titled "${prev}"` : ''),
      units: units.map(unitLine).join('\n'),
      timestamp_rule: ts != null ? "- The first group must include the unit that covers the sender's timestamp.\n" : '',
    };
  } else if (task === 'add_detail') {
    vars = {
      request: q(input.request), message: q(input.message || '(no message)'), intent_primary: input.intent || 'unknown', people,
      existing_json: JSON.stringify(input.existing || []),
      content_kind: String(content.kind ?? ''), content_title: String(content.title ?? ''),
      units: units.map(unitLine).join('\n') || '(the page could not be read)',
    };
  } else {
    vars = { url: String(input.url ?? ''), message: q(input.message || '(no message)') };
  }
  return { prompt: fill(t.text, vars), file: PROMPT_FILES[task], version: t.version };
}

export const TAXONOMY = TYPES;
