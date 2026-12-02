import type { Header, Notice } from '@/lib/types';
import { IconClock } from '@/components/icons';

export type SentCardData = { url: string; header: Header; rows: { key: string; label: string; value: string }[] };

/** Rows read in the order decisions get made: time, then price, then the rest; the sender's notes last. */
export const rowRank = (key: string) => (key === 'hours' ? 0 : key === 'price' ? 1 : key.startsWith('own') ? 9 : 5);

/** "4.8 (335 reviews)" → "★ 4.8 · 335 reviews" */
export function ratingLine(value: string) {
  const m = value.match(/^(\d(?:\.\d)?)\s*\((\d[\d,]*)\s*reviews?\)$/i);
  return m ? `★ ${m[1]} · ${m[2]} reviews` : `★ ${value}`;
}

export function SentCard({ card }: { card: SentCardData }) {
  return (
    <a className="scard" href={card.url} target="_blank" rel="noreferrer" aria-label={`Open ${card.header.title}`}>
      <div className="scard-img" style={card.header.image ? { backgroundImage: `url("${card.header.image}")` } : undefined} />
      <div className="scard-head">
        <div className="scard-title">{card.header.title}</div>
        <div className="scard-site">{card.header.site}</div>
      </div>
      {card.rows.length > 0 && (
        <div className="scard-rows">
          {card.rows.map((r, i) => (
            <div className="scard-row" key={i}>
              <div className="key">{r.label}</div>
              <div className="val">{r.value}</div>
            </div>
          ))}
        </div>
      )}
    </a>
  );
}

/** Two or more places side by side: photo and name per place, rating under the name, one labelled row per field, notes in a band at the bottom. */
export function SentCompare({ cards, notice }: { cards: SentCardData[]; notice?: Notice }) {
  const rows: { key: string; label: string; values: (string | null)[] }[] = [];
  cards.forEach((c, i) =>
    c.rows.forEach((r) => {
      let s = rows.find((x) => x.key === r.key);
      if (!s) {
        s = { key: r.key, label: r.label, values: cards.map(() => null) };
        rows.push(s);
      }
      s.values[i] = r.value;
    })
  );
  rows.sort((a, b) => rowRank(a.key) - rowRank(b.key));
  const rating = rows.find((r) => r.key === 'rating');
  const fields = rows.filter((r) => r.key !== 'rating' && !r.key.startsWith('own'));
  const notes = rows.filter((r) => r.key.startsWith('own'));
  const n = { '--n': cards.length } as React.CSSProperties;

  return (
    <div className="scmp">
      <div className="scmp-head" style={n}>
        {cards.map((c, i) => (
          <a key={i} className="scmp-place" href={c.url} target="_blank" rel="noreferrer" aria-label={`Open ${c.header.title}`}>
            <div className="scmp-img" style={c.header.image ? { backgroundImage: `url("${c.header.image}")` } : undefined} />
            <div className="scmp-ph">
              <div className="scmp-name">{c.header.title}</div>
              {rating?.values[i] && <div className="scmp-rating">{ratingLine(rating.values[i]!)}</div>}
            </div>
          </a>
        ))}
      </div>
      {notice && (
        <div className="scmp-notice">
          <IconClock />
          <span>
            <b>{notice.headline}</b> {notice.detail}
          </span>
        </div>
      )}
      <div className="scmp-rows">
        {fields.map((r) => (
          <div className="scmp-row" key={r.key}>
            <div className="key">{r.label}</div>
            <div className="scmp-vals" style={n}>
              {r.values.map((v, i) => (
                <div key={i}>{v ?? <span className="scmp-empty">Not listed</span>}</div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {notes.map((r) => (
        <div className="scmp-note" key={r.key}>
          <span className="key">{r.label}</span>
          <span>{r.values.find((v) => v != null)}</span>
        </div>
      ))}
    </div>
  );
}
