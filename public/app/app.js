"use strict";
/* ================= Taxonomy (Searle 1976; Cohen, Carvalho & Mitchell 2004; Searle & Vanderveken 1985) =================
   Loaded from taxonomy.json, the same file the server uses to write the prompts. */
const TYPES = window.TAXONOMY.types;
const TYPE_ORDER = Object.keys(TYPES);
const NEAR = window.TAXONOMY.near;
const REQUIRED = window.TAXONOMY.required;

/* ================= Helpers ================= */
function h(tag, attrs, ...kids){
  const el = document.createElement(tag);
  for (const [k,v] of Object.entries(attrs||{})){
    if (v==null || v===false) continue;
    if (k==="class") el.className = v;
    else if (k==="text") el.textContent = v;
    else if (k.startsWith("on") && typeof v==="function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v===true ? "" : v);
  }
  for (const kid of kids.flat()){ if (kid==null||kid===false) continue; el.append(kid.nodeType ? kid : document.createTextNode(String(kid))); }
  return el;
}
const $ = (s) => document.querySelector(s);
/* Symbol-style icons (drawn to match SF Symbols weight) */
const SYM = {pencil:"M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20z M14 7l3 3", undo:"M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3", x:"M6 6l12 12 M18 6L6 18", plus:"M12 5v14 M5 12h14", info:"M12 11v6 M12 7.5v.01", spark:"M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"};
function sym(name){
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox","0 0 24 24"); svg.setAttribute("class","sym"); svg.setAttribute("aria-hidden","true");
  if (name==="info"){ const c = document.createElementNS(NS,"circle"); c.setAttribute("cx","12"); c.setAttribute("cy","12"); c.setAttribute("r","9"); svg.append(c); }
  const path = document.createElementNS(NS,"path"); path.setAttribute("d", SYM[name]); svg.append(path);
  return svg;
}
/* Info icon with a tooltip; the text is also the button's accessible description. */
let TIP_SEQ = 0;
function infoTip(text, label, down){
  const id = "tt" + (++TIP_SEQ);
  return h("button",{class:"tip"+(down?" down":""), type:"button", "aria-label":label || "More info", "aria-describedby":id, onclick:(e) => e.preventDefault()}, sym("info"), h("span",{class:"tt", role:"tooltip", id}, text));
}
const fmt = (s) => { s = Math.max(0, Math.round(s||0)); return Math.floor(s/60) + ":" + String(s%60).padStart(2,"0"); };
const hostOf = (u) => { try { return new URL(u).host; } catch { return u.startsWith("photo:") ? "photo" : u; } };
const URL_RE = /https?:\/\/[^\s，。！？、]+/;
function typeChip(code){ const t = TYPES[code] || TYPES.OTHER; return h("span",{class:"tchip "+t.cls, title:t.src}, code); }
function getT(url){ try { const v = new URL(url).searchParams.get("t"); return v ? parseInt(v,10) : null; } catch { return null; } }
function withT(url, sec){ try { const u = new URL(url); u.searchParams.set("t", Math.round(sec)+"s"); return u.toString(); } catch { return url; } }
function textFrag(url, text){ const words = String(text).split(/\s+/).slice(0,6).join(" "); return url.split("#")[0] + "#:~:text=" + encodeURIComponent(words); }

/* ================= Event log ================= */
const EVENTS = [];
function logEvent(type, data){
  EVENTS.unshift({t:new Date(), type, data});
  const box = $("#p-log"); if (!box) return;
  box.replaceChildren(...EVENTS.slice(0,60).map(e => h("div",null, h("span",null, e.t.toTimeString().slice(0,8)+" "), e.type+" ", JSON.stringify(e.data))));
}

/* ================= State ================= */
const STATE = { cond:"ai", tier:(window.APP_CONFIG && window.APP_CONFIG.tier) || "default", trigger:"auto" };
/* Study config from /api/config — links and combination table. */
const STUDY_LINKS = (window.APP_CONFIG && window.APP_CONFIG.studyLinks) || {W:"",L1:"",L2:"",L3:""};
const COMBINATIONS = (window.APP_CONFIG && window.APP_CONFIG.combinations) || {};
const WARMUP_TASK  = (window.APP_CONFIG && window.APP_CONFIG.warmupTask)  || {contact:"social", link:"W"};

/* ================= AI =================
   Every AI call goes to the server (/api/ai/<task>). The server fills in a prompt template from prompts/*.md,
   calls the Claude API, and saves the full prompt and output in ai_calls. The page only sends the inputs. */
let AI_OFF = false;
function setAiStatus(st){
  $("#ai-dot").className = "dot " + (st==="on" ? "on" : st==="off" ? "off" : "");
  $("#ai-text").textContent = st==="on" ? "Live AI: on" : st==="mock" ? "AI: mock (no API key on the server)" : st==="off" ? "Server unreachable" : "Live AI: connecting…";
}
NET.health().then(j => setAiStatus(j && j.ai==="live" ? "on" : j ? "mock" : "off"));
const ERR = {
  unavailable:"Can't reach the server. You can still send the plain link.",
  rate_limited:"Too many AI requests right now. Wait a moment, then try again.",
  overloaded:"The AI is busy right now. Try again in a moment.",
  timeout:"The AI took too long. Try again.",
  invalid_json:"The AI reply couldn't be read. Try again.",
  refused:"The AI declined this message. Try rewording it.",
  auth:"The AI isn't set up on the server. You can still send the plain link.",
  forbidden:"This session isn't signed in. Start a new session."
};
const errCopy = (e) => ERR[e && e.code] || "The AI request failed. Try again.";
/* Who the message goes to (mock contact), sent with every AI call: the role the participant chose,
   gender only when the role implies one, where the contact lives, and their work. No names, and nothing
   about the participant (no name, no location). */
function peopleInput(){
  const p = currentPersona(); if (!p) return null;
  return {receiver:{relationshipToSender:p.rel || MODE_LABEL[p.mode] || null, gender:genderFor(p.rel), lives:[p.neighborhood,p.city].filter(Boolean).join(", ")||null, job:p.job||null}};
}
const contentInput = (c, withUnits) => ({kind:c.kind, title:c.title, sourceUrl:c.sourceUrl, units: withUnits ? c.units : undefined, metadata:{previousTitle:(c.metadata||{}).previousTitle||null}});
async function ask(task, input, opts){
  return NET.ai(task, Object.assign({people:peopleInput()}, input), Object.assign({tier:STATE.tier}, opts||{}));
}
function normIntent(r, message){
  const out = Object.assign({primary:"OTHER", secondary:null, evidence:[], indirect:false, intentLine:"", slots:{}, confidence:"low", missingSlots:[], isShare:true}, r||{});
  if (!TYPES[out.primary]) out.primary = "OTHER";
  if (out.secondary && (!TYPES[out.secondary] || out.secondary===out.primary)) out.secondary = null;
  out.searleClass = TYPES[out.primary].cls;
  out.evidence = (Array.isArray(out.evidence) ? out.evidence : []).filter(e => e && e.quote && message.includes(String(e.quote))).slice(0,3);
  if (!["high","medium","low"].includes(out.confidence)) out.confidence = "low";
  out.slots = out.slots || {};
  out.missingSlots = Array.isArray(out.missingSlots) ? out.missingSlots : [];
  const near = NEAR[out.primary] || ["DELIVER·information","SUGGEST·activity"];
  out.alternatives = [...new Set([...(Array.isArray(out.alternatives) ? out.alternatives : []), ...near])].filter(c => TYPES[c] && c!==out.primary && c!=="OTHER").slice(0,2);
  return out;
}
async function parseIntent(message, content, opts){
  if (!message.trim()) return normIntent({primary:"OTHER", confidence:"low", intentLine:"", missingSlots:["what"]}, message);
  const r = await ask("intent", {message, content:contentInput(content, false)}, opts);
  return normIntent(r, message);
}
function anchorKind(kind){ return (kind==="video"||kind==="podcast") ? "time_range" : (kind==="article"||kind==="thread") ? "text_span" : (kind==="image" ? "image_region" : "item"); }
function normExtraction(r, content){
  const out = Object.assign({anchors:[], summary:"", fallback:false, gapQuestion:null, replyOptions:[], discussPrompt:null}, r||{});
  const idx = Object.fromEntries(content.units.map((u,i) => [u.unitId, i]));
  out.anchors = (Array.isArray(out.anchors) ? out.anchors : []).map(a => {
    const ids = (a.unitIds||[]).map(String).filter(id => id in idx).sort((x,y) => idx[x]-idx[y]);
    if (!ids.length) return null;
    const us = ids.map(id => content.units[idx[id]]);
    const an = {kind:anchorKind(content.kind), unitIds:ids, label:String(a.label||us[0].text.slice(0,30)), why:String(a.why||"")};
    if (an.kind==="time_range"){ an.start = Math.min(...us.map(u=>u.start)); an.end = Math.max(...us.map(u=>u.end)); }
    an.firstText = us[0].text;
    return an;
  }).filter(Boolean).slice(0,3);
  if (out.gapQuestion && !(out.gapQuestion.question && Array.isArray(out.gapQuestion.options))) out.gapQuestion = null;
  if (out.gapQuestion) out.gapQuestion.options = out.gapQuestion.options.slice(0,3).map(String);
  out.replyOptions = (Array.isArray(out.replyOptions) ? out.replyOptions : []).slice(0,3).map(String);
  out.summary = String(out.summary||"");
  if (!["decision","experiential","unclear"].includes(out.contentNature)) out.contentNature = (content.kind==="music" ? "experiential" : "unclear");
  out.fields = (Array.isArray(out.fields) ? out.fields : []).filter(f => f && f.label).slice(0,14).map(f => ({kind: FIELD_KEY[f.kind] ? f.kind : "other", label:String(f.label), group:String(f.group||"")}));
  out.teaser = String(out.teaser||"");
  return out;
}
async function extract(message, intent, content, ctx, opts){
  if (!content.units.length) return {anchors:[], summary:"", fallback:true, gapQuestion:null, replyOptions:[], discussPrompt:null, containerOnly:true, contentNature:"unclear", fields:[], teaser:""};
  const it = {primary:intent.primary, secondary:intent.secondary, intentLine:intent.intentLine, slots:intent.slots, confidence:intent.confidence, editedBySender:!!intent.edited};
  const r = await ask("card", {message, intent:it, content:contentInput(content, true), ctx:ctx||{}}, opts);
  return normExtraction(r, content);
}
/* v4 · "Add detail → Ask": the sender asks for one more detail; the AI returns new chips only. */
async function askAdd(request, message, intent, content, existing, opts){
  const r = await ask("add_detail", {request, message, intent: intent ? intent.primary : null, content:contentInput(content, true), existing}, opts);
  const fields = (r && Array.isArray(r.fields) ? r.fields : []).filter(f => f && f.label).slice(0,3).map(f => ({kind: FIELD_KEY[f.kind] ? f.kind : "other", label:String(f.label)}));
  return {fields, note:String((r && r.note) || "")};
}

/* ================= Content adapter ================= */
function adapt(link){
  if (!link) return null;
  const key = link.type==="attachment" ? link.ref : link.url;
  if (C[key]) return C[key];
  return {id:"unknown", kind:"article", sourceUrl:link.url, title:hostOf(link.url), units:[], metadata:{}, isMock:false, containerOnly:true};
}

/* ================= Card composer ================= */
function freeBoth(content){
  if (content.metadata.showtimes) return content.metadata.showtimes.filter(s => s.a && s.b).map(s => s.label).slice(0,3);
  return SLOTS.filter(s => s.a && s.b).map(s => s.label).slice(0,3);
}
function buildAction(intent, extraction, content){
  const type = TYPES[intent.primary].action;
  const p = {};
  if (type==="time_options") p.options = freeBoth(content);
  if (type==="reply_options") p.options = ["I'll try","Not now"];
  if (type==="quick_replies") p.options = extraction.replyOptions.length ? extraction.replyOptions : ["Sounds good","Let's talk","Not sure"];
  if (type==="add_to_calendar") p.label = (intent.slots && intent.slots.when ? intent.slots.when + " · " : "Sat Oct 31 · ") + (content.metadata.duration || "1 h");
  if (type==="set_reminder") p.label = content.metadata.remind || "Tomorrow · 9:00 am";
  if (type==="discuss_prompt") p.text = extraction.discussPrompt || "";
  if (type==="replace_previous") p.previousTitle = content.metadata.previousTitle || null;
  if (intent.secondary==="DELIVER·opinion" || intent.secondary==="PROPOSE·activity"){ if (extraction.discussPrompt) p.text = extraction.discussPrompt; }
  return {type, isMock:true, payload:p, state:null};
}
let CARD_SEQ = 0;
function composeCard(s){
  return {
    id: "card-" + (++CARD_SEQ), senderNote: s.note, noteSource: s.intentSource,
    intent: s.intent, content: s.content, extraction: s.extraction,
    action: buildAction(s.intent, s.extraction, s.content),
    status:"sent", regenerations: s.regenerations, replaced:false
  };
}

function coreText(card){
  const c = card.content;
  if (c.kind==="video" && c.durationSec){
    const core = card.extraction.anchors.filter(a => a.kind==="time_range").reduce((s,a) => s + (a.end - a.start), 0);
    return fmt(c.durationSec);
  }
  return "";
}
function findLink(d){
  if (d.attachment) return {type:"attachment", ref:d.attachment.ref};
  const all = (d.text||"").match(new RegExp(URL_RE.source, "g")) || [];
  if (all.length > 1) return {type:"multi", urls:all, url:all[0]};
  return all.length ? {type:"url", url:all[0]} : null;
}
function markEvidence(text, evidence){
  const ranges = [];
  for (const e of evidence||[]){ const i = text.indexOf(e.quote); if (i>=0) ranges.push([i, i+e.quote.length]); }
  ranges.sort((a,b) => a[0]-b[0]);
  const out = []; let pos = 0;
  for (const [s,e] of ranges){ if (s < pos) continue; out.push(text.slice(pos,s), h("mark",null, text.slice(s,e))); pos = e; }
  out.push(text.slice(pos));
  return out;
}









/* ================= Real links (pre-read snapshots, see fixtures.js) ================= */
const adaptCore = adapt;
adapt = function(link){
  if (link && link.type==="url"){
    const hit = REAL.find(r => r.match.some(re => re.test(link.url)));
    if (hit) return Object.assign({}, hit.content, {sourceUrl: link.url});
  }
  return adaptCore(link);
};



/* ================= Several links in one message (e.g. "Which one should we eat?") ================= */
const adaptOne = adapt;
adapt = function(link){
  if (link && link.type==="multi"){
    const parts = link.urls.map(u => adaptOne({type:"url", url:u}));
    const known = parts.filter(p => p && !p.containerOnly);
    if (known.length >= 2){
      const units = [];
      known.forEach((p,k) => p.units.forEach(u => units.push(Object.assign({}, u, {unitId:"o"+(k+1)+"-"+u.unitId, text:p.title.split(" · ")[0] + ": " + u.text}))));
      return {id:"multi", kind: known.every(p => p.kind==="place") ? "place" : "article", sourceUrl:link.urls[0], title:known.map(p => p.title.split(" · ")[0]).join(" vs "),
        units, metadata:{options:known.map(p => ({title:p.title, url:p.sourceUrl}))}, isMock:false, snapshot:known[0].snapshot};
    }
    return parts[0];
  }
  return adaptOne(link);
};

/* ================= People, chat, viewer ================= */
const PALETTE = ["#5E6AD2","#E07A3F","#3E9E73","#8E6BC8","#C2497D","#2E8FB8","#B8860B","#5F7A3A"];
function colorFor(id){ let n = 0; for (const ch of String(id)) n = (n*31 + ch.charCodeAt(0)) >>> 0; return PALETTE[n % PALETTE.length]; }
const initial = (name) => (Array.from(String(name||"?").trim())[0] || "?").toUpperCase();
function avatar(p, cls){ return h("div",{class:"av "+(cls||""), style:"background:"+colorFor(p.name)}, initial(p.name)); }
const timeFmt = (d) => d.toLocaleTimeString([], {hour:"numeric", minute:"2-digit"});
const dayFmt = (d) => { const t = new Date(); const same = d.toDateString()===t.toDateString(); return (same ? "Today" : d.toLocaleDateString([], {month:"short", day:"numeric"})) + " " + timeFmt(d); };
const shortDate = (ms) => new Date(ms).toLocaleString([], {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"});
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2,7);

/* ShareCard (IRB v0.9) · One session = one participant (the sender) and three mock contacts, one per
   life mode (family / work / social; Wiese et al. 2011). Contacts have no names: the participant picks a
   role for each at the start, and the role is the chat name (e.g. "Mom", "Manager", "Close friend").
   Gender is set only when the role implies one. Analysis is by life mode and closeness, not by role. */
const WS = { id:null, me:null, personas:[], pinned:{}, createdAt:null, origin:"study", kind:"participant", combination:1, combinationOverridden:false, phase:"practice", attemptNo:1, industry:null };
const ROLE_OPTIONS = {
  family: ["Mom", "Dad", "Sister", "Brother", "Grandmother", "Grandfather", "Other family member"],
  work:   ["Colleague", "Manager", "Direct report", "Client", "Other work contact"],
  social: ["Close friend", "Partner", "Friend", "Classmate", "Roommate", "Other friend"]
};
const MODE_LABEL = {family:"Family", work:"Work", social:"Friend"};
const ROLE_GENDER = {Mom:"Woman", Dad:"Man", Sister:"Woman", Brother:"Man", Grandmother:"Woman", Grandfather:"Man"};
const genderFor = (rel) => ROLE_GENDER[rel] || null;
const DEFAULT_PERSONAS = [
  {id:"family", mode:"family", rel:"", city:"Columbus",   neighborhood:"Clintonville",  job:"High school teacher"},
  {id:"work",   mode:"work",   rel:"", city:"Pittsburgh", neighborhood:"Shadyside",     job:""},
  {id:"social", mode:"social", rel:"", city:"Pittsburgh", neighborhood:"Squirrel Hill", job:"UX designer"}
];
const DEFAULT_ME = {};
const MSGS = new Map();
const MODE = { dev:false, list:[], unsubList:null };
const UI = { chat:"family", attachment:null, lastText:{} };
const chatName = (p) => !p ? "" : (p.rel || MODE_LABEL[p.mode] || "Contact");
function currentPersona(){ return WS.personas.find(p => p.id===UI.chat) || WS.personas[0] || null; }
const otherOf = () => { const p = currentPersona(); return p ? {id:p.id, name:chatName(p), label:chatName(p)} : {id:"", name:"them", label:""}; };
const threadOf = (chat) => [...MSGS.values()].filter(m => m.conv===(chat||UI.chat)).sort((a,b) => a.time - b.time);
function normWorkspace(w){
  if (!w || !Array.isArray(w.personas)) return null;
  return Object.assign({pinned:{}}, w);
}
/* Developer mode is unlocked with the moderator PIN (MODERATOR_PIN on the server). Participants never see the PIN. */
const OWNER = { yes: NET.hasDevToken() };
const MY_KEY = "intentshare4.sessions";   // sessions started in this browser: [{id, token, pid, createdAt}]
function myChats(){ try { return JSON.parse(localStorage.getItem(MY_KEY) || "[]"); } catch(e){ return []; } }
function rememberChat(w, token){
  try { const l = myChats().filter(x => x.id!==w.id); l.unshift({id:w.id, token, pid:w.me && w.me.pid, createdAt:w.createdAt}); localStorage.setItem(MY_KEY, JSON.stringify(l.slice(0,50))); } catch(e){}
}
const tokenFor = (id) => (myChats().find(x => x.id===id) || {}).token || null;

/* ================= Storage + telemetry (server → Supabase / local Postgres) ================= */
const SESSION = { id:newId("s"), seq:0, start:performance.now() };
const STORE = { db:true, buf:[], counts:{events:0, ai:0, msgs:0}, failed:false };
const clean = (o) => JSON.parse(JSON.stringify(o));
function storeFailed(e){
  if (!STORE.failed){ const pin = document.getElementById("pin"); if (pin && WS.id){ pin.hidden = false; pin.replaceChildren("⚠️ This session isn't being saved. Check that the server is running."); } }
  STORE.failed = true; updateCounts();
}
function write(op, args){ if (!WS.id) return Promise.resolve(); return NET.store(op, args).catch(storeFailed); }
let DRAFT = null;                 // current composition id (share_id when it contains a link)
function draftId(){ return DRAFT; }
function startDraft(){ if (!DRAFT) DRAFT = newId("d"); return DRAFT; }
function endDraft(){ DRAFT = null; }

/* Every event: type, payload, plus context fields from the data dictionary. */
logEvent = function(type, data){
  const e = {id:newId("e"), type, data:data||{}, seq:++SESSION.seq, client_ts:Date.now(), perf_ms:Math.round(performance.now()),
    session_id:SESSION.id, workspace_id:WS.id, chat_id:UI.chat, chat_rel:(currentPersona()||{}).rel||null, mode:MODE.dev ? "dev" : "user", draft_id:draftId(), condition:STATE.cond, phase:WS.phase||null, attempt_no:WS.attemptNo||null};
  EVENTS.unshift(e); if (EVENTS.length > 500) EVENTS.length = 500;
  if (WS.id){ STORE.buf.push(e); STORE.counts.events++; }
  if (STORE.buf.length >= 50) flushEvents();
  updateCounts();
};
/* Events go up in batches; a failed batch is kept in localStorage and sent again later (ids make re-sends harmless). */
const PENDING_KEY = "intentshare4.pending";
function flushEvents(beacon){
  if (!WS.id || !STORE.buf.length) return;
  const events = STORE.buf.splice(0, STORE.buf.length);
  if (beacon && NET.beacon(events)) return;
  NET.store("events", {events}).catch(() => {
    try { const p = JSON.parse(localStorage.getItem(PENDING_KEY) || "[]"); localStorage.setItem(PENDING_KEY, JSON.stringify(p.concat({token:NET.token, events}).slice(-200))); } catch(e){}
  });
}
function resendPending(){
  let p = []; try { p = JSON.parse(localStorage.getItem(PENDING_KEY) || "[]"); localStorage.removeItem(PENDING_KEY); } catch(e){ return; }
  for (const b of p) NET.store("events", {events:b.events}, b.token).catch(() => {});
}
setInterval(flushEvents, 3000);
document.addEventListener("visibilitychange", () => { logEvent("app.visibility", {state:document.visibilityState}); if (document.visibilityState==="hidden") flushEvents(true); });
window.addEventListener("pagehide", () => { logEvent("app.session_end", {ms:Math.round(performance.now()-SESSION.start)}); flushEvents(true); });
window.addEventListener("focus", () => logEvent("app.focus"));
window.addEventListener("blur", () => logEvent("app.blur"));
window.addEventListener("error", (ev) => logEvent("app.error", {message:String(ev.message||""), line:ev.lineno||null}));

/* Every AI call: the server stores the full prompt and output (ai_calls); the page logs what the person waited. */
const askCore = ask;
ask = async function(task, input, opts){
  const reqId = newId("r"), t0 = performance.now();
  logEvent("ai.request", {task, client_request_id:reqId, tier:STATE.tier});
  try {
    const out = await askCore(task, input, Object.assign({}, opts, {meta:{client_request_id:reqId, session_id:SESSION.id, chat_id:UI.chat, chat_rel:(currentPersona()||{}).rel||null, draft_id:draftId(), mode:MODE.dev ? "dev" : "user"}}));
    STORE.counts.ai++;
    logEvent("ai.response", {task, client_request_id:reqId, wait_ms:Math.round(performance.now() - t0), model:NET.lastModel});
    return out;
  } catch(e){
    if (!(e && e.code==="cancelled")) logEvent("ai.error", {task, client_request_id:reqId, code:e && e.code || "unknown", wait_ms:Math.round(performance.now() - t0)});
    throw e;
  }
};

/* Messages: one row each. Cards keep a content summary, not the whole transcript (that is in ai_calls). */
function contentSummary(c){ return {id:c.id, kind:c.kind, sourceUrl:c.sourceUrl, title:c.title, durationSec:c.durationSec||null, isMock:!!c.isMock, metadata:{previousTitle:(c.metadata||{}).previousTitle||null, options:(c.metadata||{}).options||null}}; }
function toDoc(m){
  const d = {id:m.id, conv:m.conv, from:"me", kind:m.kind, ts:m.time.getTime(), draft_id:m.draft_id||null, condition:m.condition||STATE.cond};
  if (m.kind==="text") d.text = m.text;
  if (m.kind==="plain"){ d.note = m.note||""; d.content = contentSummary(m.content); d.ai_level = m.aiLevel||null; d.read_status = m.readStatus||null; }
  if (m.kind==="card"){ d.card = Object.assign({}, m.card, {content:contentSummary(m.card.content)}); }
  return d;
}
function fromDoc(d){ return Object.assign({}, d, {from:"me", time:new Date(d.ts), card: d.card ? JSON.parse(JSON.stringify(d.card)) : undefined}); }
function saveMessage(m){ STORE.counts.msgs++; updateCounts(); write("message_put", {message:clean(toDoc(m))}); }
function patchMessage(m, patch){ write("message_patch", {id:m.id, patch:clean(patch)}); }
function savePinned(){ write("workspace_patch", {pinned:WS.pinned}); }
const savedMe = () => { const m = Object.assign({}, WS.me); delete m.name; return clean(m); };
function savePeople(){ write("workspace_patch", {personas:clean(WS.personas), me:savedMe()}); }
/* The developer-mode template keeps the contacts' fixed details (where they live, work) but never a role. */
const templateOf = () => ({personas:clean(WS.personas).map(p => Object.assign({}, p, {rel:""})), me:{}});
function saveTemplate(){ NET.dev("template_put", templateOf()).catch(() => {}); }

function updateCounts(){
  const el = document.getElementById("evcount"); if (!el) return;
  const where = STORE.failed ? "Some writes failed; " : "Saved: ";
  el.textContent = where + STORE.counts.events + " events, " + STORE.counts.ai + " AI calls, " + STORE.counts.msgs + " messages this session.";
}
function showStoreNote(t){ const el = document.getElementById("evcount"); if (el) el.textContent = t; }

/* ================= Setup + developer mode ================= */
const setupEl = $("#setup");
let SAVED = null;       // sessions this browser can reopen (all sessions in developer mode)
const SETUP_MSG = {start:""};
function renderSetup(){
  const err = h("div",{class:"err-t", role:"alert", id:"su-err"}, SETUP_MSG.start);

  if (MODE.dev && OWNER.yes) {
    // Researcher create-session form (developer mode only)
    const kindSel = h("select",{class:"inp","aria-label":"Session type"},
      h("option",{value:"participant"},"Research session (P…)"),
      h("option",{value:"test"},"Test (T…)"),
      h("option",{value:"pilot"},"Pilot (PILOT…)"));
    const pidIn  = h("input",{class:"inp",id:"pid-in",placeholder:"Auto",autocomplete:"off","aria-label":"ID override (optional)"});
    const combIn = h("select",{class:"inp","aria-label":"Combination"},
      h("option",{value:""},"Auto"), ...[1,2,3,4,5,6,7,8,9].map(i => h("option",{value:String(i)},"Combination "+i)));
    const indIn  = h("input",{class:"inp",id:"ind-in",placeholder:"Optional",autocomplete:"off","aria-label":"Industry"});
    async function create(){
      err.textContent = "Creating…";
      const args = {kind:kindSel.value};
      const pv = pidIn.value.trim(); if (pv) args.pid = pv;
      const cv = combIn.value; if (cv) args.combination = Number(cv);
      const iv = indIn.value.trim(); if (iv) args.industry = iv;
      const ok = await createWorkspace(args);
      if (!ok) err.textContent = "Couldn't create session. Check that the server is running.";
    }
    const mine = SAVED || [];
    const savedDiv = h("div",{class:"saved"});
    if (mine.length){
      savedDiv.append(h("div",{class:"fld"},h("div",{class:"lab"},"Recent sessions")));
      for (const w of mine.slice(0,8)) savedDiv.append(
        h("button",{class:"it2",type:"button","data-track":"setup.resume",onclick:() => openWorkspace(w)},
          h("b",null,(w.me&&w.me.pid)||w.pid||"Session"),
          h("span",null,(w.kind?w.kind+" · ":"")+shortDate(w.createdAt))));
    } else savedDiv.hidden = true;
    const createBtn = h("button",{class:"btn pri",type:"button","data-track":"setup.create",onclick:create},"Create session");
    setupEl.replaceChildren(h("div",{class:"setup-in"},
      h("h1",null,"New session"),
      err,
      h("div",{class:"fld"},h("label",null,"Type"),kindSel),
      h("div",{class:"fld"},h("label",{for:"pid-in"},"ID"),pidIn),
      h("div",{class:"fld"},h("label",null,"Combination"),combIn),
      h("div",{class:"fld"},h("label",{for:"ind-in"},"Industry"),indIn),
      h("div",{class:"row2"},createBtn,
        WS.id ? h("button",{class:"link",type:"button","data-track":"setup.cancel",onclick:() => { setupEl.hidden = true; }},"Cancel") : null),
      savedDiv));
    setupEl.hidden = false;
    setupEl.onkeydown = null;
    setTimeout(() => createBtn.focus(), 0);
  } else {
    // Participant waiting screen — no Start button (IRB §2: researcher starts the session)
    const pidBox = h("div",{class:"pn",id:"waiting-pid"},"");
    NET.nextPid("participant").then(r => {
      if (r && r.pid) pidBox.textContent = "Your upcoming session: " + r.pid;
    }).catch(() => {});
    const mine = (SAVED || []).filter(x => tokenFor(x.id));
    const savedDiv = h("div",{class:"saved"});
    if (mine.length){
      savedDiv.append(h("div",{class:"fld"},h("div",{class:"lab"},"Continue a session")));
      for (const w of mine.slice(0,4)) savedDiv.append(
        h("button",{class:"it2",type:"button","data-track":"setup.resume",onclick:() => openWorkspace(w)},
          h("b",null,(w.me&&w.me.pid)||"Session"),h("span",null,shortDate(w.createdAt))));
    } else savedDiv.hidden = true;
    setupEl.replaceChildren(h("div",{class:"setup-in"},
      h("h1",null,"Messages"),
      err,
      pidBox,
      savedDiv));
    setupEl.hidden = false;
    setupEl.onkeydown = null;
  }
}
/* Role picker: one dropdown per contact (family / work / social). The chosen role becomes the chat name
   and is what the AI is told about the relationship. Shown right after Start, and again on resume if a
   role is missing. */
const SECTION_LABEL = {family:"Family", work:"Work", social:"Friends"};
const needsRoles = () => WS.personas.some(p => !p.rel);
function renderRoles(){
  const sels = WS.personas.map(p => {
    const sel = h("select",{class:"inp", id:"role-"+p.id, "data-track":"setup.role_"+p.mode, "aria-label":SECTION_LABEL[p.mode]||p.mode},
      h("option",{value:""},"Choose…"), ...(ROLE_OPTIONS[p.mode]||[]).map(r => h("option",{value:r}, r)));
    sel.value = p.rel || "";
    sel.addEventListener("change", sync);
    return {p, sel};
  });
  const go = h("button",{class:"btn pri", type:"button", "data-track":"setup.roles_done", onclick:done}, "Continue");
  function sync(){ go.disabled = sels.some(x => !x.sel.value); }
  function done(){
    if (sels.some(x => !x.sel.value)) return;
    for (const x of sels) x.p.rel = x.sel.value;
    logEvent("setup.roles_chosen", {roles:Object.fromEntries(sels.map(x => [x.p.mode, x.p.rel]))});
    savePeople(); setupEl.hidden = true;
    setPhase("practice");
    renderAll();
  }
  setupEl.replaceChildren(h("div",{class:"setup-in"},
    h("h1",null,"Your contacts"),
    ...sels.map(x => h("div",{class:"fld"}, h("label",{for:x.sel.id}, SECTION_LABEL[x.p.mode]||x.p.mode), x.sel)),
    h("div",{class:"row2"}, go)));
  sync(); setupEl.hidden = false;
  setTimeout(() => sels[0] && sels[0].sel.focus(), 0);
}
const currentPrefill = () => ({});
/* Participants see only the sessions started in this browser; developer mode lists every session. */
async function loadSaved(){
  if (OWNER.yes && MODE.dev){
    try { SAVED = (await NET.dev("workspace_list", {})).map(normWorkspace).filter(Boolean); MODE.list = SAVED; }
    catch(e){ SAVED = []; }
  } else SAVED = myChats().map(x => ({id:x.id, pid:x.pid, me:{pid:x.pid}, createdAt:x.createdAt, local:true}));
  if (!WS.id) renderSetup(currentPrefill());
}
function resetSession(){
  flushEvents(); MSGS.clear(); UI.lastText = {}; UI.attachment = null; widget.close(); clearInputs(); endDraft(); closeProfile();
}
/* The server assigns the participant ID (P01, P02… or DEV01… in developer mode) and the personas
   (the developer-mode template if one was saved, otherwise the defaults). The name is never sent. */
async function createWorkspace(args){
  // args: {kind, pid?, combination?, industry?}
  const kind = (args && args.kind) || "participant";
  let r;
  try { r = await NET.createWorkspace(Object.assign({defaults:{personas:DEFAULT_PERSONAS, me:DEFAULT_ME}}, args)); }
  catch(e){ STORE.failed = true; return false; }
  resetSession();
  const w = normWorkspace(r.workspace);
  NET.token = r.token; STORE.failed = false;
  applyWorkspace(w, r.token);
  if (SAVED) SAVED.unshift(w); else SAVED = [w];
  startSessionDoc();
  logEvent("setup.created", {kind, pid:w.me.pid});
  renderAll(); renderRoles();
  return true;
}
function applyWorkspace(w, token){
  Object.assign(WS, {
    id:w.id, createdAt:w.createdAt, me:Object.assign({}, w.me), personas:clean(w.personas), pinned:w.pinned||{},
    origin:w.origin||"study", kind:w.kind||"participant", combination:w.combination||1,
    combinationOverridden:!!w.combination_overridden, phase:w.phase||"practice",
    attemptNo:w.attempt_no||1, industry:w.industry||null,
  });
  UI.chat = WS.personas[0].id;
  if (token) rememberChat(w, token);
}
async function openWorkspace(w){
  if (WS.id===w.id && !setupEl.hidden){ setupEl.hidden = true; return; }
  let r;
  try { r = MODE.dev ? await NET.dev("workspace_open", {id:w.id}) : await NET.openWorkspace(w.id, tokenFor(w.id)); }
  catch(e){ const el = $("#su-err"); if (el) el.textContent = "That session couldn't be opened."; return; }
  resetSession();
  const ws = normWorkspace(r.workspace);
  NET.token = r.token; STORE.failed = false;
  applyWorkspace(ws, MODE.dev ? null : r.token);
  setupEl.hidden = true;
  for (const d of r.messages || []) MSGS.set(d.id, fromDoc(d));
  startSessionDoc();
  logEvent(MODE.dev ? "dev.session_opened" : "setup.resumed", {});
  renderAll(); if (needsRoles()) renderRoles();
}
function startSessionDoc(){
  logEvent("app.session_start", {viewport:innerWidth+"x"+innerHeight, dpr:devicePixelRatio, lang:navigator.language, tz:Intl.DateTimeFormat().resolvedOptions().timeZone, tier:STATE.tier});
  write("session_start", {session:{id:SESSION.id, mode:MODE.dev ? "dev" : "user", user_agent:navigator.userAgent, viewport:innerWidth+"x"+innerHeight, tz:Intl.DateTimeFormat().resolvedOptions().timeZone}});
  flushEvents();
}
function selectChat(id){
  if (UI.chat===id) return;
  widget.close("chat_switched"); clearInputs(); endDraft(); closeProfile();
  UI.chat = id; logEvent("persona_selected", {chat_id:id, rel:(currentPersona()||{}).rel});
  renderAll();
}
/* Phase management */
const PHASES = ["practice","warmup","task1","task2","task3","explore","exit"];
function setPhase(phase){
  if (!PHASES.includes(phase)) return;
  WS.phase = phase;
  logEvent("phase.set", {phase});
  if (OWNER.yes && WS.id) NET.dev("phase_set", {workspace_id:WS.id, phase}).catch(() => {});
  renderModPanel();
}
/* Returns the study link URL for the current phase/combination. */
function linkForPhase(phase){
  if (phase==="warmup") return STUDY_LINKS[WARMUP_TASK.link] || "";
  const idx = {task1:0, task2:1, task3:2}[phase];
  if (idx == null || !WS.combination || !COMBINATIONS[WS.combination]) return "";
  const slot = COMBINATIONS[WS.combination][idx];
  return slot ? (STUDY_LINKS[slot.link] || "") : "";
}
function contactForPhase(phase){
  if (phase==="warmup") return WARMUP_TASK.contact;
  const idx = {task1:0, task2:1, task3:2}[phase];
  if (idx == null || !WS.combination || !COMBINATIONS[WS.combination]) return null;
  const slot = COMBINATIONS[WS.combination][idx];
  return slot ? slot.contact : null;
}

/* Moderator panel: opened with Shift+M, no PIN needed. */
const MOD = { open: false };
function renderModPanel(){
  const el = document.getElementById("mod-panel"); if (!el) return;
  el.hidden = !MOD.open;
  if (!MOD.open) return;
  const phases = [
    {p:"warmup", label:"Warm-up"},
    {p:"task1",  label:"Task 1"},
    {p:"task2",  label:"Task 2"},
    {p:"task3",  label:"Task 3"},
    {p:"explore",label:"Explore"},
    {p:"exit",   label:"Cards"},
  ];
  const btns = phases.map(({p, label}) => {
    const link = linkForPhase(p);
    const btn = h("button",{class:"mod-btn"+(WS.phase===p?" active":""), type:"button", onclick:() => {
      setPhase(p);
      if (link){ input.value = link; autoGrow(); syncSend(); widget.refresh(); }
    }}, label);
    return btn;
  });
  const info = WS.id ? h("div",{class:"mod-info"},
    "Session: " + (WS.me && WS.me.pid || "—"),
    h("span",null," · Combo " + (WS.combination||"?") + " · Phase: " + (WS.phase||"?"))) : h("div",{class:"mod-info"},"No active session");
  el.replaceChildren(info, h("div",{class:"mod-btns"}, ...btns));
}
function toggleModPanel(){
  MOD.open = !MOD.open;
  logEvent("mod.panel_toggle", {open:MOD.open});
  renderModPanel();
}

async function enterDev(){
  if (!OWNER.yes) return;
  MODE.dev = true; logEvent("dev.enter", {});
  await loadSaved();
  renderAll(); renderSide();
}
function exitDev(){
  MODE.dev = false; logEvent("dev.exit", {});
  MODE.list = [];
  closePops(); renderAll(); renderSide();
}

/* ================= Contact profile (tap the avatar) ================= */
const profEl = $("#prof");
function closeProfile(){ if (!profEl.hidden){ profEl.hidden = true; $("#whobtn").setAttribute("aria-expanded","false"); } }
function renderProfile(){
  const p = currentPersona(); if (!p) return;
  const title = chatName(p), sub = SECTION_LABEL[p.mode] || "";
  const rows = [["Lives in", [p.neighborhood, p.city].filter(Boolean).join(", ")], ["Work", p.job], ["Gender", genderFor(p.rel)]].filter(r => r[1]);
  const kids = [h("div",{class:"hd"}, avatar({name:title}), h("b",null, title), h("span",null, sub))];
  if (!MODE.dev) kids.push(h("dl",null, rows.flatMap(r => [h("dt",null,r[0]), h("dd",null,r[1])])));
  else {
    const f = (id, label, val) => h("label",null, label, h("input",{class:"inp", id:"pf-"+id, value:val||"", autocomplete:"off"}));
    const role = h("select",{class:"inp", id:"pf-rel"}, h("option",{value:""},"Choose…"), ...(ROLE_OPTIONS[p.mode]||[]).map(r => h("option",{value:r}, r)));
    role.value = p.rel || "";
    kids.push(h("div",{class:"ed"},
      h("label",null, "Role", role),
      f("neighborhood","Neighborhood",p.neighborhood), f("city","City",p.city), f("job","Work",p.job)));
    const save = () => {
      const v = (id) => ($("#pf-"+id).value||"").trim();
      Object.assign(p, {rel:v("rel"), neighborhood:v("neighborhood"), city:v("city"), job:v("job")});
      logEvent("dev.persona_edited", {chat_id:p.id, persona:clean(p)});
      savePeople(); saveTemplate(); TEMPLATE = templateOf();
      closeProfile(); renderAll();
    };
    kids.push(h("div",{class:"acts"}, h("button",{class:"btn", type:"button", onclick:closeProfile}, "Cancel"), h("button",{class:"btn pri", type:"button", "data-track":"dev.persona_save", onclick:save}, "Save")));
  }
  profEl.replaceChildren(...kids);
}
$("#whobtn").addEventListener("click", (e) => {
  e.stopPropagation();
  if (!profEl.hidden){ closeProfile(); return; }
  closePops(); renderProfile(); profEl.hidden = false; $("#whobtn").setAttribute("aria-expanded","true");
  logEvent("contact.profile_open", {chat_id:UI.chat});
});
profEl.addEventListener("click", (e) => e.stopPropagation());
document.addEventListener("click", closeProfile);
document.addEventListener("keydown", (e) => { if (e.key==="Escape") closeProfile(); });

/* ================= Rich card (v3: AI level, removable items, AI-usage meter) ================= */
function anchorChip(a, content, card, i){
  const kinds = {time_range: fmt(a.start)+"–"+fmt(a.end), text_span:"¶", item:"•", image_region:"▣"};
  const inner = [h("span",{class:"k"}, kinds[a.kind]), h("span",null, a.label)];
  let href = null;
  if (a.kind==="time_range" && content.sourceUrl.startsWith("http")) href = withT(content.sourceUrl, a.start);
  if (a.kind==="text_span" && content.sourceUrl.startsWith("http")) href = textFrag(content.sourceUrl, a.firstText);
  const log = () => logEvent("card.chip_click", {card_id:card.id, anchor_index:i, kind:a.kind, start:a.start==null?null:a.start, label:a.label, href});
  return href ? h("a",{class:"anc", href, target:"_blank", rel:"noopener", title:a.why, "data-track":"card.chip", onclick:log}, inner)
              : h("span",{class:"anc", title:a.why, onclick:log}, inner);
}
function actionBlock(card, rerender, msg, ed){
  const a = card.action, p = a.payload, wrap = h("div",{class:"act"});
  const pick = (v) => { a.state = v; logEvent("card.action_click", {card_id:card.id, type:a.type, value:v}); if (msg) patchMessage(msg, {card:{action:{state:v}}}); rerender(); };
  const list = (base, note) => {
    const opts = Array.isArray(card.actionOpts) ? card.actionOpts : base;
    const kids = opts.map((o,i) => {
      const key = "opt:" + i;
      if (ed && ed.editing===key) return editor(key, o, false, ed);
      const b = h("button",{class:"opt"+(a.state===o?" on":""), type:"button", "data-track":"card.action", onclick:() => pick(o)}, o);
      return ed ? h("span",{class:"optwrap"}, b, ed.tools(key, "option " + o, {edit:true, remove:true})) : b;
    });
    if (ed && ed.editing==="opt:new") kids.push(editor("opt:new", "", false, ed));
    else if (ed) kids.push(h("button",{class:"ebtn", type:"button", title:"Add an option", "aria-label":"Add an option", "data-track":"card.option_add", onclick:() => ed.start("opt:new")}, sym("plus")));
    if (note) wrap.append(h("div",{class:"acthead"}, h("span",{class:"alab"}, note), ed ? ed.actTools : null));
    else if (ed) kids.push(ed.actTools);
    wrap.append(h("div",{class:"opts"}, kids));
  };
  const one = (label, done) => a.state ? wrap.append(h("div",{class:"done"}, done)) : wrap.append(h("div",{class:"opts"}, h("button",{class:"opt", type:"button", "data-track":"card.action", onclick:() => pick("yes")}, label), ed ? ed.actTools : null));
  switch (a.type){
    case "time_options": (p.options.length || card.actionOpts) ? list(p.options, "Free for both of you") : wrap.append(h("div",{class:"alab"},"No shared free time this week")); break;
    case "reply_options": list(p.options, null); break;
    case "quick_replies": list(p.options, null); break;
    case "save_for_later": one("Remind me next time I'm nearby", "Saved"); break;
    case "add_to_calendar": one("Add “"+p.label+"” to calendar", "Added to calendar"); break;
    case "alternatives": one("Suggest another option", "Asked for another option"); break;
    case "save": one("Save for later", "Saved"); break;
    case "set_reminder": one("Remind me "+p.label, "Reminder set for "+p.label); break;
    case "pin": wrap.append(h("div",{class:"alab"}, card.status==="sent" ? "Pinned to this chat" : "Will be pinned to this chat")); break;
    case "replace_previous": if (p.previousTitle) wrap.append(h("div",{class:"alab"}, "Replaces “"+p.previousTitle+"”")); break;
  }
  if (p.text && a.type!=="quick_replies") wrap.append(h("p",{class:"sum"}, p.text));
  return wrap.childNodes.length ? wrap : null;
}
const LEVELS = {full:{label:"Full"}, light:{label:"Light"}, link:{label:"Link only"}};
const KIND_NAME = {video:"Video", podcast:"Podcast", article:"Article", thread:"Thread", place:"Place", event:"Event", image:"Photo", music:"Music video"};
const FIELD_KEY = {cuisine:"type", distance:"distance", rating:"rating", price:"price", location:"address", hours:"hours", menu:"menu", dish:"try", review:"reviews", wait:"wait", key_point:"point", time:"when", step:"step", other:"info"};
const ACTION_NAME = {time_options:"time options", reply_options:"reply buttons", quick_replies:"quick replies", save_for_later:"remind me", add_to_calendar:"calendar", alternatives:"another option", save:"save", set_reminder:"reminder", pin:"pin", replace_previous:"replaces note", discuss_prompt:"reply prompt"};
function cardItems(card){
  const ex = card.extraction, out = [];
  if ((card.level||"full")==="light"){
    metaItems(card).forEach((m,i) => out.push({key:"m:"+i, type:"meta", text:m, label:m}));
  } else {
    if (ex.summary) out.push({key:"summary", type:"summary", label:"summary"});
    const seen = {};
    (ex.fields||[]).forEach(f => { const k = (f.group||"") + "|" + f.kind; const n = seen[k] = (seen[k]||0) + 1; out.push({key:"f:"+k+":"+n, type:"field", field:f, label:(f.group ? f.group + " · " : "") + f.label}); });
    if (chaptersOf(card).length) out.push({key:"chapters", type:"chapters", label:"chapters"});
    ex.anchors.forEach((a,i) => out.push({key:"a:"+i, type:"anchor", anchor:a, index:i, label:a.label}));
    if (card.action && !["none","clarify"].includes(card.action.type) && actionBlock(card, () => {}, null)) out.push({key:"action", type:"action", label:ACTION_NAME[card.action.type] || "action"});
  }
  (card.own||[]).forEach(o => out.push({key:"o:"+o.id, type:"own", own:o, label:o.label}));
  return out;
}
function chapLabel(t){ t = String(t); const c = t.indexOf(":"); let s = c > 0 && c < 60 ? t.slice(0,c) : t.replace(/\.$/,""); return s.length > 64 ? s.slice(0,62).replace(/\s+\S*$/,"") + "…" : s; }
function chaptersOf(card){
  const c = card.content; if (!c || c.kind!=="video" || !c.sourceUrl.startsWith("http")) return [];
  const us = (c.units||[]).filter(u => u.start!=null);
  return us.length >= 4 ? us : [];
}
function metaItems(card){
  const c = card.content, m = c.metadata || {}, out = [KIND_NAME[c.kind] || "Link"];
  if (c.durationSec) out.push(fmt(c.durationSec));
  if (m.creator) out.push(m.creator);
  if (m.published) out.push(m.published);
  return out;
}
/* Inline editor for one card item. Enter saves, Escape cancels, leaving the field saves. */
function editor(key, value, multiline, ed){
  const el = multiline ? h("textarea",{class:"einp", id:"edit-active", "aria-label":"Edit"}) : h("input",{class:"einp", id:"edit-active", "aria-label":"Edit", autocomplete:"off"});
  el.value = value || "";
  let done = false;
  const save = () => { if (done) return; done = true; ed.save(key, el.value); };
  el.addEventListener("keydown", (e) => {
    if (e.key==="Enter" && !(multiline && e.shiftKey)){ e.preventDefault(); save(); }
    if (e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); done = true; ed.cancel(); }
  });
  el.addEventListener("blur", save);
  setTimeout(() => { const x = document.getElementById("edit-active"); if (x){ x.focus(); try { x.setSelectionRange(x.value.length, x.value.length); } catch(e){} } }, 0);
  return multiline ? el : h("span",{class:"anc editing"}, el);
}
function richCard(card, msg, opts){
  opts = opts || {}; const editable = !!opts.editable;
  const lvl = card.level || "full", hidden = new Set(card.hidden || []), labels = card.labels || {};
  const el = h("div",{class:"rich"+(card.replaced?" replaced":"")+(editable?" editable":""), role:"group", "aria-label":"Share card"});
  const rerender = () => el.replaceWith(richCard(card, msg, opts));
  if (card.replaced) el.append(h("div",{class:"rep"},"Replaced by a newer version"));
  const ex = card.extraction, items = cardItems(card);
  const L = (i) => labels[i.key]!=null ? labels[i.key] : i.label;
  const ed = editable ? {
    editing: opts.editing,
    start: (key) => opts.onStartEdit(key),
    save: (key, v) => opts.onEdit(key, v),
    cancel: () => opts.onCancelEdit(),
    tools: (key, label, o) => h("span",{class:"tools"},
      o.edit ? h("button",{class:"ebtn", type:"button", "aria-label":"Edit " + label, title:"Edit", "data-track":"card.edit", onclick:(e) => { e.preventDefault(); e.stopPropagation(); opts.onStartEdit(key); }}, sym("pencil")) : null,
      o.revert ? h("button",{class:"ebtn", type:"button", "aria-label":"Undo edit of " + label, title:"Undo edit", "data-track":"card.revert", onclick:(e) => { e.preventDefault(); e.stopPropagation(); opts.onRevert(key); }}, sym("undo")) : null,
      o.remove ? h("button",{class:"xbtn", type:"button", "aria-label":"Remove " + label, title:"Remove", "data-track":"card.remove", onclick:(e) => { e.preventDefault(); e.stopPropagation(); opts.onToggle(key, label, true); }}, sym("x")) : null)
  } : null;
  const T = (i) => ed ? ed.tools(i.key, i.label, {edit:true, revert: i.type!=="own" && labels[i.key]!=null, remove:true}) : null;
  const chip = (i, kText) => {
    if (ed && ed.editing===i.key) return editor(i.key, L(i), false, ed);
    return h("span",{class:"anc fact"}, kText ? h("span",{class:"k"}, kText) : null, h("span",{class:"lb"}, L(i)), T(i));
  };
  const ai = h("div",{class:"rich-ai"});
  if (lvl==="light"){
    if (ex.teaser) ai.append(h("p",{class:"sum"}, ex.teaser));
    const ts = getT(card.content.sourceUrl);
    const chips = items.filter(i => i.type==="meta" && !hidden.has(i.key)).map(i => chip(i, null));
    if (ts!=null && card.content.sourceUrl.startsWith("http")) chips.push(h("a",{class:"anc", href:card.content.sourceUrl, target:"_blank", rel:"noopener", "data-track":"card.moment"}, h("span",{class:"k"}, fmt(ts)), h("span",null,"starts here")));
    items.filter(i => i.type==="own" && !hidden.has(i.key)).forEach(i => chips.push(chip(i, null)));
    ai.append(h("div",{class:"chips"}, chips));
  } else {
    const sumItem = items.find(i => i.type==="summary");
    if (sumItem && !hidden.has("summary")){
      if (ed && ed.editing==="summary") ai.append(editor("summary", L({key:"summary", label:ex.summary}), true, ed));
      else ai.append(h("div",{class:"sumrow"}, h("p",{class:"sum"}, labels.summary!=null ? labels.summary : ex.summary), ed ? ed.tools("summary", "the summary", {edit:true, revert:labels.summary!=null, remove:true}) : null));
    }
    const fl = items.filter(i => i.type==="field" && !hidden.has(i.key));
    const groups = [...new Set(fl.map(i => i.field.group || ""))];
    for (const g of groups){
      const gi = fl.filter(i => (i.field.group||"")===g);
      if (g) ai.append(h("div",{class:"grph"}, g));
      ai.append(h("div",{class:"chips facts"}, gi.map(i => {
        if (ed && ed.editing===i.key) return editor(i.key, labels[i.key]!=null ? labels[i.key] : i.field.label, false, ed);
        return h("span",{class:"anc fact"}, h("span",{class:"k"}, FIELD_KEY[i.field.kind] || "info"), h("span",{class:"lb"}, labels[i.key]!=null ? labels[i.key] : i.field.label), T(i));
      })));
    }
    const own = items.filter(i => i.type==="own" && !hidden.has(i.key));
    if (own.length) ai.append(h("div",{class:"chips facts"}, own.map(i => chip(i, i.own.kind && FIELD_KEY[i.own.kind] && i.own.kind!=="other" ? FIELD_KEY[i.own.kind] : null))));
    const an = items.filter(i => i.type==="anchor" && !hidden.has(i.key));
    if (an.length) ai.append(h("div",{class:"chips"}, an.map(i => {
      const shown = Object.assign({}, i.anchor, {label:L(i)});
      if (!editable) return anchorChip(shown, card.content, card, i.index);
      if (ed.editing===i.key) return editor(i.key, L(i), false, ed);
      const kinds = {time_range: fmt(i.anchor.start)+"–"+fmt(i.anchor.end), text_span:"¶", item:"•", image_region:"▣"};
      return h("span",{class:"anc", title:i.anchor.why}, h("span",{class:"k"}, kinds[i.anchor.kind]), h("span",{class:"lb"}, L(i)), T(i));
    })));
    const chs = chaptersOf(card);
    if (chs.length && !hidden.has("chapters")) ai.append(h("div",{class:"chap"},
      ed ? h("div",{class:"acthead"}, h("span",{class:"alab"},"Chapters"), ed.tools("chapters","the chapter list",{remove:true})) : h("span",{class:"alab"},"Chapters"),
      ...chs.map(u => h("a",{class:"chrow", href:withT(card.content.sourceUrl, u.start), target:"_blank", rel:"noopener", "data-track":"card.chapter", onclick:() => logEvent("card.chapter_click", {card_id:card.id, start:u.start})},
        h("span",{class:"k"}, fmt(u.start)), h("span",null, chapLabel(u.text))))));
    if (!hidden.has("action")){
      if (ed) ed.actTools = ed.tools("action", ACTION_NAME[card.action.type] || "the action", {remove:true});
      const act = actionBlock(card, rerender, msg, ed);
      if (act) ai.append(act);
    }
  }
  if (editable){
    const sup = new Set(card.suppress || []);
    const gone = items.filter(i => hidden.has(i.key) && !sup.has(i.key));
    if (gone.length) ai.append(h("div",{class:"left"}, h("span",{class:"alab"},"Removed"),
      ...gone.map(i => h("button",{class:"ghost", type:"button", title:"Put it back", "data-track":"card.restore", onclick:() => opts.onToggle(i.key, i.label, false)}, "+ " + (i.type==="field" ? (FIELD_KEY[i.field.kind]||"info") + ": " : "") + L(i))),
      gone.length > 1 ? h("button",{class:"link", type:"button", "data-track":"card.restore_all", onclick:() => opts.onRestoreAll()}, "Restore all") : null));
    const ro = opts.removedOpts || [];
    if (ro.length) ai.append(h("div",{class:"left"}, h("span",{class:"alab"},"Removed options"),
      ...ro.map((v,i) => h("button",{class:"ghost", type:"button", title:"Put it back", "data-track":"card.option_restore", onclick:() => opts.onRestoreOpt(i)}, "+ " + v))));
    const ad = opts.adding;
    if (ad && ad.open){
      const inp = h("input",{class:"inp", id:"add-inp", placeholder:"Add a detail, or ask for one", autocomplete:"off", disabled: ad.busy});
      inp.value = ad.text || "";
      inp.addEventListener("input", () => { ad.text = inp.value; });
      inp.addEventListener("keydown", (e) => { if (e.key==="Enter"){ e.preventDefault(); opts.onAdd(inp.value, "manual"); } if (e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); opts.onAddClose(); } });
      ai.append(h("div",{class:"addrow"}, inp,
        h("button",{class:"btn", type:"button", disabled: ad.busy, "data-track":"card.add_manual", onclick:() => opts.onAdd(inp.value, "manual")}, "Add"),
        h("button",{class:"btn", type:"button", disabled: ad.busy, "aria-label":"Ask for this detail", "data-track":"card.add_ai", onclick:() => opts.onAdd(inp.value, "ai")}, ad.busy ? h("span",{class:"spin"}) : "Ask")));
      if (ad.msg) ai.append(h("div",{class:"state"+(ad.err?" err":"")}, ad.msg));
      setTimeout(() => { const x = document.getElementById("add-inp"); if (x && !ad.busy && document.activeElement!==x && !document.getElementById("edit-active")) x.focus(); }, 0);
    } else ai.append(h("button",{class:"addbtn", type:"button", "data-track":"card.add_open", onclick:() => opts.onAddOpen()}, "Add detail"));
  }
  el.append(ai);
  const src = card.content.sourceUrl;
  const foot = [h("span",{class:"ti"}, card.content.title), h("span",{class:"du"}, lvl==="light" ? (card.content.durationSec ? fmt(card.content.durationSec) : (KIND_NAME[card.content.kind]||"link").toLowerCase()) : coreText(card))];
  const openLog = () => logEvent("card.open_original", {card_id:card.id, kind:"card", level:lvl, href:src});
  const opts2 = (card.content.metadata||{}).options;
  if (opts2 && opts2.length > 1){ el.append(h("div",{class:"optfoot"}, opts2.map(o => h("a",{class:"rich-foot", href:o.url, target:"_blank", rel:"noopener", "data-track":"card.open_original", onclick:openLog}, h("span",{class:"ti"}, o.title), h("span",{class:"du"}))))); return el; }
  el.append(src.startsWith("http") ? h("a",{class:"rich-foot", href:src, target:"_blank", rel:"noopener", "data-track":"card.open_original", onclick:openLog}, foot) : h("div",{class:"rich-foot"}, foot));
  return el;
}
function plainPreview(content){
  const inner = [h("div",{class:"img"}), h("div",{class:"tx"}, h("b",null, content.title), h("span",null, hostOf(content.sourceUrl)))];
  const log = () => logEvent("card.open_original", {kind:"plain", href:content.sourceUrl});
  return content.sourceUrl.startsWith("http") ? h("a",{class:"lp", href:content.sourceUrl, target:"_blank", rel:"noopener", "data-track":"plain.open", onclick:log}, inner) : h("div",{class:"lp"}, inner);
}
function itemRows(m, mine, opts){
  const row = h("div",{class:"row "+(mine?"me":"them")});
  if (m.kind==="text") row.append(h("div",{class:"bub"}, m.text));
  if (m.kind==="card"){ if (m.card.senderNote) row.append(h("div",{class:"bub"}, m.card.senderNote)); row.append(richCard(m.card, m.id ? m : null, opts)); }
  if (m.kind==="plain"){ if (m.note) row.append(h("div",{class:"bub"}, m.note)); row.append(plainPreview(m.content)); }
  return row;
}

