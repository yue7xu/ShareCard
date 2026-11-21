'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CardResponse, Detail, DraftCard } from '@/lib/types';
import { SentCard, type SentCardData } from '@/components/SentCard';
import { IconPencil, IconPlus, IconRestore, IconSearch, IconUp, IconX } from '@/components/icons';

const CONTACTS = ['Aunt', 'Friend', 'Judy'] as const;
type Contact = (typeof CONTACTS)[number];
type Msg = { from: 'me' | 'them'; text: string; cards: SentCardData[]; at: number };
type Own = { key: string; label: string; value: string };
type Row = Detail & { ek: string; edited: boolean; own?: boolean };

const URL_RE = /https?:\/\/[^\s]+/g;
const urlsOf = (t: string) => (t.match(URL_RE) || []).map((u) => u.replace(/[?.,!)]+$/, ''));
const INTENT_WINDOW_MS = 3 * 60 * 1000;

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
  const [contact, setContact] = useState<Contact>('Aunt');
  const [threads, setThreads] = useState<Record<Contact, Msg[]>>({ Aunt: [], Friend: [], Judy: [] });
  const [texts, setTexts] = useState<Record<Contact, string>>({ Aunt: '', Friend: '', Judy: '' });
  const [resp, setResp] = useState<CardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [removed, setRemoved] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [addedSug, setAddedSug] = useState<string[]>([]);
  const [own, setOwn] = useState<Own[]>([]);
  const [ownText, setOwnText] = useState('');
  const [linkOnly, setLinkOnly] = useState(false);
  const [editing, setEditing] = useState<{ ek: string; value: string } | null>(null);
  const [hover, setHover] = useState<{ key: string; because: string[] } | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [view, setView] = useState<'sender' | 'receiver'>('sender');

  const text = texts[contact];
  const urls = useMemo(() => urlsOf(text), [text]);
  const urlsKey = urls.join(' ');
  const seq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const threadEnd = useRef<HTMLDivElement | null>(null);

  // ---------- session ----------
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setMod(q.get('mod') === '1');
    const p = q.get('p');
    if (p) start(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start(c: string) {
    const r = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) });
    const j = await r.json();
    setCode(c);
    setSession(j.id);
  }

  const log = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      if (!session) return;
      fetch('/api/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: session, type, contact, payload })
      }).catch(() => {});
    },
    [session, contact]
  );

  // ---------- draft lifecycle ----------
  const resetDraft = useCallback(() => {
    setResp(null);
    setRemoved([]);
    setEdits({});
    setAddedSug([]);
    setOwn([]);
    setOwnText('');
    setLinkOnly(false);
    setEditing(null);
    setHover(null);
    setShowRemoved(false);
  }, []);

  // new set of links → start over
  useEffect(() => {
    resetDraft();
  }, [urlsKey, contact, resetDraft]);

  // regenerate after the sender pauses typing
  useEffect(() => {
    if (!urls.length) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = ++seq.current;
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const recent = threads[contact]
        .filter((m) => m.from === 'me' && Date.now() - m.at < INTENT_WINDOW_MS)
        .map((m) => m.text);
      const messages = recent.concat([text]);
      try {
        const r = await fetch('/api/card', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages }),
          signal: ctrl.signal
        });
        const j: CardResponse = await r.json();
        if (id !== seq.current) return;
        setResp(j);
        setLoading(false);
        if (j.error) log('card_error', { error: j.error, messages });
        log('card_shown', {
          messages,
          ms: j.ms,
          cards: j.cards.map((c) => ({ title: c.header.title, details: c.details, suggestions: c.suggestions.map((s) => s.key) })),
          links: j.links.map((l) => l.url)
        });
      } catch {
        if (id === seq.current) setLoading(false);
      }
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, contact]);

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

  const shownKeys = new Set(cards.flatMap((c) => rowsFor(c).map((r) => r.key)));
  const chips: Detail[] = [];
  cards.forEach((c) =>
    c.suggestions.forEach((s) => {
      if (!shownKeys.has(s.key) && !removed.includes(s.key) && !chips.some((x) => x.key === s.key)) chips.push(s);
    })
  );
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
      setEdits((e) => ({ ...e, [editing.ek]: v }));
      log('edit', { ek: editing.ek, value: v });
    }
    setEditing(null);
  }
  function restoreEdit(ek: string) {
    setEdits((e) => {
      const n = { ...e };
      delete n[ek];
      return n;
    });
    log('restore_edit', { ek });
  }
  function addSuggestion(d: Detail) {
    setAddedSug((a) => [...a, d.key]);
    setHover(null);
    log('add_suggestion', { key: d.key, value: d.value });
  }
  function addOwn() {
    const v = ownText.trim();
    if (!v) return;
    const m = v.match(/^([^:]{1,24}):\s*(.+)$/);
    const o: Own = { key: 'own' + Date.now(), label: m ? m[1].trim() : 'Note', value: m ? m[2].trim() : v };
    setOwn((x) => [...x, o]);
    setOwnText('');
    log('add_own', { label: o.label, value: o.value });
  }

  function send() {
    const raw = text.trim();
    if (!raw) return;
    let sent: SentCardData[] = [];
    if (urls.length) {
      if (showDraft) {
        sent = cards.map((c) => ({ url: c.url, header: c.header, rows: rowsFor(c).map((r) => ({ label: r.label, value: r.value })) }));
        sent = sent.concat((resp?.links ?? []).filter((l) => l.header).map((l) => ({ url: l.url, header: l.header!, rows: [] })));
      } else {
        sent = stdLinks.filter((l) => l.header).map((l) => ({ url: l.url, header: l.header!, rows: [] }));
      }
    }
    const shown = cleanText(raw);
    const plainLinkOnly = urls.length > 0 && sent.length === 0;
    const msg: Msg = { from: 'me', text: plainLinkOnly ? raw : shown, cards: sent, at: Date.now() };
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
      own
    });
    abortRef.current?.abort();
    seq.current++;
    resetDraft();
  }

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
                  {m.cards.map((c, j) => (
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
                  <div className="draft">
                    <div className="draft-grid" style={{ gridTemplateColumns: `repeat(${Math.min(cards.length, 3)}, minmax(0, 1fr))` }}>
                      {cards.map((c) => (
                        <div className="dcard" key={c.id}>
                          <div className="dhead">
                            <div className="thumb" style={c.header.image ? { backgroundImage: `url("${c.header.image}")` } : undefined} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="dtitle">{c.header.title}</div>
                              <div className="dsite">{c.header.site}</div>
                            </div>
                            {loading && (
                              <div className="status" role="status">
                                <span className="spin" aria-hidden="true" />
                                Updating…
                              </div>
                            )}
                          </div>
                          <div className={'rows' + (loading ? ' updating' : '')} aria-busy={loading}>
                            {rowsFor(c).map((r) => (
                              <div
                                key={r.ek}
                                className={'row' + (hover?.key === r.key ? ' hov' : '')}
                                onMouseEnter={() => setHover({ key: r.key, because: r.because })}
                                onMouseLeave={() => setHover(null)}
                              >
                                <div className="key">{r.label}</div>
                                {editing?.ek === r.ek ? (
                                  <input
                                    className="editin"
                                    autoFocus
                                    aria-label={'Edit ' + r.label}
                                    value={editing.value}
                                    onChange={(e) => setEditing({ ek: r.ek, value: e.target.value })}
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
                                    <div className="val">{r.value}</div>
                                    {r.edited && (
                                      <button className="act" title="Restore original" aria-label={'Restore ' + r.label} onClick={() => restoreEdit(r.ek)}>
                                        <IconRestore />
                                      </button>
                                    )}
                                    <button className="act" title="Edit" aria-label={'Edit ' + r.label} onClick={() => setEditing({ ek: r.ek, value: r.value })}>
                                      <IconPencil />
                                    </button>
                                    <button className="act" title="Remove" aria-label={'Remove ' + r.label} onClick={() => remove(r.key)}>
                                      <IconX />
                                    </button>
                                  </>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="adds">
                      {chips.map((s) => (
                        <button
                          key={s.key}
                          className="chip"
                          aria-label={'Add ' + s.label}
                          onClick={() => addSuggestion(s)}
                          onMouseEnter={() => setHover({ key: 'chip:' + s.key, because: s.because })}
                          onMouseLeave={() => setHover(null)}
                        >
                          <IconPlus />
                          {s.label}
                        </button>
                      ))}
                      <div className="owngroup">
                        <label htmlFor="own-detail" className="sr">
                          Your own detail
                        </label>
                        <input
                          id="own-detail"
                          className="ownin"
                          placeholder="Your own detail"
                          value={ownText}
                          onChange={(e) => setOwnText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addOwn();
                            }
                          }}
                        />
                        <button className="textbtn" onClick={addOwn}>
                          Add
                        </button>
                      </div>
                    </div>

                    <div className="foot">
                      <div>
                        {removedList.length > 0 && (
                          <button className="textbtn muted" aria-expanded={showRemoved} onClick={() => setShowRemoved((s) => !s)}>
                            {(showRemoved ? '▾ ' : '▸ ') + `Removed (${removedList.length})`}
                          </button>
                        )}
                      </div>
                      <button
                        className="textbtn"
                        onClick={() => {
                          setLinkOnly(true);
                          setEditing(null);
                          log('link_only');
                        }}
                      >
                        Send link only
                      </button>
                    </div>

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
