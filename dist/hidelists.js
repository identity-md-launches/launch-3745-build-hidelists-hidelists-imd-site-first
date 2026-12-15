/*! hidelists.js 1 - one file, no dependencies.
 * Public lists of onchain messages to hide. Each site chooses its lists and its own rules;
 * nothing onchain changes. Add it with:
 *   <script src="hidelists.js" data-lists="/lists/example.json" defer></script>
 * Settings (attributes on this script tag):
 *   data-lists   list URLs, comma separated. Hidden if any list hides it; reviewed once any list
 *                has checked past its block.
 *   data-tokens  optional ERC-20 or NFT contracts on Ethereum whose holders count, each with an
 *                optional minimum in whole tokens: "0xabc...:1, 0xdef..." (none: any balance).
 *   data-show    "all" (default): everything until a list hides it. "holders-first": holders at
 *                once, others after review. "holders-only": only holders. A list's hide wins always.
 * API: hidelists.check(ref, author, block[, contract]) -> Promise<{action: "show"|"hide", reason}>
 *      hidelists.line(answers) -> one line of counts for what is not shown, or "".
 * It calls only the lists, a public RPC and imd's public schedule status. No analytics, no wallet,
 * no transaction, no shown balance. List and note text is set as text, never as HTML.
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
      return { kind: str(s.kind), chain: chainOf(s.chain), contract: str(s.contract).toLowerCase(), checked: isFinite(c) ? c : -1 };
    });
    var hides = {};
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
        .then(function (j) { return normList(url, j); }, function () { return null; })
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
    var m = /^eip155:(\d+):tx:(0x[0-9a-f]+)#(\d+)$/.exec(ref);
    if (m) return { ref: ref, chain: m[1], contract: ADDR.test(str(contract).toLowerCase()) ? str(contract).toLowerCase() : "" };
    m = /^eip155:(\d+):(0x[0-9a-f]{40})\/(.+)$/.exec(ref);
    if (m) return { ref: ref, chain: m[1], contract: m[2] };
    return { ref: ref, chain: "", contract: "" };
  }
  function reviewed(lists, p, block) {
    var b = Number(block);
    if (!p.chain || !isFinite(b)) return false;
    return lists.some(function (l) {
      return l.sources.some(function (s) {
        return s.chain === p.chain && (!p.contract || s.contract === p.contract) && s.checked >= b;
      });
    });
  }

  // ---- Holders: balanceOf and decimals by eth_call ----
  function rpc(method, params) {
    var i = 0;
    function attempt() {
      return Promise.resolve().then(function () {
        return G.fetch(RPCS[i], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params }) });
      }).then(function (r) { if (!r.ok) throw new Error("RPC " + r.status); return r.json(); })
        .then(function (j) { if (!j || j.error) throw new Error("RPC error"); return j.result; })
        .catch(function (e) { if (++i < RPCS.length) return attempt(); throw e; });
    }
    return attempt();
  }
  function uint(hex) { hex = str(hex); if (!/^0x[0-9a-f]+$/i.test(hex)) throw new Error("bad result"); return BigInt(hex.slice(0, 66)); }
  var decimalsCache = {}, holderCache = {};
  function decimals(token) {
    if (!decimalsCache[token]) decimalsCache[token] = rpc("eth_call", [{ to: token, data: "0x313ce567" }, "latest"])
      .then(function (r) { var d = uint(r); return d > BigInt(255) ? BigInt(0) : d; }, function () { return BigInt(0); })
      .catch(function () { return BigInt(0); });
    return decimalsCache[token];
  }
  function holds(token, author) {
    var data = "0x70a08231" + author.slice(2).padStart(64, "0");
    return rpc("eth_call", [{ to: token.contract, data: data }, "latest"]).then(function (r) {
      var bal = uint(r);
      if (token.min === BigInt(0)) return bal > BigInt(0);
      return decimals(token.contract).then(function (d) { return bal >= token.min * (BigInt(10) ** d); });
    }).catch(function () { return false; });
  }
  function isHolder(author) {
    author = str(author).trim().toLowerCase();
    if (!ADDR.test(author) || !settings.tokens.length) return Promise.resolve(false);
    if (!holderCache[author]) holderCache[author] = Promise.all(settings.tokens.map(function (t) { return holds(t, author); }))
      .then(function (rs) { return rs.some(Boolean); });
    return holderCache[author];
  }

  // ---- check ----
  function check(ref, author, block, contract) {
    return load().then(function (st) {
      var p = parseRef(ref, contract);
      for (var i = 0; i < st.lists.length; i++) {
        var r = st.lists[i].hides[p.ref];
        if (r) return { action: "hide", reason: r };
      }
      if (settings.show === "all") return { action: "show", reason: "" };
      var rev = reviewed(st.lists, p, block);
      return isHolder(author).then(function (h) {
        if (h) return { action: "show", reason: "" };
        if (settings.show === "holders-only") return { action: "hide", reason: "not a holder" };
        return rev ? { action: "show", reason: "" } : { action: "hide", reason: "waiting for review" };
      });
    });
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
    if (!runsCache[id]) runsCache[id] = Promise.resolve().then(function () { return G.fetch(SCHEDULES + id); })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) { var n = j && j.runs && Number(j.runs.remaining); return isFinite(n) && n >= 0 ? Math.floor(n) : null; })
      .catch(function () { return null; });
    return runsCache[id];
  }
  function noWayIn(root) {
    if (root.__hidelistsNote) return;
    var p = el("p", NO_WAY_IN); p.className = "hl-line";
    root.__hidelistsNote = p;
    if (root.parentNode) root.parentNode.insertBefore(p, root.nextSibling);
  }
  function wrap(root) {
    var t = root.__sidenotes;
    if (!t || t.__hidelists) return !!t;
    if (!Array.isArray(t.notes) || typeof t.render !== "function") { noWayIn(root); return true; }
    var orig = t.render, answers = {}, pending = {};
    var box = el("div"); box.className = "hl-line";
    var counts = el("p"); box.appendChild(counts);
    var runs = el("p"); box.appendChild(runs);
    var contract = sidenotesContract();
    t.__hidelists = true;
    t.render = function () {
      var self = this, all = this.notes, need = 0;
      all.forEach(function (n) {
        if (n.kind !== 0 || answers[n.id] || pending[n.id]) return;
        need++; pending[n.id] = true;
        check(noteRef(contract, n.id), n.author, n.block).then(function (a) { answers[n.id] = a; }, function () {
          answers[n.id] = { action: "hide", reason: "waiting for review" };
        }).then(function () { delete pending[n.id]; if (!Object.keys(pending).length) self.render(); });
      });
      // Only notes check() shows are drawn; likes and the author's own hides pass through.
      this.notes = all.filter(function (n) { return n.kind !== 0 || (answers[n.id] && answers[n.id].action === "show"); });
      try { orig.apply(this, arguments); } finally { this.notes = all; }
      // Count only what the lists keep from view: a note its own author hid (kind 2 from the same
      // author, as sidenotes.js reads it) is not drawn either way and is not counted.
      var byId = {}, authorHid = {};
      all.forEach(function (n) { byId[n.id] = n; });
      all.forEach(function (n) { if (n.kind === 2 && byId[n.parent] && byId[n.parent].author === n.author) authorHid[n.parent] = 1; });
      var shown = all.filter(function (n) { return n.kind === 0 && answers[n.id] && !authorHid[n.id]; }).map(function (n) { return answers[n.id]; });
      var waiting = Object.keys(pending).length;
      counts.textContent = line(shown) || (waiting ? "Checking " + waiting + (waiting === 1 ? " note" : " notes") + " against the lists." : "");
      if (!box.parentNode || box.parentNode !== root) root.insertBefore(box, this.paging && this.paging.parentNode === root ? this.paging : null);
      drawRuns(runs);
    };
    t.render();
    return true;
  }
  function drawRuns(host) {
    load().then(function (st) {
      var ls = st.lists.filter(function (l) { return l.schedule; });
      return Promise.all(ls.map(function (l) { return runsLeft(l.schedule).then(function (n) { return { l: l, n: n }; }); }));
    }).then(function (rs) {
      host.textContent = "";
      rs.forEach(function (r, i) {
        if (i) host.appendChild(doc.createTextNode(" · "));
        var a = el("a", r.l.name + ": " + (r.n == null ? "runs left unknown" : r.n + (r.n === 1 ? " run left" : " runs left")));
        a.href = HEARTBEATS + r.l.schedule;
        host.appendChild(a);
      });
    });
  }
  function scan(tries) {
    var nodes = doc.querySelectorAll("[data-sidenotes]"), waiting = [];
    for (var i = 0; i < nodes.length; i++) if (!wrap(nodes[i])) waiting.push(nodes[i]);
    if (!waiting.length) return;
    if (tries > 0) { setTimeout(function () { scan(tries - 1); }, 250); return; }
    waiting.forEach(noWayIn);
  }

  var api = { version: VERSION, check: check, line: line, settings: settings };
  G.hidelists = api;
  if (doc && doc.querySelectorAll) {
    var start = function () { scan(20); };
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { setTimeout(start, 0); });
    else setTimeout(start, 0);
  }
})(globalThis);
