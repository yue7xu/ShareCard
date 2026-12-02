import type { Header } from '@/lib/types';

export type SentCardData = {
  url: string;
  header: Header;
  rows: { key: string; label: string; value: string }[];
  /** Photos the sender put on the card, in order. */
  images?: string[];
};

/** Plain link preview for a link that is not a place. */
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