/* ================= Sidebar + header + thread ================= */
function previewText(m){
  if (!m) return "";
  const who = "You: ";
  if (m.kind==="text") return who + m.text;
  if (m.kind==="card") return who + (m.card.senderNote ? m.card.senderNote + " · " : "") + "Share card";
  return who + (m.note ? m.note + " · " : "") + m.content.title;
}
function renderSide(){
  const q = $("#search").value.trim().toLowerCase();
  $("#devbar").hidden = !MODE.dev;
  $("#sidefoot").hidden = !MODE.dev;
  if (MODE.dev){
    const list = MODE.list.length ? MODE.list : (SAVED || []);
    $("#devcount").textContent = "Sessions · " + list.length;
    const sel = $("#devsel");
    sel.replaceChildren(...(WS.id && !list.some(w => w.id===WS.id) ? [h("option",{value:WS.id}, WS.me.pid)] : []),
      ...list.map(w => h("option",{value:w.id}, (w.me.pid || "Session") + " · " + shortDate(w.createdAt) + ((w.origin||w.data_origin)==="dev" ? " · dev" : ""))));
    sel.value = WS.id || "";
    sel.onchange = () => { const w = list.find(x => x.id===sel.value); if (w) openWorkspace(w); };
  }
  if (!WS.id){ $("#convs").replaceChildren(); return; }
  const rows = WS.personas.map(p => ({p, last:threadOf(p.id).slice(-1)[0]}))
    .filter(r => !q || chatName(r.p).toLowerCase().includes(q))
    .sort((x, y) => { const O = {family:0, work:1, social:2}; return (O[x.p.mode]??99) - (O[y.p.mode]??99); });
  $("#convs").replaceChildren(...rows.map(({p, last}) => {
    const cur = p.id===UI.chat, nm = chatName(p);
    return h("button",{class:"conv", type:"button", "aria-current":String(cur), "data-track":"sidebar.conversation", onclick:() => selectChat(p.id)},
      avatar({name:nm}), h("span",{class:"n"}, chatName(p)), h("span",{class:"t"}, last ? timeFmt(last.time) : ""), h("span",{class:"p"}, last ? previewText(last) : ""));
  }));
}
function renderTop(){
  if (!WS.id) return;
  const o = otherOf();
  const av = $("#top-av"); av.textContent = initial(o.name); av.style.background = colorFor(o.name);
  $("#top-name").textContent = o.label;
  const pins = WS.pinned || {}, pin = $("#pin"), pv = pins[UI.chat];
  pin.hidden = !pv; if (pv) pin.replaceChildren("📌 ", h("b",null, pv));
  $("#plusbtn").hidden = !MODE.dev;
  $("#devonly").hidden = !MODE.dev;
  const tg = $("#devtoggle"); if (tg) tg.checked = MODE.dev;
}
function renderThread(){
  const box = $("#thread"), out = [];
  const th = threadOf();
  if (!th.length){ box.replaceChildren(); return; }
  let prevTime = null;
  th.forEach((m,i) => {
    if (!prevTime || m.time - prevTime > 30*60000) out.push(h("div",{class:"stamp"}, dayFmt(m.time)));
    out.push(itemRows(m, true));
    if (i===th.length-1) out.push(h("div",{class:"status", style:"align-self:flex-end"}, "Delivered"));
    prevTime = m.time;
  });
  box.replaceChildren(...out);
  box.scrollTop = box.scrollHeight;
}
function renderMenu(){
  const who = $("#whoami"); if (who) who.textContent = WS.me ? WS.me.pid + (MODE.dev ? " · developer mode" : "") : "";
}
/* Card overview for exit interview (§3c): all cards sent in current attempt, grouped by contact. */
function renderCardsOverview(){
  const el = document.getElementById("cards-overview"); if (!el) return;
  el.hidden = (WS.phase !== "exit");
  if (el.hidden) return;
  const groups = WS.personas.map(p => {
    const cards = threadOf(p.id).filter(m => m.kind==="card" && (m.attemptNo==null || m.attemptNo===WS.attemptNo));
    return {p, cards};
  }).filter(g => g.cards.length);
  if (!groups.length){ el.replaceChildren(h("div",{class:"pn"},"No cards sent yet.")); return; }
  el.replaceChildren(...groups.map(({p, cards}) =>
    h("div",{class:"cov-group"},
      h("div",{class:"cov-name"}, chatName(p)),
      ...cards.map(m => {
        const c = m.card.content;
        return h("div",{class:"cov-card"}, h("b",null, c.title || "Link"), h("span",null, m.card.intent && m.card.intent.primary || ""), h("a",{href:c.sourceUrl, target:"_blank", rel:"noopener"}, c.sourceUrl ? hostOf(c.sourceUrl) : ""));
      }))));
}
function renderAll(){ renderSide(); if (!WS.id) return; renderTop(); renderThread(); renderAttach(); renderMenu(); renderCardsOverview(); renderModPanel(); widget.refresh(); syncSend(); updateCounts(); }

