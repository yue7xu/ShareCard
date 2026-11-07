"use strict";
/* Network client: the only place the page talks to the server.
   - NET.token: this session's signed token (one per participant session); sent with every write.
   - NET.devToken: moderator token after the PIN unlock; kept for this browser tab only. */
const NET = (function(){
  const DEV_KEY = "intentshare4.dev";
  let devToken = null;
  try { devToken = sessionStorage.getItem(DEV_KEY); } catch(e){}

  async function call(path, body, opts){
    opts = opts || {};
    const headers = {"Content-Type":"application/json"};
    const tok = opts.token !== undefined ? opts.token : api.token;
    if (tok) headers["Authorization"] = "Session " + tok;
    if (opts.dev && devToken) headers["X-Dev-Token"] = devToken;
    let res;
    try { res = await fetch(path, {method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body), signal: opts.signal, cache:"no-store"}); }
    catch(e){ if (e && e.name === "AbortError") throw {code:"cancelled"}; throw {code:"unavailable"}; }
    let data = null; try { data = await res.json(); } catch(e){}
    if (!res.ok) throw {code:(data && data.error) || (res.status === 403 ? "forbidden" : "server_error"), status:res.status, detail:data && data.detail};
    return data;
  }

  const api = {
    token: null,
    lastModel: null,
    health(){ return call("/api/health").catch(() => null); },
    hasDevToken(){ return !!devToken; },
    async unlockDev(pin){
      const r = await call("/api/dev/unlock", {pin}, {token:null});
      devToken = r.devToken; try { sessionStorage.setItem(DEV_KEY, devToken); } catch(e){}
      return true;
    },
    /* AI: task = intent | card | add_detail | page_knowledge */
    async ai(task, input, opts){
      opts = opts || {};
      const r = await call("/api/ai/" + task, {input, tier:opts.tier, meta:opts.meta}, {signal:opts.signal});
      api.lastModel = r.model;
      return r.output;
    },
    content(url, signal, fresh){ return call("/api/content", {url, fresh:!!fresh}, {signal}); },
    nextPid(kind){ return call("/api/workspace", {op:"next_pid", kind}, {token:null}); },
    createWorkspace(args){ return call("/api/workspace", Object.assign({op:"create"}, args), {token:null, dev:true}); },
    openWorkspace(id, token){ return call("/api/workspace", {op:"open", id}, {token}); },
    /* Writes for the open session: events, message_put, message_patch, workspace_patch, session_start */
    store(op, args, token){ return call("/api/store", {op, args}, token !== undefined ? {token} : {}); },
    /* sendBeacon for the last events when the tab is hidden or closed */
    beacon(events){
      if (!navigator.sendBeacon || !api.token) return false;
      const blob = new Blob([JSON.stringify({token:api.token, events})], {type:"application/json"});
      return navigator.sendBeacon("/api/store/beacon", blob);
    },
    /* Moderator-only: workspace_list, workspace_open, template_put, export */
    dev(op, args){ return call("/api/dev", {op, args}, {dev:true, token:null}); }
  };
  return api;
})();
