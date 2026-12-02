'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CardResponse, Detail, DraftCard } from '@/lib/types';
import { SentCard, type SentCardData } from '@/components/SentCard';
import { PlaceCard, imagesOf, rowRank, rowsOf, type CardRow, type Place } from '@/components/PlaceCard';
import type { Notice } from '@/lib/types';
import { IconChevronRight, IconPencil, IconPlus, IconRestore, IconSearch, IconUp, IconX } from '@/components/icons';

const CONTACTS = ['Aunt', 'Friend', 'Judy'] as const;
type Contact = (typeof CONTACTS)[number];
const DEV_THREADS_KEY = 'sc2_dev_threads';
type Msg = { from: 'me' | 'them'; text: string; cards: SentCardData[]; group?: number; notice?: Notice; at: number };

/** Opening messages every thread starts with. `at: 0` keeps them outside the intent window, so only what the sender types now shapes the card. */
const seed = (from: Msg['from'], text: string): Msg => ({ from, text, cards: [], at: 0 });
const SEED_THREADS: Record<Contact, Msg[]> = {
  Aunt: [
    seed('me', 'let me know when you arrive.'),
    seed('them', 'I just landed.'),
    seed('them', "can you find a restaurant near my hotel and your school? can't wait to chat with you.")
  ],
  Friend: [seed('them', 'Such a busy semester. Do you want to meet sometime this week to catch up?'), seed('me', 'yessssss. We can find a restaurant near campus tmrw.')],
  Judy: [seed('me', 'thank you for sharing so much personal experience.')]
};
type Own = { key: string; label: string; value: string };
type Row = Detail & { ek: string; edited: boolean; own?: boolean };
type Cell = { ek: string; value: string; edited: boolean; own?: boolean };
type SharedRow = { key: string; label: string; because: string[]; own: boolean; cells: (Cell | null)[] };
type Chip = Detail & { cards: string[] };

const URL_RE = /https?:\/\/[^\s]+/g;
const urlsOf = (t: string) => (t.match(URL_RE) || []).map((u) => u.replace(/[?.,!)]+$/, ''));
const INTENT_WINDOW_MS = 3 * 60 * 1000;
/** How long the sender must pause before the card regenerates. A sentence end (. ! ?) or leaving the field fires at once. */
const CARD_DEBOUNCE_MS = 1500;
const SENTENCE_END = /[.!?]$/;
/** Cache key text: lowercased, links and end punctuation dropped, spaces collapsed. */
const normalize = (t: string) =>
  t.toLowerCase().replace(URL_RE, '').replace(/\s+/g, ' ').replace(/[\s.!?,;:…]+$/, '').trim();