/* ================= Composer ================= */
const input = $("#input");
function renderAttach(){
  const slot = $("#attslot");
  slot.replaceChildren(...(UI.attachment ? [h("span",{class:"att"}, h("span",{class:"thumb", "aria-hidden":"true"}), UI.attachment.label,
    h("button",{type:"button", "aria-label":"Remove photo", "data-track":"compose.remove_photo", onclick:() => { logEvent("compose.attach", {ref:UI.attachment.ref, removed:true}); UI.attachment = null; renderAttach(); widget.refresh(); syncSend(); }}, "×"))] : []));
}
function autoGrow(){ input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; }
function syncSend(){ $("#send").disabled = !input.value.trim() && !UI.attachment; }
function deliver(entry){
  entry.id = newId("m"); entry.conv = UI.chat; entry.from = "me"; entry.time = new Date(); entry.draft_id = draftId(); entry.condition = STATE.cond;
  if (entry.kind==="card"){
    const k = entry.card;
    if (k.action.type==="replace_previous"){
      const prev = threadOf().reverse().find(m => m.kind==="card" && m.from===entry.from && (!k.action.payload.previousTitle || m.card.content.title===k.action.payload.previousTitle));
      if (prev){ prev.card.replaced = true; patchMessage(prev, {card:{replaced:true}}); }
    }
    if (k.action.type==="pin"){ WS.pinned = Object.assign({}, WS.pinned, {[UI.chat]:k.content.title}); savePinned(); }
  }
  MSGS.set(entry.id, entry); saveMessage(entry);
  logEvent("msg.sent", {message_id:entry.id, kind:entry.kind, length:(entry.text||entry.note||(entry.card&&entry.card.senderNote)||"").length, card_id:entry.card ? entry.card.id : null});
  UI.lastText[UI.chat] = null;
  endDraft();
  renderAll();
}

