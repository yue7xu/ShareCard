// Stand-in AI used when no ANTHROPIC_API_KEY is set: deterministic, rule-based, good enough to click through
// every screen and test the data pipeline. Every mock call is still saved in ai_calls with model = "mock".
import type { Task } from './prompts';

const CUES: [RegExp, string][] = [
  [/\b(let'?s|wanna|want to (go|see|eat)|we could|we should go)\b/i, 'PROPOSE·activity'],
  [/\b(reminder|don'?t forget|deadline|closes)\b/i, 'REMIND·information'],
  [/\b(wrong one|correction|new version|ignore the last)\b/i, 'AMEND·information'],
  [/\b(happy birthday|happy new year|good morning)\b/i, 'GREET'],
  [/\b(officially|it'?s decided|from now on)\b/i, 'DECLARE'],
  [/\b(thanks|thank you|sorry|congrats)\b/i, 'EXPRESS·attitude'],
  [/\b(i'?ll|i can|let me)\b/i, 'COMMIT·activity'],
  [/\b(can'?t make it|i'?ll pass|skip)\b/i, 'REFUSE·activity'],
  [/\?|what do you think|thoughts/i, 'REQUEST·opinion'],
  [/\b(you should|please|remember to)\b/i, 'REQUEST·activity'],
  [/\b(so good|recommend|try)\b/i, 'SUGGEST·activity'],
  [/\b(right|agree|exactly)\b/i, 'DELIVER·opinion'],
  [/\b(fyi|heads up|saw this)\b/i, 'DELIVER·information'],
  [/\b(lol|haha)\b|😭|😂/i, 'EXPRESS·reaction'],
];

function intent(input: any) {
  const msg = String(input.message || '');
  let primary = 'OTHER', quote = '';
  for (const [re, code] of CUES) { const m = msg.match(re); if (m) { primary = code; quote = m[0]; break; } }
  return {
    primary, secondary: null, searleClass: 'none',
    evidence: quote ? [{ quote, cue: 'keyword (mock)' }] : [],
    indirect: false, intentLine: msg ? 'The sender wants the receiver to look at this.' : '',
    slots: { what: null, when: null, who: null }, confidence: primary === 'OTHER' ? 'low' : 'medium',
    missingSlots: [], alternatives: [], isShare: true,
  };
}

function card(input: any) {
  const units: any[] = input.content?.units || [];
  const kind = input.content?.kind;
  const experiential = kind === 'music' || /lol|haha|ending/i.test(String(input.message || ''));
  const pick = units.slice(0, Math.min(2, units.length));
  return {
    anchors: pick.length ? [{ unitIds: pick.map((u) => u.unitId), label: 'Most relevant part', why: 'First units (mock AI)' }] : [],
    summary: experiential ? '' : (pick[0]?.text || '').slice(0, 160),
    fallback: !pick.length, gapQuestion: null,
    replyOptions: input.intent?.primary === 'REQUEST·opinion' ? ['Sounds good', "Let's talk", 'Not sure'] : [],
    discussPrompt: null, contentNature: experiential ? 'experiential' : 'decision', natureWhy: 'mock',
    fields: experiential ? [] : units.slice(0, 4).map((u) => ({ kind: 'key_point', label: String(u.text).split(/[.:]/)[0].slice(0, 48), group: '' })),
    teaser: experiential ? 'A short clip (mock)' : '',
  };
}

function addDetail(input: any) {
  const req = String(input.request || '').toLowerCase();
  const hit = (input.content?.units || []).find((u: any) => req.split(/\W+/).some((w: string) => w.length > 3 && String(u.text).toLowerCase().includes(w)));
  return hit ? { fields: [{ kind: 'other', label: String(hit.text).slice(0, 60) }], note: '' } : { fields: [], note: 'The page does not say that (mock AI).' };
}

export function mock(task: Task, input: any) {
  if (task === 'intent') return intent(input);
  if (task === 'card') return card(input);
  if (task === 'add_detail') return addDetail(input);
  return { recognized: false, kind: 'article', title: '', units: [] };
}
