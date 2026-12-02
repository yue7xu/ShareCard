/** Sentence-case helpers for card labels and values (fix 7). */

const KEEP = new Set([
  'I', 'AM', 'PM',
  'Mon', 'Tue', 'Tues', 'Wed', 'Thu', 'Thur', 'Thurs', 'Fri', 'Sat', 'Sun',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Oct', 'Nov', 'Dec',
  'January', 'February', 'March', 'April', 'June', 'July', 'August', 'September', 'October', 'November', 'December'
]);

const wordsOf = (s: string) =>
  s
    .split(/[\s,;:·/()]+/)
    .map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''))
    .filter(Boolean);

/** Words that keep their capitals: the place name, its address, and capitalized words that sit mid-value in the source facts. */
export function properNouns(title: string, facts: { key: string; value: string }[]): Set<string> {
  const set = new Set<string>();
  wordsOf(title).forEach((w) => set.add(w));
  facts.forEach((f) => {
    wordsOf(f.value).forEach((w, i) => {
      if ((i > 0 || f.key === 'address') && /^[A-Z]/.test(w)) set.add(w);
    });
  });
  return set;
}

/** After the first word of a sentence or segment, lowercase plain Capitalized words unless they are proper nouns. */
export function sentenceCase(s: string, proper: Set<string>): string {
  let start = true;
  return s
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok || /^\s+$/.test(tok)) return tok;
      const m = tok.match(/^([^A-Za-z0-9]*)([A-Za-z0-9][^\s]*?)([^A-Za-z0-9]*)$/);
      const core = m ? m[2] : tok;
      let out = tok;
      if (!start && /^[A-Z][a-z]+$/.test(core) && !proper.has(core) && !KEEP.has(core)) {
        out = (m ? m[1] : '') + core[0].toLowerCase() + core.slice(1) + (m ? m[3] : '');
      }
      start = /[.;:!?·]$/.test(tok) || tok === '·' || tok === '—' || tok === '–' || tok === '-';
      return out;
    })
    .join('');
}