/* ================= Reading links the page doesn't have a snapshot for =================
   1. The server opens the page (YouTube transcript, Reddit thread, article text, Google Maps place page) → /api/content.
   2. If that fails, the AI describes the link from the URL and what it reliably knows (prompts/page-knowledge.md).
   3. If that fails too, the sheet shows "Couldn't read …" with a paste box. */
const KNOW_CACHE = new Map();
async function knowFromMemory(url, message, opts){
  const key = url + "\n" + (message||"");
  if (KNOW_CACHE.has(key)) return KNOW_CACHE.get(key);
  const base = {id:"unknown", kind:"article", sourceUrl:url, title:hostOf(url), units:[], metadata:{}, isMock:false, containerOnly:true, knowledgeTried:true};
  let out = base;
  try {
    const r = await ask("page_knowledge", {url, message}, opts || {});
    const units = (r && r.recognized && Array.isArray(r.units) ? r.units : []).slice(0,8).filter(x => x && x.text).map((x,i) => ({unitId:"k"+(i+1), text:String(x.text), itemType:String(x.itemType||"info")}));
    if (units.length){
      const kinds = ["place","article","thread","event"];
      out = {id:"knowledge", kind: kinds.includes(r.kind) ? r.kind : "article", sourceUrl:url, title:String(r.title || hostOf(url)).slice(0,80), units, metadata:{}, isMock:false, fromKnowledge:true, knowledgeTried:true};
    }
    logEvent("share.knowledge_fallback", {url, recognized: units.length > 0, units: units.length, title: out.title});
  } catch(e){
    if (e && e.code==="cancelled") throw e;
    logEvent("share.knowledge_fallback", {url, recognized:false, error:e && e.code});
  }
  KNOW_CACHE.set(key, out);
  return out;
}
const READ_CACHE = new Map();
let HOST_OFF = false;
async function serverContent(url, opts){
  if (READ_CACHE.has(url)) return READ_CACHE.get(url);
  const t0 = performance.now();
  try {
    const c = await NET.content(url, opts && opts.signal, !!(opts && opts.fresh));
    if (!c || c.containerOnly || !(c.units||[]).length){
      logEvent("share.server_read", {url, ok:false, code:(c && c.metadata && c.metadata.reason) || "empty_page", adapter:c && c.adapter, ms:Math.round(performance.now()-t0)});
      return null;
    }
    const out = Object.assign({}, c, {sourceUrl:url, isMock:false, readViaServer:true, knowledgeTried:true});
    READ_CACHE.set(url, out);
    logEvent("share.server_read", {url, ok:true, adapter:c.adapter, units:c.units.length, ms:Math.round(performance.now()-t0)});
    return out;
  } catch(e){
    if (e && e.code==="cancelled") throw e;
    logEvent("share.server_read", {url, ok:false, code:e && e.code || "error", ms:Math.round(performance.now()-t0)});
    return null;
  }
}
async function knowContent(url, message, opts){
  const b = await serverContent(url, opts);
  return b || knowFromMemory(url, message, opts);
}

