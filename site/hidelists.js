/*! hidelists.js v1. Load before sidenotes.js.
 * Settings on this script tag are data-lists, data-tokens and data-show.
 * check(ref, author, block[, emitter]) returns a Promise for {action, reason}.
 * line(answers) formats counts. drawRuns(host) displays schedule links.
 */
(function (G) {
  "use strict";
  var VERSION = 1;
  var RPCS = ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"];
  var SCHEDULES = "https://api.imd.fun/schedules/";
  var HEARTBEATS = "https://explorer.imd.fun/heartbeats/";
  var SIDENOTES = "0x6225e2eacdf209fa4c28c14e645135176b805898";
  var REASONS = ["threat", "doxxing", "scam", "illegal", "spam"];
  var MODES = ["all", "holders-first", "holders-only"];
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var ADDR = /^0x[0-9a-f]{40}$/;
  var NO_WAY_IN = "hidelists: sidenotes.js gives no way in here, so this thread is not filtered.";

  // ---- Settings from this script's own tag ----
  var doc = G.document;
  var me = doc && doc.currentScript;
  function attr(name) { return me && me.getAttribute ? (me.getAttribute(name) || "") : ""; }
  function splitList(s) { return String(s || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean); }
  function parseTokens(s) {
    var out = [];
    splitList(s).forEach(function (part) {
      var m = /^(0x[0-9a-fA-F]{40})(?:\s*:\s*(\d+))?$/.exec(part);
      if (m) out.push({ contract: m[1].toLowerCase(), min: m[2] ? BigInt(m[2]) : BigInt(0) });
    });
    return out;
  }
  var showAttr = attr("data-show").trim().toLowerCase();
  var settings = {
    lists: splitList(attr("data-lists")),
    tokens: parseTokens(attr("data-tokens")),
    show: MODES.indexOf(showAttr) >= 0 ? showAttr : "all",
  };

  // ---- Lists ----
  var loaded = null; // Promise<{lists: [...], skipped: [url]}>
  var state = { lists: [], skipped: [] };
  function str(v) { return v == null ? "" : String(v); }
  function chainOf(v) { var m = /(\d+)$/.exec(str(v).trim()); return m ? m[1] : ""; }
  function normList(url, j) {
    if (!j || typeof j !== "object" || j.hidelists !== 1 || !Array.isArray(j.entries)) return null;
    var sources = (Array.isArray(j.sources) ? j.sources : []).filter(function (s) { return s && typeof s === "object"; }).map(function (s) {
      var c = Number(s.checked);
      return { kind: str(s.kind), chain: chainOf(s.chain), contract: str(s.contract).toLowerCase(), checked: s.checked != null && Number.isSafeInteger(c) && c >= 0 ? c : -1 };
    });
    var hides = Object.create(null);
    j.entries.forEach(function (e) {
      if (!e || typeof e !== "object" || e.action !== "hide" || REASONS.indexOf(e.reason) < 0) return;
      var ref = str(e.ref).trim().toLowerCase();
      if (ref && !hides[ref]) hides[ref] = e.reason;
    });
    var sched = str(j.schedule).trim();
    return { url: url, name: str(j.name) || url, policy: str(j.policy), made: j.made, schedule: UUID.test(sched) ? sched.toLowerCase() : "", sources: sources, hides: hides };
  }
  function load() {
    if (loaded) return loaded;
    loaded = Promise.all(settings.lists.map(function (url) {
      return Promise.resolve().then(function () { return G.fetch(url, { cache: "no-cache" }); })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (j) { return normList(url, j); }).catch(function () { return null; })
        .then(function (l) { return { url: url, list: l }; });
    })).then(function (rs) {
      state = { lists: [], skipped: [] };
      rs.forEach(function (r) { if (r.list) state.lists.push(r.list); else state.skipped.push(r.url); });
      return state;
    });
    return loaded;
  }

  // ---- Refs ----
  // eip155:1:<contract>/<note id>  or  eip155:<chain>:tx:<hash>#<log index>
  function parseRef(ref, contract) {
    ref = str(ref).trim().toLowerCase();
    var m = /^eip155:(\d+):tx:(0x[0-9a-f]{64})#(\d+)$/.exec(ref);
    if (m) return { ref, kind: "events", chain: m[1], tx: m[2], index: Number(m[3]), contract: str(contract).trim().toLowerCase() };
    m = /^eip155:(\d+):(0x[0-9a-f]{40})\/(.+)$/.exec(ref);
    return m ? { ref, kind: "sidenotes", chain: m[1], contract: m[2] } : { ref };
  }

  // An event ref contains no address. Look up the exact Ethereum log only if
  // a review could apply. Other chains need a caller-supplied emitter.
  function reviewed(lists, p, block) {
    const b = Number(block);
    if (!p.chain || block == null || !Number.isSafeInteger(b) || b < 0) return false;
    const sources = lists.flatMap(l => l.sources).filter(s =>
      s.kind === p.kind && s.chain === p.chain && s.checked >= b && ADDR.test(s.contract));
    if (!sources.length) return false;
    const matches = address => sources.some(s => s.contract === address);
    if (p.contract) return matches(p.contract);
    if (!p.tx || p.chain !== "1" || !Number.isSafeInteger(p.index)) return false;
    return rpc("eth_getTransactionReceipt", [p.tx], receipt => {
      if (str(receipt.transactionHash).toLowerCase() !== p.tx || Number(receipt.blockNumber) !== b)
        throw new Error("Wrong receipt");
      const log = receipt.logs.find(l => !l.removed && l.logIndex != null && Number(l.logIndex) === p.index);
      if (!log || !ADDR.test(str(log.address).toLowerCase())) throw new Error("Missing event");
      return matches(log.address.toLowerCase());
    }).catch(() => false);
  }

  // A slow provider must not hold up the next one, even during JSON decoding.
  async function rpc(method, params, decode) {
    for (const url of RPCS) {
      const controller = G.AbortController && new G.AbortController();
      let timer;
      try {
        const request = G.fetch(url, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: controller && controller.signal
        }).then(r => {
          if (!r.ok) throw new Error("RPC " + r.status);
          return r.json();
        });
        const deadline = new Promise((_, reject) => {
          if (!G.setTimeout) return;
          timer = G.setTimeout(() => {
            if (controller) controller.abort();
            reject(new Error("RPC timeout"));
          }, 12000);
          if (timer && timer.unref) timer.unref();
        });
        const reply = await Promise.race([request, deadline]);
        if (!reply || reply.error || reply.result == null) continue;
        return (decode || uint)(reply.result);
      } catch {
        // Try the same read on the next provider.
      } finally {
        if (G.clearTimeout) G.clearTimeout(timer);
      }
    }
    throw new Error("RPC unavailable");
  }
  // One ABI word: exactly 32 bytes of hex. Anything else ("0x", short, long, not hex) is malformed.
  function uint(hex) { hex = str(hex); if (!/^0x[0-9a-f]{64}$/i.test(hex)) throw new Error("bad result"); return BigInt(hex); }
  var decimalsCache = {}, inFlight = new Map();
  // decimals() of an ERC-20, or 0 for a contract positively identified as ERC-721 by ERC-165.
  // A transport failure or malformed result is never read as 0 decimals: the scale stays unknown,
  // the promise rejects and the minimum is not met (fail closed). Unknown is not cached.
  var ERC165 = "0x01ffc9a7", ERC721_ID = "80ac58cd";
  function decimals(token) {
    if (!decimalsCache[token]) decimalsCache[token] = rpc("eth_call", [{ to: token, data: "0x313ce567" }, "latest"])
      .then(function (d) { if (d > BigInt(255)) throw new Error("bad decimals"); return d; })
      .catch(function () {
        return rpc("eth_call", [{ to: token, data: ERC165 + ERC721_ID.padEnd(64, "0") }, "latest"]).then(function (r) {
          if (r === BigInt(1)) return BigInt(0);
          throw new Error("decimals unknown");
        });
      })
      .catch(function (e) { delete decimalsCache[token]; throw e; });
    return decimalsCache[token];
  }
  function holds(token, author) {
    var data = "0x70a08231" + author.slice(2).padStart(64, "0");
    return rpc("eth_call", [{ to: token.contract, data: data }, "latest"]).then(function (bal) {
      if (bal === BigInt(0)) return false;
      if (token.min === BigInt(0)) return true; // no minimum: any positive balance, no decimals needed
      return decimals(token.contract).then(function (d) { return bal >= token.min * (BigInt(10) ** d); });
    }).catch(function () { return false; });
  }
  // Accept the first positive answer without waiting for slower alternatives.
  function anyTrue(reads) {
    return Promise.any(reads.map(async read => {
      if (await read) return true;
      throw new Error("No match");
    })).catch(() => false);
  }
  function isHolder(author) {
    author = str(author).trim().toLowerCase();
    if (!ADDR.test(author) || !settings.tokens.length) return Promise.resolve(false);
    if (!inFlight.has(author)) {
      const active = anyTrue(settings.tokens.map(t => holds(t, author)));
      inFlight.set(author, active.finally(() => inFlight.delete(author)));
    }
    return inFlight.get(author);
  }

  async function check(ref, author, block, contract) {
    const st = await load();
    const p = parseRef(ref, contract);
    for (const list of st.lists) {
      const reason = list.hides[p.ref];
      if (reason) return { action: "hide", reason };
    }
    const show = { action: "show", reason: "" };
    if (settings.show === "all") return show;
    if (settings.show === "holders-only")
      return await isHolder(author) ? show : { action: "hide", reason: "not a holder" };
    const review = reviewed(st.lists, p, block);
    if (review === true || await anyTrue([review, isHolder(author)])) return show;
    return { action: "hide", reason: "waiting for review" };
  }

  // ---- line: one line of counts, no reveal ----
  function line(answers) {
    var hidden = 0, reasons = {}, waiting = 0, notHolder = 0, parts = [];
    (Array.isArray(answers) ? answers : []).forEach(function (a) {
      if (!a || a.action !== "hide") return;
      if (a.reason === "waiting for review") waiting++;
      else if (a.reason === "not a holder") notHolder++;
      else { hidden++; reasons[a.reason] = 1; }
    });
    if (hidden) {
      var rs = REASONS.filter(function (r) { return reasons[r]; });
      parts.push(hidden + (hidden === 1 ? " note" : " notes") + " hidden" + (rs.length ? ": " + rs.join(", ") : ""));
    }
    if (waiting) parts.push(waiting + " waiting for review");
    if (notHolder) parts.push(notHolder + (notHolder === 1 ? " not from a holder" : " not from holders"));
    if (state.skipped.length) parts.push((state.skipped.length === 1 ? "list skipped: " : "lists skipped: ") + state.skipped.join(", "));
    return parts.join("; ");
  }

  // ---- sidenotes.js threads ----
  function el(tag, text) { var e = doc.createElement(tag); if (text != null) e.textContent = text; return e; }
  function noteRef(contract, id) { return "eip155:1:" + contract + "/" + str(id).toLowerCase(); }
  function sidenotesContract() {
    var c = G.Sidenotes && G.Sidenotes.config && str(G.Sidenotes.config.address).toLowerCase();
    return ADDR.test(c || "") ? c : SIDENOTES;
  }
  var runsCache = {};
  function runsLeft(id) {
    if (!runsCache[id]) runsCache[id] = Promise.resolve().then(function () { return G.fetch(SCHEDULES + id, G.AbortSignal?.timeout ? { signal: G.AbortSignal.timeout(12000) } : {}); })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      // Only a whole number >= 0 counts; missing, null, strings, fractions and the rest are unknown.
      .then(function (j) { var n = j && typeof j === "object" && j.runs && typeof j.runs === "object" ? j.runs.remaining : null; return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null; })
      .catch(function () { return null; });
    return runsCache[id];
  }
  function noWayIn(root) {
    if (root.__hidelistsNote) return;
    var p = el("p", NO_WAY_IN); p.className = "hl-line";
    root.__hidelistsNote = p;
    if (root.parentNode) root.parentNode.insertBefore(p, root.nextSibling);
  }
  // A thread element found before sidenotes.js has set it up is masked (hidden) until it can be
  // wrapped, so nothing unfiltered is drawn in between. Its prior "hidden" value is kept and put back
  // on success, or after the bounded wait together with the unfiltered-thread line.
  function mask(root) {
    if (root.__hidelistsMask) return;
    root.__hidelistsMask = { prior: root.hidden };
    root.hidden = true;
  }
  function unmask(root) {
    var m = root.__hidelistsMask;
    if (!m) return;
    root.__hidelistsMask = null;
    root.hidden = m.prior;
  }
  function authorRemoved(all) {
    var byId = {}, out = {};
    all.forEach(function (n) { byId[n.id] = n; });
    all.forEach(function (n) { if (n.kind === 2 && byId[n.parent] && byId[n.parent].author === n.author) out[n.parent] = 1; });
    return out;
  }
  function wrap(root) {
    var t = root.__sidenotes;
    if (!t) return false;
    if (t.__hidelists) { unmask(root); return true; }
    if (!Array.isArray(t.notes) || typeof t.render !== "function") { unmask(root); noWayIn(root); return true; }
    var orig = t.render, answers = {}, pending = {}, queued = false;
    var box = el("div"); box.className = "hl-line";
    var counts = el("p"); box.appendChild(counts);
    var runs = el("p"); box.appendChild(runs);
    var contract = sidenotesContract();
    t.__hidelists = true;
    // A render from Sidenotes can bring new messages or changed holdings.
    // Our own partial redraws reuse the answers from that render.
    t.render = function () {
      if (settings.show !== "all") answers = {};
      paint();
    };
    function settle(id, answer) {
      delete pending[id];
      answers[id] = answer;
      if (queued) return;
      queued = true;
      Promise.resolve().then(() => { queued = false; paint(); });
    }
    function paint() {
      const all = t.notes;
      const removed = authorRemoved(all);
      const decided = [];
      let waiting = 0;
      const visible = all.filter(n => {
        if (n.kind !== 0) return true;
        if (removed[n.id]) return false;
        if (answers[n.id]) {
          decided.push(answers[n.id]);
          return answers[n.id].action === "show";
        }
        waiting++;
        if (!pending[n.id]) {
          pending[n.id] = true;
          check(noteRef(contract, n.id), n.author, n.block).then(
            answer => settle(n.id, answer),
            () => settle(n.id, { action: "hide", reason: "waiting for review" })
          );
        }
        return false;
      });
      t.notes = visible;
      try { orig.call(t); } finally { t.notes = all; }
      const progress = waiting ? "Checking " + waiting + (waiting === 1 ? " note" : " notes") + " against the lists." : "";
      counts.textContent = [line(decided), progress].filter(Boolean).join(" · ");
      if (box.parentNode !== root) root.insertBefore(box, t.paging && t.paging.parentNode === root ? t.paging : null);
    }
    t.render();
    drawRuns(runs);
    const warning = root.__hidelistsNote;
    if (warning) {
      if (warning.parentNode) warning.parentNode.removeChild(warning);
      delete root.__hidelistsNote;
    }
    unmask(root);
    return true;
  }
  async function drawRuns(host) {
    const st = await load();
    host.textContent = "";
    await Promise.all(st.lists.filter(l => l.schedule).map(async (list, i) => {
      if (i) host.appendChild(doc.createTextNode(" · "));
      const a = el("a", list.name + ": runs left unknown");
      a.href = HEARTBEATS + list.schedule;
      host.appendChild(a);
      const n = await runsLeft(list.schedule);
      if (n !== null) a.textContent = list.name + ": " + n + (n === 1 ? " run left" : " runs left");
    }));
  }
  // Hook a thread element that sidenotes.js has not set up yet: sidenotes.js 1.1 runs
  // "node.__sidenotes = new Thread(node)", and the constructor only draws an empty thread before it
  // starts its (asynchronous) read. A setter on the element wraps the thread synchronously at that
  // assignment, before any note can be drawn.
  function hook(root) {
    if (root.__sidenotes || root.__hidelistsHooked) return;
    root.__hidelistsHooked = true;
    try {
      Object.defineProperty(root, "__sidenotes", {
        configurable: true, enumerable: true,
        get: function () { return undefined; },
        set: function (v) {
          Object.defineProperty(root, "__sidenotes", { value: v, writable: true, configurable: true, enumerable: true });
          wrap(root);
        },
      });
    } catch (e) { /* not hookable: the scan below still finds it */ }
  }
  // Wrap every ready thread now; hook and mask the rest.
  function sweep() {
    var nodes = doc.querySelectorAll("[data-sidenotes]"), waiting = [];
    for (var i = 0; i < nodes.length; i++) if (!wrap(nodes[i])) { hook(nodes[i]); mask(nodes[i]); waiting.push(nodes[i]); }
    return waiting;
  }
  var scanning = false;
  function scan(tries) {
    var waiting = sweep();
    if (!waiting.length) { scanning = false; return; }
    if (tries > 0) { scanning = true; setTimeout(function () { scan(tries - 1); }, 250); return; }
    scanning = false;
    waiting.forEach(function (n) { unmask(n); noWayIn(n); });
  }
  function start() { if (!scanning) scan(20); }
  // hidelists.js before sidenotes.js: sidenotes.js 1.1 assigns window.Sidenotes and then, in the
  // same synchronous run, calls init() on every [data-sidenotes] element. Hooking that assignment
  // installs the element setters first; Sidenotes.init() called later is hooked the same way.
  function hookInit(sn) {
    if (!sn || typeof sn.init !== "function" || sn.init.__hidelists) return;
    var orig = sn.init;
    sn.init = function () { sweep(); var r = orig.apply(this, arguments); start(); return r; };
    sn.init.__hidelists = true;
  }
  function watchSidenotes() {
    if (G.Sidenotes) { hookInit(G.Sidenotes); return; }
    var held;
    try {
      Object.defineProperty(G, "Sidenotes", {
        configurable: true, enumerable: true,
        get: function () { return held; },
        set: function (v) {
          Object.defineProperty(G, "Sidenotes", { value: v, writable: true, configurable: true, enumerable: true });
          held = v;
          sweep();
          hookInit(v);
        },
      });
    } catch (e) { /* fall back to the scan */ }
  }

  var api = { version: VERSION, check: check, line: line, drawRuns: drawRuns, settings: settings };
  G.hidelists = api;
  if (doc && doc.querySelectorAll) {
    watchSidenotes();
    // Synchronously, while this script runs: no timer gap before the first wrap.
    if (doc.readyState === "loading") {
      if (doc.addEventListener) doc.addEventListener("DOMContentLoaded", start);
    } else start();
  }
})(globalThis);
