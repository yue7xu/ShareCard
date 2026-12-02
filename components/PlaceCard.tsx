'use client';

import { useState } from 'react';
import type { Header, Notice } from '@/lib/types';
import { IconChevronLeft, IconChevronRight, IconClock, IconX } from '@/components/icons';

export type Place = { id: string; url: string; header: Header; images: string[] };
/** One field across every place: `values[i]` belongs to `places[i]`, null when that place lacks it. */
export type CardRow = { key: string; label: string; values: (string | null)[] };

/** Rows read in the order decisions get made: time, then price, then the rest; the sender's notes last. */
export const rowRank = (key: string) => (key === 'hours' ? 0 : key === 'price' ? 1 : key.startsWith('own') ? 9 : 5);
export const isNote = (key: string) => key.startsWith('own');
/** Photos for a place; older cached places only carry `image`. */
export const imagesOf = (h: Header) => h.images ?? (h.image ? [h.image] : []);

/** "4.8 (335 reviews)" → score 4.8, count 335 */
function rating(value: string | null | undefined) {
  if (!value) return null;
  const m = value.match(/^(\d(?:\.\d)?)\s*\((\d[\d,]*)\s*reviews?\)$/i);
  return m ? { score: m[1], count: m[2] } : { score: value, count: null };
}

type Props = {
  places: Place[];
  rows: CardRow[];
  notice?: Notice;
  /** Draft mode: hover reveals remove; the value cells come from `renderValue`. */
  editable?: boolean;
  loading?: boolean;
  hoverKey?: string | null;
  onHoverRow?: (key: string | null) => void;
  renderValue?: (row: CardRow, i: number) => React.ReactNode;
  onRemove?: (key: string) => void;
};

/**
 * The one card: photo and name per place, rating under the name, a time-check notice,
 * fields (two columns of cells for one place, labelled rows across places), notes in a band.
 * Used for the draft, the sent bubble and the receiver.
 */