function cleanText(t: string) {
  return t
    .replace(/https?:\/\/[^\s]*?([?.,!)]*)(?=\s|$)/g, '$1')
    .replace(/\s+([?.!,])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function Highlighted({ text, phrases }: { text: string; phrases: string[] }) {
  const ranges: [number, number][] = [];
  phrases.filter(Boolean).forEach((p) => {
    let i = text.indexOf(p);
    while (i >= 0) {
      ranges.push([i, i + p.length]);
      i = text.indexOf(p, i + p.length);
    }
  });
  ranges.sort((a, b) => a[0] - b[0]);
  const out: React.ReactNode[] = [];
  let last = 0;
  ranges.forEach(([s, e], k) => {
    if (s < last) return;
    if (s > last) out.push(text.slice(last, s));
    out.push(<mark key={k}>{text.slice(s, e)}</mark>);
    last = e;
  });
  out.push(text.slice(last) + ' ');
  return <>{out}</>;
}

export default function Page() {
  const [code, setCode] = useState('');
  const [session, setSession] = useState<string | null>(null);
  const [mod, setMod] = useState(false);
  const [dev, setDev] = useState(false);
  const [contact, setContact] = useState<Contact>('Aunt');
  const [threads, setThreads] = useState<Record<Contact, Msg[]>>(SEED_THREADS);
  const [texts, setTexts] = useState<Record<Contact, string>>({ Aunt: '', Friend: '', Judy: '' });
  const [resp, setResp] = useState<CardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [removed, setRemoved] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [addedSug, setAddedSug] = useState<string[]>([]);
  const [own, setOwn] = useState<Own[]>([]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [tip, setTip] = useState<{ key: string; about?: string; value: string; left: number; top: number } | null>(null);
  const [addsMore, setAddsMore] = useState(false);
  const [picks, setPicks] = useState<Record<string, number[]>>({});
  const [photoTab, setPhotoTab] = useState(0);
  const [linkOnly, setLinkOnly] = useState(false);
  const [editing, setEditing] = useState<{ ek: string; value: string; also?: string[] } | null>(null);
  const [hover, setHover] = useState<{ key: string; because: string[] } | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [view, setView] = useState<'sender' | 'receiver'>('sender');
  const [reply, setReply] = useState('');

  const text = texts[contact];
  const urls = useMemo(() => urlsOf(text), [text]);
  const urlsKey = urls.join(' ');
  const seq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const threadEnd = useRef<HTMLDivElement | null>(null);
  const addsRef = useRef<HTMLDivElement | null>(null);
  const cardCache = useRef(new Map<string, CardResponse>());
  const pending = useRef<{ t: ReturnType<typeof setTimeout>; run: () => void } | null>(null);
  const hasCard = useRef(false);

  // ---------- session ----------
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setMod(q.get('mod') === '1');
    const p = q.get('p');
    if (q.get('dev') === '1') startDev();
    else if (p) start(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Developer mode: skip the participant code, show the moderator bar, write nothing to the database.
   *  Threads live in localStorage so a scenario's chat history survives a reload. */
  function startDev() {
    setDev(true);
    setMod(true);
    setCode('DEV');
    setSession('dev');
    try {
      const saved = JSON.parse(localStorage.getItem(DEV_THREADS_KEY) ?? 'null');
      if (saved && CONTACTS.every((c) => Array.isArray(saved[c]))) setThreads(saved);
    } catch {
      /* ignore a corrupt store */
    }
  }

  useEffect(() => {
    if (!dev) return;
    localStorage.setItem(DEV_THREADS_KEY, JSON.stringify(threads));
  }, [dev, threads]);

  function clearChats() {
    setThreads(SEED_THREADS);
    setReply('');
  }

  async function start(c: string) {
    const r = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) });
    const j = await r.json();
    setCode(c);
    setSession(j.id);
  }

  const log = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      if (!session || dev) return;
      fetch('/api/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: session, type, contact, payload })
      }).catch(() => {});
    },
    [session, contact, dev]
  );

  // ---------- draft lifecycle ----------
  const resetDraft = useCallback(() => {
    setResp(null);
    hasCard.current = false;
    setRemoved([]);
    setEdits({});
    setAddedSug([]);
    setOwn([]);
    setNoteText('');
    setNoteOpen(false);
    setTip(null);
    setPicks({});
    setPhotoTab(0);
    setLinkOnly(false);
    setEditing(null);
    setHover(null);
    setShowRemoved(false);
  }, []);

  // new set of links → start over
  useEffect(() => {
    resetDraft();
  }, [urlsKey, contact, resetDraft]);

  // regenerate only once the sender has paused (or ended a sentence); the first card for a link comes at once
  useEffect(() => {
    if (!urls.length) {
      setLoading(false);
      return;
    }
    const id = ++seq.current;
    const run = async () => {
      pending.current = null;
      setLoading(true);
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const recent = threads[contact]
        .filter((m) => m.from === 'me' && Date.now() - m.at < INTENT_WINDOW_MS)
        .map((m) => m.text);
      const messages = recent.concat([text]);
      // same words + same links in this session → the same card, without another model call
      const cacheKey = messages.map(normalize).join('\n') + '|' + [...urls].sort().join(' ');
      const hit = cardCache.current.get(cacheKey);
      const t0 = Date.now();
      try {
        let j: CardResponse;
        if (hit) j = hit;
        else {
          const r = await fetch('/api/card', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages }),
            signal: ctrl.signal
          });
          j = await r.json();
          if (!j.error) cardCache.current.set(cacheKey, j);
        }
        if (id !== seq.current) return;
        // on a cache hit the moderator bar shows the lookup time, not the stored model time
        setResp(hit ? { ...j, ms: Date.now() - t0 } : j);
        hasCard.current = j.cards.length > 0;
        setPicks((prev) => {
          const next = { ...prev };
          j.cards.forEach((c) => {
            if (!next[c.id]) next[c.id] = imagesOf(c.header).slice(0, j.cards.length > 1 ? 2 : 3).map((_, i) => i);
          });
          return next;
        });
        setLoading(false);
        if (j.error) log('card_error', { error: j.error, messages });
        log('card_shown', {
          messages,
          ms: hit ? Date.now() - t0 : j.ms,
          cache_hit: !!hit,
          ...(j.notice ? { notice: j.notice } : {}),
          cards: j.cards.map((c) => ({ title: c.header.title, details: c.details, suggestions: c.suggestions.map((s) => s.key) })),
          links: j.links.map((l) => l.url)
        });
      } catch {
        if (id === seq.current) setLoading(false);
      }
    };
    const delay = !hasCard.current || SENTENCE_END.test(text) ? 0 : CARD_DEBOUNCE_MS;
    const t = setTimeout(run, delay);
    pending.current = { t, run };
    return () => {
      clearTimeout(t);
      if (pending.current?.t === t) pending.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, contact]);

  /** Focus left the message: don't wait out the pause. */
  const fireNow = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.t);
    p.run();
  }, []);

  useEffect(() => {
    threadEnd.current?.scrollIntoView({ block: 'end' });
  }, [threads, contact, view]);

  // ---------- derived card ----------
  const cards: DraftCard[] = resp?.cards ?? [];
  const isMulti = cards.length > 1;

  const rowsFor = useCallback(
    (c: DraftCard): Row[] => {
      const keys = new Set<string>();
      const rows: Row[] = [];
      const push = (d: Detail, isOwn = false) => {
        if (removed.includes(d.key) || keys.has(d.key)) return;
        keys.add(d.key);
        const ek = c.id + '|' + d.key;
        const edited = ek in edits;
        rows.push({ ...d, value: edited ? edits[ek] : d.value, ek, edited, own: isOwn });
      };
      c.details.forEach((d) => push(d));
      addedSug.forEach((k) => {
        const s = c.suggestions.find((x) => x.key === k) || c.details.find((x) => x.key === k);
        if (s) push(s);
      });
      own.forEach((o) => push({ ...o, because: [] }, true));
      return rows;
    },
    [removed, edits, addedSug, own]
  );

  const perCard = cards.map((c) => rowsFor(c));
  const shownKeys = new Set(perCard.flat().map((r) => r.key));
  // one shared row list: the field once, one cell per place (null when that place lacks it)
  const sharedRows: SharedRow[] = [];
  perCard.forEach((rows, i) =>
    rows.forEach((r) => {
      let s = sharedRows.find((x) => x.key === r.key);
      if (!s) {
        s = { key: r.key, label: r.label, because: [], own: !!r.own, cells: cards.map(() => null) };
        sharedRows.push(s);
      }
      const row = s;
      row.cells[i] = { ek: r.ek, value: r.value, edited: r.edited, own: r.own };
      r.because.forEach((b) => {
        if (!row.because.includes(b)) row.because.push(b);
      });
    })
  );
  sharedRows.sort((a, b) => rowRank(a.key) - rowRank(b.key));
  const notice = resp?.notice;
  const sharedMap = new Map(sharedRows.map((s) => [s.key, s]));
  const draftRows: CardRow[] = sharedRows.map((s) => ({ key: s.key, label: s.label, values: s.cells.map((c) => c?.value ?? null) }));
  const picksOf = (c: DraftCard) => (picks[c.id] ?? []).map((i) => imagesOf(c.header)[i]).filter(Boolean);
  const draftPlaces: Place[] = cards.map((c) => ({ id: c.id, url: c.url, header: c.header, images: picksOf(c) }));
  const tabCard: DraftCard | undefined = cards[Math.min(photoTab, Math.max(cards.length - 1, 0))];
  const thumb = (src: string) => (src.startsWith('/api/photo') ? src + '&w=240' : src);
  const chips: Chip[] = [];
  cards.forEach((c) =>
    c.suggestions.forEach((s) => {
      if (shownKeys.has(s.key) || removed.includes(s.key)) return;
      const x = chips.find((y) => y.key === s.key);
      if (x) x.cards.push(c.id);
      else chips.push({ ...s, cards: [c.id] });
    })
  );
  const placeNames = (ids: string[]) => ids.map((id) => cards.find((c) => c.id === id)?.header.title ?? id).join(', ');
  const removedList = removed.map((k) => {
    const o = own.find((x) => x.key === k);
    if (o) return { key: k, label: o.label, value: o.value };
    for (const c of cards) {
      const d = c.details.find((x) => x.key === k) || c.suggestions.find((x) => x.key === k);
      if (d) return { key: k, label: d.label, value: edits[c.id + '|' + k] ?? d.value };
    }
    return { key: k, label: k, value: '' };
  });

  const showDraft = urls.length > 0 && cards.length > 0 && !linkOnly;
  const showSkeleton = urls.length > 0 && loading && cards.length === 0 && !linkOnly;
  const stdLinks: CardResponse['links'] = urls.length
    ? linkOnly
      ? (cards.map((c) => ({ id: c.id, url: c.url, header: c.header })) as CardResponse['links']).concat(resp?.links ?? [])
      : resp?.links ?? []
    : [];

  // ---------- actions ----------
  function remove(k: string) {
    setRemoved((r) => [...r, k]);
    setEditing(null);
    setHover(null);
    log('remove', { key: k });
  }
  function restore(k: string) {
    setRemoved((r) => r.filter((x) => x !== k));
    log('restore', { key: k });
  }
  function saveEdit() {
    if (!editing) return;
    const v = editing.value.trim();
    if (v) {
      const eks = [editing.ek, ...(editing.also ?? [])];
      setEdits((e) => {
        const n = { ...e };
        eks.forEach((k) => (n[k] = v));
        return n;
      });
      log('edit', { ek: editing.ek, value: v });
    }
    setEditing(null);
  }
  function restoreEdit(ek: string, also: string[] = []) {
    setEdits((e) => {
      const n = { ...e };
      [ek, ...also].forEach((k) => delete n[k]);
      return n;
    });
    log('restore_edit', { ek });
  }
  function addSuggestion(d: Chip) {
    setAddedSug((a) => [...a, d.key]);
    setHover(null);
    log('add_suggestion', { key: d.key, value: d.value, ...(isMulti ? { cards: d.cards } : {}) });
  }
  function togglePhoto(cardId: string, i: number) {
    const cur = picks[cardId] ?? [];
    const on = !cur.includes(i);
    setPicks((p) => ({ ...p, [cardId]: on ? [...cur, i] : cur.filter((x) => x !== i) }));
    log('photo_pick', { card: cardId, index: i, on });
  }
  function addOwn() {
    const v = noteText.trim();
    if (!v) return;
    const o: Own = { key: 'own' + Date.now(), label: 'Note', value: v };
    setOwn((x) => [...x, o]);
    setNoteText('');
    setNoteOpen(false);
    log('add_own', { label: o.label, value: o.value });
  }

  // chip strip: one line; show the fade + next button only while more chips are off to the right
  const updateAdds = useCallback(() => {
    const el = addsRef.current;
    setAddsMore(!!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);
  useEffect(() => {
    updateAdds();
    const el = addsRef.current;
    if (!el) return;
    const ro = new ResizeObserver(updateAdds);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateAdds, chips.length, noteOpen, showDraft]);

  function showChip(s: Chip, el: HTMLElement) {
    setHover({ key: 'chip:' + s.key, because: s.because });
    const wrap = el.closest('.adds-wrap');
    if (!wrap) return;
    const r = el.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    setTip({ key: s.key, about: s.about, value: s.value, left: Math.max(0, r.left - w.left), top: r.top - w.top });
  }
  function hideChip() {
    setHover(null);
    setTip(null);
  }

  function send() {
    const raw = text.trim();
    if (!raw) return;
    let sent: SentCardData[] = [];
    if (urls.length) {
      if (showDraft) {
        sent = cards.map((c) => ({ url: c.url, header: c.header, rows: rowsFor(c).map((r) => ({ key: r.key, label: r.label, value: r.value })), images: picksOf(c) }));
        sent = sent.concat((resp?.links ?? []).filter((l) => l.header).map((l) => ({ url: l.url, header: l.header!, rows: [] })));
      } else {
        sent = stdLinks.filter((l) => l.header).map((l) => ({ url: l.url, header: l.header!, rows: [] }));
      }
    }
    const shown = cleanText(raw);
    const plainLinkOnly = urls.length > 0 && sent.length === 0;
    const sentNotice = showDraft && isMulti ? notice : undefined;
    const msg: Msg = { from: 'me', text: plainLinkOnly ? raw : shown, cards: sent, group: showDraft ? cards.length : 0, notice: sentNotice, at: Date.now() };
    setThreads((t) => ({ ...t, [contact]: [...t[contact], msg] }));
    setTexts((t) => ({ ...t, [contact]: '' }));
    log('send', {
      text: raw,
      link_only: linkOnly,
      card_shown: showDraft,
      cards: sent,
      removed,
      edits,
      added_suggestions: addedSug,
      own,
      ...(sentNotice ? { notice: sentNotice } : {})
    });
    abortRef.current?.abort();
    seq.current++;
    resetDraft();
  }

  /** Developer mode: the receiver replies as the contact. Not logged; Stage 2 reads only the sender's messages. */
  function sendReply() {
    const raw = reply.trim();
    if (!raw) return;
    const msg: Msg = { from: 'them', text: raw, cards: [], at: Date.now() };
    setThreads((t) => ({ ...t, [contact]: [...t[contact], msg] }));
    setReply('');
  }

  /** Fields every card carries: the sender can drop them, not rewrite them. */
  const LOCKED = new Set(['hours', 'price', 'type', 'address']);
  const renderCell = (cell: Cell, s: SharedRow, place: string, also: string[] = [], locked = false) =>
    locked ? (
      <div className={'val' + (cell.own ? ' note' : '')}>{cell.value}</div>
    ) : editing?.ek === cell.ek ? (
      <input
        className="editin"
        autoFocus
        aria-label={`Edit ${s.label} for ${place}`}
        value={editing.value}
        onChange={(e) => setEditing({ ek: cell.ek, value: e.target.value, also })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            saveEdit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setEditing(null);
          }
        }}
        onBlur={saveEdit}
      />
    ) : (
      <>
        <div className={'val' + (cell.own ? ' note' : '')}>{cell.value}</div>
        {cell.edited && (
          <button className="act" title="Restore original" aria-label={`Restore ${s.label} for ${place}`} onClick={() => restoreEdit(cell.ek, also)}>
            <IconRestore />
          </button>
        )}
        <button className="act" title="Edit" aria-label={`Edit ${s.label} for ${place}`} onClick={() => setEditing({ ek: cell.ek, value: cell.value, also })}>
          <IconPencil />
        </button>
      </>
    );

  const renderDraftValue = (row: CardRow, i: number) => {
    const s = sharedMap.get(row.key);
    const cell = s?.cells[i];
    if (!s || !cell) return <span className="scmp-empty">Not listed</span>;
    const eks = s.cells.filter((c): c is Cell => !!c).map((c) => c.ek);
    return renderCell(cell, s, cards[i]?.header.title ?? '', s.own ? eks.filter((x) => x !== cell.ek) : [], LOCKED.has(row.key));
  };

  // ---------- render ----------
  if (!session) {
    return (
      <div className="page" style={{ justifyContent: 'center' }}>
        <form
          className="gate"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) start(code.trim());
          }}
        >
          <h1>Welcome</h1>
          <label htmlFor="code" style={{ fontSize: 13, color: 'var(--secondary)' }}>
            Participant code
          </label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus placeholder="e.g. P07" />
          <button className="primary" type="submit" disabled={!code.trim()}>
            Continue
          </button>
          <button className="textbtn" type="button" onClick={startDev}>
            Developer mode
          </button>
        </form>
      </div>
    );
  }

  const isSender = view === 'sender';
  const thread = threads[contact];

  return (
    <div className="page">
      {mod && (
        <div className="modbar">
          <span style={{ fontWeight: 600, color: '#3a3a3c' }}>{code}</span>
          {dev && <span>not logged</span>}
          {dev && (
            <button className="textbtn muted" onClick={clearChats}>
              Clear chats
            </button>
          )}
          {resp && <span>{(resp.ms / 1000).toFixed(1)} s</span>}
          <div style={{ flex: 1 }} />
          <div className="seg">
            <button className="segbtn" aria-pressed={isSender} onClick={() => setView('sender')}>
              Sender
            </button>
            <button className="segbtn" aria-pressed={!isSender} onClick={() => setView('receiver')}>
              {contact} sees
            </button>
          </div>
        </div>
      )}
      <div className="window" style={mod ? undefined : { marginTop: 16 }}>
        <nav className="side" aria-label="Conversations">
          <div className="lights" aria-hidden="true">
            <span style={{ background: '#ff5f57' }} />
            <span style={{ background: '#febc2e' }} />
            <span style={{ background: '#28c840' }} />
          </div>
          <h1>Messages</h1>
          <div style={{ margin: '0 12px 10px', padding: '6px 10px', borderRadius: 8, background: '#e3e3e8', fontSize: 13, color: 'var(--secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <IconSearch />
            <span>Search</span>
          </div>
          {(isSender ? CONTACTS : (['Sam'] as const)).map((c) => {
            const last = isSender ? threads[c as Contact].slice(-1)[0] : undefined;
            const current = isSender ? c === contact : true;
            return (
              <button
                key={c}
                className="contact"
                aria-current={current}
                onClick={() => {
                  if (!isSender || c === contact) return;
                  setContact(c as Contact);
                  log('switch_contact', { to: c });
                }}
              >
                <div className="avatar">{c[0]}</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{c}</div>
                  <div className="sub">{last ? last.text || 'Link' : ' '}</div>
                </div>
              </button>
            );
          })}
        </nav>

        <main className="convo">
          <div className="convo-head">
            <div className="avatar">{isSender ? contact[0] : 'S'}</div>
            <div>{isSender ? contact : 'Sam'}</div>
          </div>

          <div className="thread" aria-live="polite">
            {thread.length === 0 && <div className="empty">No messages yet</div>}
            {thread.map((m, i) => {
              const out = isSender ? m.from === 'me' : m.from !== 'me';
              return (
                <div key={i} className={'msg ' + (out ? 'out' : 'in')}>
                  {m.text && <div className="bubble">{m.text}</div>}
                  {(m.group ?? 0) >= 1 && (
                    <PlaceCard
                      places={m.cards.slice(0, m.group).map((c) => ({ id: c.url, url: c.url, header: c.header, images: c.images ?? imagesOf(c.header).slice(0, 1) }))}
                      rows={rowsOf(m.cards.slice(0, m.group))}
                      notice={m.notice}
                    />
                  )}
                  {m.cards.slice((m.group ?? 0) >= 1 ? m.group : 0).map((c, j) => (
                    <SentCard key={j} card={c} />
                  ))}
                </div>
              );
            })}
            <div ref={threadEnd} />
          </div>

          {isSender ? (
            <div className="composer-wrap">
              <div className="composer">
                {showSkeleton && (
                  <div className="draft" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="status" role="status">
                      <span className="spin" aria-hidden="true" />
                      Reading the page…
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <div className="skel" style={{ width: 40, height: 40, borderRadius: 8 }} />
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div className="skel" style={{ width: '45%' }} />
                        <div className="skel" style={{ width: '25%', height: 10 }} />
                      </div>
                    </div>
                    <div className="skel" style={{ width: '70%' }} />
                    <div className="skel" style={{ width: '55%' }} />
                    <div className="skel" style={{ width: '62%' }} />
                  </div>
                )}

                {showDraft && (
                  <div className="draft v2">
                    <PlaceCard
                      editable
                      loading={loading}
                      places={draftPlaces}
                      rows={draftRows}
                      notice={notice}
                      hoverKey={hover?.key ?? null}
                      onHoverRow={(k) => setHover(k ? { key: k, because: sharedMap.get(k)?.because ?? [] } : null)}
                      renderValue={renderDraftValue}
                      onRemove={remove}
                    />
                    <div className="pane">
                      <div className="pane-head">
                        <span className="pane-title">Photos</span>
                        {loading ? (
                          <div className="status" role="status">
                            <span className="spin" aria-hidden="true" />
                            Updating…
                          </div>
                        ) : (
                          <span className="pane-sub">{(tabCard ? picks[tabCard.id] ?? [] : []).length} on card</span>
                        )}
                      </div>
                      {isMulti && (
                        <div className="seg pane-seg" role="group" aria-label="Photos for" style={{ '--n': cards.length } as React.CSSProperties}>
                          {cards.map((c, i) => (
                            <button key={c.id} className="segbtn" aria-pressed={photoTab === i} onClick={() => setPhotoTab(i)}>
                              {c.header.title}
                            </button>
                          ))}
                        </div>
                      )}
                      {tabCard && imagesOf(tabCard.header).length > 0 && (
                        <div className="thumbs">
                          {imagesOf(tabCard.header).map((src, i) => {
                            const pos = (picks[tabCard.id] ?? []).indexOf(i);
                            return (
                              <button
                                key={i}
                                type="button"
                                className={'thumb-pick' + (pos >= 0 ? ' on' : '')}
                                aria-pressed={pos >= 0}
                                aria-label={`${tabCard.header.title} photo ${i + 1}${pos >= 0 ? ', on card' : ''}`}
                                onClick={() => togglePhoto(tabCard.id, i)}
                              >
                                <img src={thumb(src)} alt="" />
                                {pos >= 0 && <span className="order">{pos + 1}</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    <div className="adds-wrap">
                      <div className={'adds' + (addsMore ? ' more' : '')} ref={addsRef} onScroll={updateAdds}>
                        {chips.slice(0, 5).map((s) => (
                          <button
                            key={s.key}
                            className="chip"
                            aria-label={'Add ' + s.label}
                            aria-describedby={tip?.key === s.key ? 'chip-tip' : undefined}
                            onClick={() => addSuggestion(s)}
                            onMouseEnter={(e) => showChip(s, e.currentTarget)}
                            onMouseLeave={hideChip}
                            onFocus={(e) => showChip(s, e.currentTarget)}
                            onBlur={hideChip}
                          >
                            <IconPlus />
                            {s.label}
                            {isMulti && s.cards.length < cards.length && <span className="chip-place">· {placeNames(s.cards)}</span>}
                          </button>
                        ))}
                        {noteOpen ? (
                          <div className="notegroup">
                            <label htmlFor="note-in">Note</label>
                            <input
                              id="note-in"
                              className="notein"
                              autoFocus
                              value={noteText}
                              onChange={(e) => setNoteText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addOwn();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setNoteOpen(false);
                                }
                              }}
                            />
                            <button className="add" onClick={addOwn}>
                              Add
                            </button>
                          </div>
                        ) : (
                          <button className="chip" onClick={() => setNoteOpen(true)}>
                            <IconPlus />
                            Note
                          </button>
                        )}
                      </div>
                      {addsMore && <div className="adds-fade" aria-hidden="true" />}
                      {addsMore && (
                        <button className="adds-next" aria-label="More fields" onClick={() => addsRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}>
                          <IconChevronRight />
                        </button>
                      )}
                      {tip && (
                        <div role="tooltip" id="chip-tip" className="tip" style={{ left: tip.left, top: tip.top }}>
                          {tip.about ? (
                            <>
                              <b>{tip.about}</b>
                              <span>{tip.value}</span>
                            </>
                          ) : (
                            <b>{tip.value}</b>
                          )}
                        </div>
                      )}
                    </div>
                      {removedList.length > 0 && (
                        <button className="textbtn muted pane-link" aria-expanded={showRemoved} onClick={() => setShowRemoved((s) => !s)}>
                          {(showRemoved ? '▾ ' : '▸ ') + `Removed (${removedList.length})`}
                        </button>
                      )}
                    {showRemoved && removedList.length > 0 && (
                      <div className="removed">
                        {removedList.map((x) => (
                          <div key={x.key} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 28 }}>
                            <div className="key">{x.label}</div>
                            <div className="val">{x.value}</div>
                            <button className="textbtn" aria-label={'Restore ' + x.label} onClick={() => restore(x.key)}>
                              Restore
                            </button>
                          </div>
                        ))}
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            className="textbtn"
                            onClick={() => {
                              setRemoved([]);
                              setShowRemoved(false);
                              log('restore_all');
                            }}
                          >
                            Restore all
                          </button>
                        </div>
                      </div>
                    )}
                      <div style={{ flex: 1 }} />
                      <button
                        className="textbtn pane-link"
                        onClick={() => {
                          setLinkOnly(true);
                          setEditing(null);
                          log('link_only');
                        }}
                      >
                        Send link only
                      </button>
                    </div>
                  </div>
                )}

                {!showDraft && !showSkeleton && stdLinks.filter((l) => l.header).map((l) => (
                  <div className="std" key={l.id}>
                    <div className="thumb" style={l.header!.image ? { backgroundImage: `url("${l.header!.image}")` } : undefined} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="dtitle">{l.header!.title}</div>
                      <div className="dsite">{l.header!.site}</div>
                    </div>
                    {linkOnly && cards.length > 0 && (
                      <button
                        className="textbtn"
                        onClick={() => {
                          setLinkOnly(false);
                          log('show_card');
                        }}
                      >
                        Show card
                      </button>
                    )}
                  </div>
                ))}
                {mod && resp?.error && <div className="notice" style={{ padding: '6px 14px' }}>Moderator: {resp.error}</div>}

                <div className="field">
                  <div className="mirror" aria-hidden="true">
                    <Highlighted text={text} phrases={hover?.because ?? []} />
                  </div>
                  <textarea
                    className="ta"
                    aria-label="Message"
                    placeholder="iMessage"
                    value={text}
                    onChange={(e) => setTexts((t) => ({ ...t, [contact]: e.target.value }))}
                    onBlur={fireNow}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                  />
                  <button className="sendbtn" aria-label="Send" onClick={send} disabled={!text.trim()}>
                    <IconUp />
                  </button>
                </div>
              </div>
            </div>
          ) : dev ? (
            <div className="composer-wrap">
              <div className="composer">
                <div className="field">
                  <div className="mirror" aria-hidden="true">
                    <Highlighted text={reply} phrases={[]} />
                  </div>
                  <textarea
                    className="ta"
                    aria-label="Message"
                    placeholder="iMessage"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendReply();
                      }
                    }}
                  />
                  <button className="sendbtn" aria-label="Send" onClick={sendReply} disabled={!reply.trim()}>
                    <IconUp />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="composer-wrap">
              <div className="composer" style={{ padding: '8px 14px', fontSize: 14, color: 'var(--tertiary)' }}>
                iMessage
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