/* ================= The widget (composer-attached, v4) ================= */
const widget = (function(){
  const slot = $("#widget-slot");
  const trig = h("div",{class:"trig", hidden:true});
  const sheet = h("div",{class:"sheet", hidden:true, role:"dialog", "aria-label":"Card preview"});
  slot.append(trig); $("#comp").append(sheet);
  let s = null, trigShown = false;

  function draftInfo(){
    const d = {text: input.value, attachment: UI.attachment};
    const link = findLink(d); if (!link) return null;
    const note = (d.text||"").replace(new RegExp(URL_RE.source, "g"), "").trim();
    let intentText = note, intentSource = null, triggerKind = note ? "same_message" : "link_only";
    const last = UI.lastText[UI.chat];
    if (!note && last && Date.now() - last.time < 60000){ intentText = last.text; intentSource = "previous_message"; triggerKind = "merged_previous"; }
    return {link, note:intentText, rawNote:note, intentSource, triggerKind, content: adapt(link)};
  }
  function setTrig(on, info){
    if (on===trigShown) return; trigShown = on;
    logEvent(on ? "share.trigger_shown" : "share.trigger_hidden", on ? {kind:info.triggerKind, url:info.content.sourceUrl, trigger_mode:STATE.trigger} : {});
  }
  function refresh(){
    if (!WS.id) return;
    if (s){ trig.hidden = true; return; }
    const info = draftInfo();
    if (!info || STATE.cond==="baseline"){ trig.hidden = true; setTrig(false); return; }
    trig.hidden = false; setTrig(true, info);
    if (STATE.trigger==="button"){
      trig.replaceChildren(h("span",{class:"g"}),
        h("button",{class:"pvbtn", type:"button", "data-track":"share.share_as_button", onclick:() => open(info, "share_as_button")}, "Share as card"),
        infoTip("Send shares a normal link. Share as card adds details from the page first.", "About Share as card"));
    } else {
      trig.replaceChildren(h("span",{class:"g"}),
        h("button",{class:"pvbtn", type:"button", "data-track":"share.preview_link", onclick:() => open(info, "preview_link")}, "Preview card"),
        infoTip("Send opens this card first. Nothing goes out until you press Send in the card.", "About the card preview"));
    }
  }
  function clearDraft(){ input.value = ""; UI.attachment = null; autoGrow(); renderAttach(); syncSend(); }
  function interceptSend(){
    const info = draftInfo(); if (!info) return false;
    if (STATE.cond==="baseline" || STATE.trigger==="button"){
      startDraft();
      logEvent("share.sent_plain", {condition:STATE.cond, url:info.content.sourceUrl, trigger_kind: STATE.cond==="baseline" ? "baseline_send" : "button_not_used", message_text:info.rawNote});
      deliver({kind:"plain", note:info.rawNote, content:info.content});
      clearDraft(); refresh(); return true;
    }
    open(info, "send_button"); return true;
  }
  function close(reason){
    if (s){ if (s.ctl) s.ctl.abort(); if (reason) logEvent("share.closed", {reason, regenerations:s.regenerations, level:s.level, hidden:[...s.hidden], edits:Object.keys(s.labels).length, added:s.own.length}); }
    s = null; sheet.hidden = true; refresh();
  }
  async function open(info, via){
    if (s && s.ctl) s.ctl.abort();
    closePops(); closeProfile(); startDraft();
    s = Object.assign(info, {intent:null, extraction:null, phase:"intent", error:null, gapAsked:false, gapLogged:false, picking:false, pickAll:false, regenerations:0, ctl:null,
      level:null, levelSource:"default", hidden:new Set(), suppress:new Set(), labels:{}, own:[], actionOpts:null, actionType:null, editing:null,
      adding:{open:false, busy:false, text:"", msg:"", err:false}, removedOpts:[], noteDraft:info.rawNote, pasteText:"", openedAt:performance.now(), readLogged:false});
    trig.hidden = true; sheet.hidden = false; setTrig(false);
    logEvent("share.sheet_opened", {via, url:info.content.sourceUrl, trigger_kind:info.triggerKind, trigger_mode:STATE.trigger, merged_intent:!!info.intentSource, message_text:info.note, content_kind:info.content.kind, snapshot:!!info.content.isMock});
    await run({});
  }
  function defaultLevel(cur){
    if (cur.extraction.containerOnly) return "link";
    if (cur.content.fromKnowledge) return "light";
    return cur.extraction.contentNature==="experiential" ? "light" : "full";
  }
  /* Before the AI rebuilds the card, sender-edited AI items become the sender's own items, so they survive. */
  function keepSenderEdits(cur){
    if (!cur.extraction) return;
    const card = cardFrom(cur, "preview");
    for (const i of cardItems(card)){
      if (i.type==="own" || i.type==="summary" || cur.labels[i.key]==null) continue;
      const kind = i.type==="field" ? i.field.kind : i.type==="meta" ? "other" : "key_point";
      cur.own.push({id:newId("o"), kind, label:cur.labels[i.key], by:"sender_edit", from_key:i.key});
      delete cur.labels[i.key]; cur.suppress.add(i.key);
    }
    cur.actionType = card.action ? card.action.type : null;
  }
  async function run({fresh=false, override=null, clarification=null, keepIntent=false}){
    const cur = s; if (!cur) return;
    keepSenderEdits(cur);
    cur.ctl = new AbortController(); cur.error = null; cur.editing = null; const signal = cur.ctl.signal;
    try {
      if (override){ cur.intent = Object.assign({}, cur.intent, override, {edited:true, searleClass:TYPES[override.primary].cls}); cur.extraction = null; cur.phase = "extract"; render(); }
      else if (!keepIntent || !cur.intent) {
        cur.phase = "intent"; cur.extraction = null; render();
        const msg = clarification ? (cur.note ? cur.note + "\n" : "") + "[Sender's answer to a clarifying question: " + clarification + "]" : cur.note;
        cur.intent = await parseIntent(msg, cur.content, {fresh, signal});
        if (clarification) cur.intent.clarified = clarification;
        logEvent("share.intent_shown", {primary:cur.intent.primary, secondary:cur.intent.secondary, alternatives:cur.intent.alternatives, confidence:cur.intent.confidence, indirect:!!cur.intent.indirect, evidence:cur.intent.evidence, intent_line:cur.intent.intentLine, content_kind:cur.content.kind});
      } else { cur.extraction = null; }
      if (s !== cur) return;
      if (cur.content.containerOnly && !cur.content.knowledgeTried){
        cur.phase = "knowledge"; render();
        cur.content = await knowContent(cur.content.sourceUrl, cur.note, {signal, fresh});
        if (s !== cur) return;
      }
      cur.phase = "extract"; render();
      const m = cur.intent.clarified ? (cur.note ? cur.note + " " : "") + "(" + cur.intent.clarified + ")" : cur.note;
      cur.extraction = await extract(m, cur.intent, cur.content, {previousTitle:cur.content.metadata.previousTitle}, {fresh, signal});
      if (s !== cur) return;
      if (cur.levelSource!=="sender" || cur.extraction.containerOnly) cur.level = defaultLevel(cur);
      if (cur.actionOpts && cur.actionType !== TYPES[cur.intent.primary].action){ cur.actionOpts = null; cur.removedOpts = []; }
      if (cur.extraction.containerOnly && !cur.readLogged){ cur.readLogged = true; logEvent("share.read_failed", {host:hostOf(cur.content.sourceUrl), content_kind:cur.content.kind}); }
      if (cur.content.fromKnowledge && !cur.readLogged){ cur.readLogged = true; logEvent("share.read_from_knowledge", {host:hostOf(cur.content.sourceUrl)}); }
      cur.phase = "ready";
      logEvent("share.card_ready", {version:cur.regenerations, level:cur.level, level_source:cur.levelSource, content_nature:cur.extraction.contentNature, fields:(cur.extraction.fields||[]).length, anchors:cur.extraction.anchors.length, fallback:!!cur.extraction.fallback, gap:!!cur.extraction.gapQuestion, container_only:!!cur.extraction.containerOnly, summary:cur.extraction.summary, kept_own:cur.own.length, kept_edits:Object.keys(cur.labels).length});
    } catch(e){
      if (e && e.code==="cancelled") return; if (s !== cur) return;
      cur.error = e; cur.phase = cur.intent ? "ready-err" : "err";
    }
    render();
  }
  function cardFrom(cur, status){
    const card = composeCard(cur); if (status==="preview"){ card.status = "preview"; CARD_SEQ--; }
    card.senderNote = cur.rawNote || (cur.intentSource ? "" : cur.note);
    card.level = cur.level; card.levelSource = cur.levelSource;
    card.hidden = [...cur.hidden, ...cur.suppress]; card.suppress = [...cur.suppress];
    card.labels = Object.assign({}, cur.labels); card.own = cur.own.map(o => Object.assign({}, o));
    if (cur.actionOpts) card.actionOpts = cur.actionOpts.slice();
    card.readStatus = cur.extraction.containerOnly ? "failed" : cur.content.pasted ? "pasted" : cur.content.fromKnowledge ? "knowledge" : "ok";
    return card;
  }
  function sendCard(){
    if (!s || !s.intent || !s.extraction || s.phase!=="ready") return;
    if (s.level==="link") return sendPlain("level_link_only");
    const card = cardFrom(s, "sent");
    logEvent("share.sent_card", {card_id:card.id, primary:card.intent.primary, secondary:card.intent.secondary, edited:!!card.intent.edited, regenerations:card.regenerations, level:card.level, level_source:card.levelSource, hidden:[...s.hidden], edited_keys:Object.keys(card.labels), added:card.own.map(o => ({by:o.by, kind:o.kind})), note_edited:s.rawNote!==s.origNote, items_total:cardItems(card).length, anchors:card.extraction.anchors.length, trigger_kind:s.triggerKind, trigger_mode:STATE.trigger, time_to_send_ms:Math.round(performance.now()-s.openedAt)});
    s = null; sheet.hidden = true; clearDraft(); deliver({kind:"card", card});
  }
  function sendPlain(reason){
    if (!s) return;
    const e = {kind:"plain", note:s.rawNote || "", content:s.content, aiLevel:"link", readStatus: s.extraction && s.extraction.containerOnly ? "failed" : "ok"};
    logEvent("share.sent_plain", {condition:"ai", reason: typeof reason==="string" ? reason : "plain_button", dismissed_card:true, regenerations:s.regenerations, had_card:!!s.extraction, level:s.level, read_failed:e.readStatus==="failed", hidden:[...s.hidden], time_to_send_ms:Math.round(performance.now()-s.openedAt)});
    s = null; sheet.hidden = true; clearDraft(); deliver(e);
  }
  function setLevel(k){
    if (!s || s.level===k) return;
    logEvent("share.ai_level_changed", {from:s.level, to:k, source_before:s.levelSource, content_nature:s.extraction && s.extraction.contentNature});
    s.level = k; s.levelSource = "sender"; s.editing = null; render();
  }
  function toggleItem(key, label, remove){
    if (!s) return;
    if (key.startsWith("opt:")){ const i = +key.slice(4); const arr = currentOpts(); const [v] = arr.splice(i,1); s.actionOpts = arr; s.removedOpts.push(v); logEvent("share.option_removed", {index:i, label}); render(); return; }
    if (remove) s.hidden.add(key); else s.hidden.delete(key);
    logEvent(remove ? "share.field_removed" : "share.field_restored", {key, label, level:s.level, content_nature:s.extraction && s.extraction.contentNature, hidden_count:s.hidden.size});
    render();
  }
  function restoreAll(){ if (!s) return; logEvent("share.field_restored", {key:"*", count:s.hidden.size}); s.hidden.clear(); render(); }
  function restoreOpt(i){ if (!s) return; const [v] = s.removedOpts.splice(i,1); const arr = currentOpts(); arr.push(v); s.actionOpts = arr; logEvent("share.option_restored", {label:v}); render(); }
  function currentOpts(){ if (s.actionOpts) return s.actionOpts.slice(); const c = cardFrom(s, "preview"); return (c.action.payload.options || []).slice(); }
  function startEdit(key){ if (!s) return; s.editing = key; logEvent("share.edit_started", {key}); render(); }
  function cancelEdit(){ if (!s) return; s.editing = null; render(); }
  function saveEdit(key, value){
    if (!s) return;
    const v = String(value||"").trim(); s.editing = null;
    if (key==="opt:new"){ if (v){ const arr = currentOpts(); arr.push(v); s.actionOpts = arr; logEvent("share.option_added", {label:v}); } render(); return; }
    if (key.startsWith("opt:")){ const i = +key.slice(4), arr = currentOpts(); if (v && arr[i]!==v){ logEvent("share.field_edited", {key, from:arr[i], to:v}); arr[i] = v; s.actionOpts = arr; } render(); return; }
    if (key.startsWith("o:")){ const o = s.own.find(x => x.id===key.slice(2)); if (o && v && v!==o.label){ logEvent("share.field_edited", {key, from:o.label, to:v, own:true}); o.label = v; } render(); return; }
    const item = cardItems(cardFrom(s, "preview")).find(i => i.key===key);
    const orig = key==="summary" ? s.extraction.summary : item ? (item.type==="field" ? item.field.label : item.label) : "";
    if (!v){ render(); return; }
    if (v===orig){ delete s.labels[key]; render(); return; }
    if (s.labels[key]!==v){ logEvent("share.field_edited", {key, from:s.labels[key]!=null ? s.labels[key] : orig, to:v, level:s.level}); s.labels[key] = v; }
    render();
  }
  function revert(key){ if (!s) return; logEvent("share.field_reverted", {key, from:s.labels[key]}); delete s.labels[key]; render(); }
  async function addItem(text, mode){
    if (!s) return;
    const v = String(text||"").trim(); if (!v){ const x = document.getElementById("add-inp"); if (x) x.focus(); return; }
    const ad = s.adding;
    if (mode==="manual"){
      s.own.push({id:newId("o"), kind:"other", label:v, by:"sender"});
      logEvent("share.field_added", {method:"manual", label:v, level:s.level});
      ad.text = ""; ad.msg = ""; ad.err = false; render(); return;
    }
    const cur = s; ad.busy = true; ad.msg = ""; ad.err = false; render();
    const existing = cardItems(cardFrom(cur, "preview")).map(i => cur.labels[i.key]!=null ? cur.labels[i.key] : (i.type==="field" ? i.field.label : i.label));
    try {
      const r = await askAdd(v, cur.rawNote || cur.note, cur.intent, cur.content, existing, {fresh:true});
      if (s !== cur) return;
      r.fields.forEach(f => cur.own.push({id:newId("o"), kind:f.kind, label:f.label, by:"ai_request", request:v}));
      logEvent("share.field_added", {method:"ai", request:v, added:r.fields.map(f => f.label), note:r.note});
      ad.busy = false;
      if (r.fields.length){ ad.text = ""; ad.msg = ""; }
      else { ad.msg = r.note || "Nothing on the page answers that. Add it yourself instead."; ad.err = true; }
    } catch(e){
      if (s !== cur) return;
      ad.busy = false; ad.err = true; ad.msg = errCopy(e);
    }
    render();
  }
  function updateFromNote(){
    if (!s) return;
    const v = s.noteDraft.trim();
    logEvent("share.note_edited", {from:s.rawNote, to:v});
    s.rawNote = v; if (!s.intentSource) s.note = v; else if (v) { s.note = v; s.intentSource = null; }
    s.regenerations++; run({fresh:true});
  }
  function usePasted(){
    if (!s) return;
    const t = s.pasteText.trim(); if (!t) return;
    const parts = t.split(/\n+|(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean).slice(0,40);
    s.content = Object.assign({}, s.content, {units:parts.map((x,i) => ({unitId:"p"+(i+1), paragraphIndex:i+1, text:x.slice(0,400)})), containerOnly:false, knowledgeTried:true, pasted:true, fromKnowledge:false});
    logEvent("share.read_fallback_pasted", {chars:t.length, units:parts.length});
    s.levelSource = "default"; run({fresh:true, keepIntent:true});
  }
  function changeIntent(code, method){
    const it = s.intent; s.regenerations++; s.picking = false; s.pickAll = false;
    logEvent("share.intent_changed", {from:it.primary, to:code, method, n:s.regenerations});
    run({fresh:true, override:{primary:code, secondary:null, intentLine:""}});
  }
  function picker(){
    const it = s.intent, other = otherOf().name;
    const alts = (it.alternatives||[]).filter(c => c!==it.primary).slice(0,2);
    const row = (c, method) => h("button",{class:"pk", type:"button", "data-track":"share.intent_pick", onclick:() => changeIntent(c, method)},
      h("b",{class:TYPES[c].cls}, TYPES[c].label), h("span",null, "You want " + other + " to " + TYPES[c].def.replace(/the sender's/g,"your").replace(/the sender/g,"you")));
    const box = h("div",{class:"picker"}, ...alts.map(c => row(c, "alternative")));
    if (s.pickAll) TYPE_ORDER.filter(c => c!==it.primary && !alts.includes(c) && c!=="OTHER").forEach(c => box.append(row(c, "list")));
    else box.append(h("button",{class:"link", type:"button", style:"align-self:flex-start;padding:4px 8px", "data-track":"share.intent_more", onclick:() => { s.pickAll = true; logEvent("share.intent_more", {}); render(); }}, "More"));
    const own = h("input",{class:"inp", id:"pk-own", placeholder:"Or say what you mean"});
    const use = () => { const v = own.value.trim(); if (!v) return; s.regenerations++; s.picking = false; logEvent("share.intent_changed", {from:it.primary, to:null, method:"sentence", text:v, n:s.regenerations}); s.gapAsked = true; run({fresh:true, clarification:v}); };
    own.addEventListener("keydown", (e) => { if (e.key==="Enter"){ e.preventDefault(); use(); } });
    box.append(h("div",{class:"pk-own"}, own, h("button",{class:"btn", type:"button", "data-track":"share.intent_sentence", onclick:use}, "Use")));
    return box;
  }
  function render(){
    if (!s){ sheet.hidden = true; return; }
    const other = otherOf().name;
    const busy = s.phase==="intent" || s.phase==="extract" || s.phase==="knowledge";
    const body = h("div",{class:"sh-body"});
    if (s.origNote==null) s.origNote = s.rawNote;
    const ta = h("textarea",{class:"note-ed", id:"note-ed", rows:"1", placeholder:"Add a message", "aria-label":"Your message", "data-track":"share.note"});
    ta.value = s.noteDraft;
    const dirty = s.noteDraft.trim() !== (s.rawNote||"");
    const upd = h("button",{class:"btn", type:"button", hidden:!dirty, disabled:busy, "data-track":"share.note_update", onclick:updateFromNote}, "Update card");
    ta.addEventListener("input", () => { s.noteDraft = ta.value; ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; const d = s.noteDraft.trim() !== (s.rawNote||""); upd.hidden = !d; });
    ta.addEventListener("keydown", (e) => { if (e.key==="Enter" && !e.shiftKey && !e.isComposing){ e.preventDefault(); if (!upd.hidden && !busy) updateFromNote(); } });
    setTimeout(() => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; }, 0);
    body.append(h("div",{class:"note-row"}, ta, upd));
    const ex = s.extraction;
    if (s.intent || ex){
      const row = h("div",{class:"lvl"});
      if (s.intent){
        const it = s.intent, t = TYPES[it.primary];
        row.append(h("button",{class:"ipick "+t.cls, type:"button", title:"Tap to change", "aria-expanded":String(!!s.picking), "data-track":"share.intent_open", disabled:busy,
          onclick:() => { s.picking = !s.picking; logEvent(s.picking ? "share.intent_picker_open" : "share.intent_picker_close", {primary:it.primary}); render(); }}, h("span",{class:"dot2 "+t.cls, "aria-hidden":"true"}), t.label, h("span",{class:"car","aria-hidden":"true"}, s.picking ? "▴" : "▾")));
      }
      row.append(h("span",{class:"spacer"}));
      if (ex){
        const failed = !!ex.containerOnly;
        row.append(h("div",{class:"seg", role:"group", "aria-label":"Card detail"}, ["full","light","link"].map(k => h("button",{type:"button", "aria-pressed":String(s.level===k), disabled: failed && k!=="link", "data-track":"share.level", onclick:() => setLevel(k)}, LEVELS[k].label))),
          infoTip("Full: summary, details and actions. Light: title and basics only, no plot. Link only: a normal link.", "About card detail", true));
      }
      body.append(row);
      if (s.picking && s.intent) body.append(picker());
    }
    if (busy) body.append(h("div",{class:"state"}, h("span",{class:"spin"}), s.phase==="intent" ? "Reading your message…" : s.phase==="knowledge" ? "Opening the page…" : "Building the card…"));
    if (ex && ex.containerOnly){
      const pt = h("textarea",{class:"inp", id:"paste-in", placeholder:"Paste text from the page, or describe it", "data-track":"share.paste"});
      pt.value = s.pasteText; pt.addEventListener("input", () => { s.pasteText = pt.value; });
      body.append(h("div",{class:"banner fail", role:"status"},
        h("b",null,"Couldn't read " + hostOf(s.content.sourceUrl)),
        h("div",{class:"fallin"}, pt,
          h("div",{class:"erow"},
            h("button",{class:"btn pri", type:"button", "data-track":"share.paste_use", onclick:usePasted}, "Use this"),
            h("button",{class:"btn", type:"button", "data-track":"share.read_retry", onclick:() => { s.content = adapt(s.link); s.content.knowledgeTried = false; KNOW_CACHE.clear(); READ_CACHE.clear(); HOST_OFF = false; logEvent("share.read_retry", {}); run({fresh:true, keepIntent:true}); }}, "Try again")))));
    }
    if (s.error) body.append(h("div",{class:"state err", role:"alert"}, errCopy(s.error)));
    let gq = ex && ex.gapQuestion;
    if (!gq && ex && ex.containerOnly && s.intent && s.intent.confidence==="low")
      gq = ex.gapQuestion = {question:"What do you want " + other + " to get from this?", options:["Let's do this together","I think you'd like it","Just so you know"]};
    if (gq && !s.gapAsked){
      if (!s.gapLogged){ s.gapLogged = true; logEvent("share.gap_shown", {question:gq.question, options:gq.options}); }
      const own = h("input",{class:"inp", id:"gap-own", placeholder:"Or write your own"});
      const answer = (v, source) => { if (!v.trim()) return; s.gapAsked = true; logEvent("share.gap_answered", {answer:v, source}); run({fresh:true, clarification:v}); };
      body.append(h("div",{class:"gap"}, h("div",{class:"q"}, gq.question),
        h("div",{class:"opts"}, gq.options.map(o => h("button",{class:"opt", type:"button", "data-track":"share.gap_option", onclick:() => answer(o, "option")}, o))),
        h("div",{class:"own"}, own, h("button",{class:"btn", type:"button", "data-track":"share.gap_own", onclick:() => answer(own.value, "own")}, "Use"))));
    }
    if (ex){
      const note = s.noteDraft.trim();
      if (s.level==="link") body.append(h("div",{class:"preview"}, itemRows({kind:"plain", note:"", content:s.content}, true)));
      else {
        const card = cardFrom(s, "preview"); card.senderNote = "";
        body.append(h("div",{class:"preview"}, itemRows({kind:"card", card}, true, {editable:true, editing:s.editing, adding:s.adding, removedOpts:s.removedOpts, onRestoreOpt:restoreOpt,
          onToggle:toggleItem, onRestoreAll:restoreAll, onStartEdit:startEdit, onCancelEdit:cancelEdit, onEdit:saveEdit, onRevert:revert,
          onAdd:addItem, onAddOpen:() => { s.adding.open = true; logEvent("share.add_opened", {}); render(); }, onAddClose:() => { s.adding.open = false; s.adding.msg = ""; render(); }})));
      }
    }
    const ready = s.phase==="ready";
    const keepFocus = document.activeElement && document.activeElement.id==="note-ed";
    const linkOnly = ex && s.level==="link";
    sheet.replaceChildren(
      h("div",{class:"sh-head"},
        h("button",{class:"tbtn l", type:"button", "data-track":"share.close", onclick:() => close("cancel_button")}, "Cancel"),
        h("div",{class:"ttl"}, otherOf().label),
        h("button",{class:"tbtn pri r", type:"button", "data-track": linkOnly ? "share.send_link" : "share.send_card", disabled:!ready || !!s.editing, onclick: linkOnly ? () => sendPlain("level_link_only") : sendCard}, "Send")),
      body);
    if (keepFocus){ const x = document.getElementById("note-ed"); if (x){ x.focus(); try { x.setSelectionRange(x.value.length, x.value.length); } catch(e){} } }
  }
  return {refresh, interceptSend, close};
})();

/* ================= Input wiring ================= */
let inputTimer = null, keys = 0, dels = 0;
function sendNow(){
  if (widget.interceptSend()) return;
  const t = input.value.trim(); if (!t) return;
  startDraft();
  input.value = ""; autoGrow(); syncSend();
  deliver({kind:"text", text:t});
  UI.lastText[UI.chat] = {text:t, time:Date.now()};
}
input.addEventListener("focus", () => { startDraft(); logEvent("compose.focus"); });
input.addEventListener("keydown", (e) => {
  if (e.key==="Backspace" || e.key==="Delete") dels++; else if (e.key.length===1) keys++;
  if (e.key==="Enter" && !e.shiftKey && !e.isComposing){ e.preventDefault(); logEvent("ui.key", {key:"Enter", target:"composer"}); sendNow(); }
});
input.addEventListener("input", () => {
  autoGrow(); syncSend(); widget.refresh(); startDraft();
  clearTimeout(inputTimer);
  inputTimer = setTimeout(() => {
    const text = input.value, m = text.match(URL_RE);
    logEvent("compose.input", {text, length:text.length, keys, deletes:dels}); keys = 0; dels = 0;
    if (m) logEvent("share.link_detected", {url:m[0], host:hostOf(m[0]), with_text:!!text.replace(URL_RE,"").trim(), attachment:!!UI.attachment});
  }, 500);
});
input.addEventListener("paste", (e) => { const t = (e.clipboardData && e.clipboardData.getData("text")) || ""; const m = t.match(URL_RE); startDraft(); logEvent("compose.paste", {length:t.length, has_url:!!m, url:m ? m[0] : null}); });
$("#send").addEventListener("click", sendNow);
$("#search").addEventListener("input", renderSide);

/* Every click, with a stable target name. */
document.addEventListener("click", (e) => {
  const el = e.target.closest("button, a, input, select, textarea, [data-track], .cue, .anc");
  if (!el) return;
  const target = el.getAttribute("data-track") || el.getAttribute("aria-label") || (el.id ? "#" + el.id : "") || (el.tagName.toLowerCase() + ":" + (el.textContent||"").trim().slice(0,40));
  logEvent("ui.click", {target, x:Math.round(e.clientX), y:Math.round(e.clientY), viewport:innerWidth+"x"+innerHeight});
}, true);

/* ================= Popovers ================= */
const plusmenu = $("#plusmenu"), studymenu = $("#studymenu");
function closePops(){ plusmenu.hidden = true; studymenu.hidden = true; $("#plusbtn").setAttribute("aria-expanded","false"); $("#studybtn").setAttribute("aria-expanded","false"); }
function fillScenario(sc){
  startDraft();
  UI.attachment = sc.photo ? {ref:sc.photo, label:"Photo · matcha latte"} : null;
  input.value = sc.photo ? sc.msg : (sc.msg ? sc.msg + " " : "") + sc.url;
  closePops(); autoGrow(); renderAttach(); syncSend(); widget.refresh(); input.focus();
  logEvent("compose.sample_loaded", {scenario:sc.id, expected:sc.exp});
}
plusmenu.append(
  h("button",{class:"it", type:"button", "data-track":"compose.photo", onclick:() => { startDraft(); UI.attachment = {ref:"photo:la-prima-matcha", label:"Photo · matcha latte"}; logEvent("compose.attach", {ref:UI.attachment.ref}); closePops(); renderAttach(); syncSend(); widget.refresh(); input.focus(); }},
    h("span",{class:"m"},"Photo"), h("span",{class:"s"},"Matcha latte at La Prima")),
  h("hr"),
  h("div",{class:"ph"},"Sample shares"),
  ...SCENARIOS.map(sc => h("button",{class:"it", type:"button", "data-track":"compose.sample", onclick:() => fillScenario(sc)},
    h("span",{class:"m"}, sc.msg || "(no message, just a link)"),
    h("span",{class:"s"}, h("span",{class:"mono"}, sc.id), h("span",{class:"tc "+TYPES[sc.exp].cls}, sc.exp), sc.note ? sc.note : null, sc.photo ? "photo" : hostOf(sc.url)))));
$("#plusbtn").addEventListener("click", (e) => { e.stopPropagation(); const was = plusmenu.hidden; closePops(); plusmenu.hidden = !was; $("#plusbtn").setAttribute("aria-expanded", String(was)); if (was){ startDraft(); logEvent("compose.plus_open"); } });
$("#studybtn").addEventListener("click", (e) => { e.stopPropagation(); const was = studymenu.hidden; closePops(); studymenu.hidden = !was; $("#studybtn").setAttribute("aria-expanded", String(was)); updateCounts(); });
for (const p of [plusmenu, studymenu]) p.addEventListener("click", (e) => e.stopPropagation());
document.addEventListener("click", closePops);
document.addEventListener("keydown", (e) => { if (e.key==="Escape"){ closePops(); logEvent("ui.key", {key:"Escape"}); } });
for (const r of document.querySelectorAll('input[name="cond"]')) r.addEventListener("change", () => { STATE.cond = r.value; widget.close(); logEvent("study.condition_changed", {value:STATE.cond, by:"menu"}); });
for (const r of document.querySelectorAll('input[name="trig"]')) r.addEventListener("change", () => { STATE.trigger = r.value; widget.close(); widget.refresh(); logEvent("study.trigger_changed", {value:STATE.trigger}); });
for (const r of document.querySelectorAll('input[name="tier"]')) r.addEventListener("change", () => { STATE.tier = r.value; logEvent("study.tier_changed", {value:STATE.tier}); });
function newChat(){ closePops(); closeProfile(); renderSetup(); setupEl.hidden = false; loadSaved(); }
$("#newsetup").addEventListener("click", newChat);
$("#devnew").addEventListener("click", newChat);
/* Developer mode: Shift+D opens a PIN prompt (the moderator PIN, checked by the server).
   Moderator panel: Shift+M toggles the panel (no PIN needed). */
const pinRow = $("#pinrow"), pinIn = $("#pinin"), pinErr = $("#pinerr");
function showDevPin(){
  studymenu.hidden = false; // open the menu so the PIN field is visible
  pinRow.hidden = false; pinErr.textContent = ""; pinIn.value = "";
  setTimeout(() => pinIn.focus(), 0);
}
document.addEventListener("keydown", (e) => {
  if (e.shiftKey && e.key==="M" && !e.ctrlKey && !e.metaKey){
    // Don't trigger when typing in an input
    if (document.activeElement && (document.activeElement.tagName==="INPUT"||document.activeElement.tagName==="TEXTAREA"||document.activeElement.tagName==="SELECT")) return;
    e.preventDefault(); toggleModPanel();
  }
  if (e.shiftKey && e.key==="D" && !e.ctrlKey && !e.metaKey){
    if (document.activeElement && (document.activeElement.tagName==="INPUT"||document.activeElement.tagName==="TEXTAREA"||document.activeElement.tagName==="SELECT")) return;
    e.preventDefault();
    if (MODE.dev){ exitDev(); }
    else if (OWNER.yes){ enterDev(); }
    else { showDevPin(); }
  }
});
/* Keep the legacy checkbox wired (for the ⋯ menu, hidden from participants). */
const _devToggle = document.getElementById("devtoggle");
if (_devToggle) _devToggle.addEventListener("change", (e) => {
  if (!e.target.checked){ exitDev(); return; }
  if (OWNER.yes){ enterDev(); return; }
  e.target.checked = false; showDevPin();
});
async function unlockDev(){
  const pin = pinIn.value.trim(); if (!pin) return;
  try { await NET.unlockDev(pin); OWNER.yes = true; pinRow.hidden = true; if (_devToggle) _devToggle.checked = true; logEvent("dev.unlocked", {}); enterDev(); }
  catch(e){ pinErr.textContent = e && e.code==="forbidden" ? "Wrong PIN." : "Couldn't check the PIN."; logEvent("dev.unlock_failed", {code:e && e.code}); }
}
$("#pinok").addEventListener("click", unlockDev);
pinIn.addEventListener("keydown", (e) => { if (e.key==="Enter"){ e.preventDefault(); unlockDev(); } });
function clearInputs(){ input.value = ""; UI.attachment = null; autoGrow(); }

/* Download everything saved for this session (developer mode; the server reads it back from the database). */
$("#dl").addEventListener("click", async () => {
  const btn = $("#dl"), note = $("#evcount");
  if (!WS.id) return;
  flushEvents();
  btn.disabled = true; note.textContent = "Collecting saved data…";
  try {
    await new Promise(r => setTimeout(r, 400));
    const out = await NET.dev("export", {id:WS.id});
    const blob = new Blob([JSON.stringify(out, null, 2)], {type:"application/json"});
    const a = h("a",{href:URL.createObjectURL(blob), download:"sharecard-" + (WS.me ? WS.me.pid : "data") + "-" + new Date().toISOString().slice(0,10) + ".json"});
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    logEvent("data.downloaded", {messages:(out.messages||[]).length, events:(out.events||[]).length});
    updateCounts();
  } catch(e){ note.textContent = "Download didn't finish. Try again."; }
  finally { btn.disabled = false; }
});

/* ================= Boot ================= */
{ const r = document.getElementById(STATE.tier==="quick" ? "tier-q" : "tier-d"); if (r) r.checked = true; }
if (OWNER.yes) $("#devtoggle").checked = false;
resendPending();
renderSetup();
loadSaved();