export function PlaceCard({ places, rows, notice, editable, loading, hoverKey, onHoverRow, renderValue, onRemove }: Props) {
  const [idx, setIdx] = useState<Record<string, number>>({});
  const n = places.length;
  const sorted = [...rows].sort((a, b) => rowRank(a.key) - rowRank(b.key));
  const ratingRow = sorted.find((r) => r.key === 'rating');
  const hasTypeRow = sorted.some((r) => r.key === 'type');
  const fields = sorted.filter((r) => r.key !== 'rating' && !isNote(r.key));
  const notes = sorted.filter((r) => isNote(r.key));

  const value = (r: CardRow, i: number) => (renderValue ? renderValue(r, i) : (r.values[i] ?? <span className="scmp-empty">Not listed</span>));
  const removeBtn = (r: CardRow) =>
    onRemove ? (
      <button type="button" className="act" title="Remove" aria-label={'Remove ' + r.label} onClick={() => onRemove(r.key)}>
        <IconX />
      </button>
    ) : null;
  const hoverProps = (key: string) => ({
    onMouseEnter: () => onHoverRow?.(key),
    onMouseLeave: () => onHoverRow?.(null)
  });
  const hov = (key: string) => (hoverKey === key ? ' hov' : '');
  // sent card: clicking anywhere opens the place; the address is plain text to select and copy
  const linkable = !editable;
  const open = (i: number) => window.open(places[i].url, '_blank', 'noopener');
  const linkProps = (i: number) =>
    linkable
      ? {
          role: 'link' as const,
          tabIndex: 0,
          onClick: () => open(i),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter') open(i);
          }
        }
      : {};
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const isAddr = (r: CardRow) => linkable && r.key === 'address';
  const addrClass = (r: CardRow) => (isAddr(r) ? ' pc-addr' : '');
  const addrHandlers = (r: CardRow) => (isAddr(r) ? { onClick: stop, onKeyDown: stop, onMouseDown: stop } : {});

  return (
    <div
      className={'pc ' + (n > 1 ? 'pc-cmp' : 'pc-one') + (editable ? ' editable' : '') + (linkable && n === 1 ? ' pc-link' : '')}
      style={{ '--n': n } as React.CSSProperties}
      aria-busy={loading}
      aria-label={linkable && n === 1 ? `Open ${places[0].header.title}` : undefined}
      {...(n === 1 ? linkProps(0) : {})}
    >
      <div className="pc-head">
        {places.map((p, i) => {
          const imgs = p.images;
          const k = Math.min(idx[p.id] ?? 0, Math.max(imgs.length - 1, 0));
          const go = (d: number) => setIdx((x) => ({ ...x, [p.id]: (k + d + imgs.length) % imgs.length }));
          const r = rating(ratingRow?.values[i]);
          const meta: React.ReactNode[] = [];
          if (p.header.kind && !hasTypeRow) meta.push(p.header.kind);
          if (r)
            meta.push(
              r.count ? (
                <>
                  ★ {r.score} · {r.count}
                  <span className="pc-reviews"> reviews</span>
                </>
              ) : (
                `★ ${r.score}`
              )
            );
          const name = (
            <>
              <div className="pc-name">{p.header.title}</div>
              {meta.length > 0 && (
                <div className="pc-meta">
                  {meta.map((m, j) => (
                    <span key={j}>
                      {j > 0 && ' · '}
                      {m}
                    </span>
                  ))}
                </div>
              )}
            </>
          );
          return (
            <div className={'pc-place' + (linkable && n > 1 ? ' pc-link' : '')} key={p.id} {...(n > 1 ? linkProps(i) : {})}>
              <div className="pc-photo" style={imgs[k] ? { backgroundImage: `url("${imgs[k]}")` } : undefined}>
                {imgs.length > 1 && (
                  <>
                    <button type="button" className="pc-arrow prev" aria-label={`Previous ${p.header.title} photo`} onClick={(e) => { e.stopPropagation(); go(-1); }}>
                      <IconChevronLeft />
                    </button>
                    <button type="button" className="pc-arrow next" aria-label={`Next ${p.header.title} photo`} onClick={(e) => { e.stopPropagation(); go(1); }}>
                      <IconChevronRight />
                    </button>
                    <div className="pc-dots" aria-hidden="true">
                      {imgs.map((_, j) => (
                        <span key={j} className={j === k ? 'on' : undefined} />
                      ))}
                    </div>
                  </>
                )}
              </div>
              {editable ? (
                <div className="pc-ph">{name}</div>
              ) : (
                <a className="pc-ph" href={p.url} target="_blank" rel="noreferrer" aria-label={`Open ${p.header.title}`} onClick={stop} tabIndex={-1}>
                  {name}
                </a>
              )}
            </div>
          );
        })}
      </div>

      {notice && (
        <div className="scmp-notice">
          <IconClock />
          <span>
            <b>{notice.headline}</b> {notice.detail}
          </span>
        </div>
      )}

      {n === 1 ? (
        <div className="pc-grid">
          {fields.map((r) => (
            <div key={r.key} className={'pc-cell' + hov(r.key) + addrClass(r)} {...hoverProps(r.key)} {...addrHandlers(r)}>
              <div className="key">{r.key === 'price' ? 'Price' : r.label}</div>
              <div className="pc-val">
                {value(r, 0)}
                {removeBtn(r)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="scmp-rows">
          {fields.map((r) => (
            <div key={r.key} className={'scmp-row' + hov(r.key)} {...hoverProps(r.key)}>
              <div className="pc-rowhead">
                <div className="key">{r.label}</div>
                {removeBtn(r)}
              </div>
              <div className="scmp-vals">
                {places.map((p, i) => (
                  <div
                    className={'pc-val' + (linkable && !isAddr(r) ? ' pc-link' : '') + addrClass(r)}
                    key={p.id}
                    {...(isAddr(r) ? addrHandlers(r) : linkProps(i))}
                  >
                    {value(r, i)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {notes.map((r) => {
        const i = Math.max(0, r.values.findIndex((v) => v != null));
        return (
          <div key={r.key} className={'scmp-note' + hov(r.key)} {...hoverProps(r.key)}>
            <span className="key">{r.label}</span>
            <span className="pc-val" style={{ flex: 1 }}>
              {value(r, i)}
              {removeBtn(r)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Build the shared row list from per-place sent rows. */
export function rowsOf(cards: { rows: { key: string; label: string; value: string }[] }[]): CardRow[] {
  const rows: CardRow[] = [];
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
  return rows;
}
