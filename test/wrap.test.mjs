// site/hidelists.js against the real sidenotes.js 1.1 (test/fixtures/sidenotes-1.1.js.txt, as
// served by https://sidenotes.imd.site/sidenotes.js). Both scripts run in one vm context on a small
// fake DOM; fetch is stubbed and answers the RPC calls sidenotes.js makes with a made-up thread.
// No network, no dependency. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const HL = readFileSync(new URL("../site/hidelists.js", import.meta.url), "utf8");
const SN_JS = readFileSync(new URL("./fixtures/sidenotes-1.1.js.txt", import.meta.url), "utf8");
const SN = "0x6225e2eacdf209fa4c28c14e645135176b805898";
const TOKEN = "0xd34a99bc0f67ae1bbd63c660e6d0b0dd03e263b7";
// hidelists.js asks mevblocker, flashbots, publicnode, drpc in order; the sidenotes.js 1.1 fixture asks
// publicnode, then drpc. rpc1Down takes down the first node of each.
const NODES = ["https://rpc.mevblocker.io", "https://rpc.flashbots.net", "https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"];
const RPC1 = NODES[0], RPC1_SN = NODES[2];
const SCHED = "0b6f2c1e-6a5d-4c8e-9f3a-2d1b7c4e5f60";
const LIST_URL = "/lists/example.json";
const NO_WAY_IN = "hidelists: sidenotes.js gives no way in here, so this thread is not filtered.";
const TARGET = "https://sidenotes.imd.site";
const ADDR = (c) => "0x" + c.repeat(40);
const ID = (n) => "0x" + n.toString(16).padStart(64, "0");
const REF = (n) => `eip155:1:${SN}/${ID(n)}`;
const ZERO = ID(0);

test("fixture is sidenotes.js 1.1 as served", () => {
  const b = readFileSync(new URL("./fixtures/sidenotes-1.1.js.txt", import.meta.url));
  assert.equal(b.length, 30249);
  assert.equal(createHash("sha256").update(b).digest("hex"), "2953ec027229ae37c20d22fcbb68e0833a525d05978ac13b87870bdaac62734f");
});

// ---- a small DOM: what both scripts touch, and innerHTML refused ----
class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag, ownerDocument: doc, childNodes: [], parentNode: null, attrs: {}, _text: "", className: "", id: "" });
    const self = this;
    this.classList = { add(c) { if (!self.className.split(" ").includes(c)) self.className = (self.className + " " + c).trim(); }, contains: (c) => self.className.split(" ").includes(c) };
  }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body || n === this.ownerDocument.head; }
  appendChild(c) { return this.insertBefore(c, null); }
  insertBefore(c, ref) {
    if (c.parentNode) c.parentNode.removeChild(c);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (ref && i < 0) throw new Error("insertBefore: ref is not a child");
    if (i < 0) this.childNodes.push(c); else this.childNodes.splice(i, 0, c);
    c.parentNode = this;
    if (this.ownerDocument.onInsert) this.ownerDocument.onInsert(this, c);
    return c;
  }
  removeChild(c) { const i = this.childNodes.indexOf(c); if (i < 0) throw new Error("not a child"); this.childNodes.splice(i, 1); c.parentNode = null; return c; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get textContent() { return this.tagName === "#text" ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = String(v); }
  set innerHTML(v) { throw new Error("innerHTML used"); }
  get innerHTML() { throw new Error("innerHTML read"); }
  set outerHTML(v) { throw new Error("outerHTML used"); }
  insertAdjacentHTML() { throw new Error("insertAdjacentHTML used"); }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  focus() {}
  all() { return this.childNodes.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) {
    let m;
    if ((m = /^\[([\w-]+)\]$/.exec(sel))) return this.all().filter((n) => n.attrs && m[1] in n.attrs);
    if ((m = /^\.([\w-]+)$/.exec(sel))) return this.all().filter((n) => n.className.split(" ").includes(m[1]));
    throw new Error("selector not in the fake DOM: " + sel);
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

// ---- a made-up thread, served as Note logs ----
function word(n) { return BigInt(n).toString(16).padStart(64, "0"); }
function strWords(s) { const h = Buffer.from(s, "utf8").toString("hex"); return word(Buffer.byteLength(s)) + h.padEnd(Math.ceil(h.length / 64) * 64, "0"); }
function logsOf(notes) {
  const blocks = [...new Set(notes.map((n) => n.block))].sort((a, b) => a - b);
  const byBlock = {};
  notes.forEach((n, i) => {
    const prev = blocks[blocks.indexOf(n.block) - 1] || 0;
    const t = strWords(TARGET), x = strWords(n.text || "");
    const data = "0x" + (n.parent ? ID(n.parent).slice(2) : word(0)) + word(n.kind) + word(prev) + word(0) + word(0) + word(i) +
      word(256) + word(256 + t.length / 2) + t + x;
    (byBlock[n.block] = byBlock[n.block] || []).push({
      address: SN, topics: ["0x" + "11".repeat(32), ID(n.id), "0x" + "0".repeat(24) + n.author.slice(2), "0x" + "22".repeat(32)],
      data, blockNumber: "0x" + n.block.toString(16), logIndex: "0x" + (n.logIndex || 0).toString(16), transactionHash: "0x" + word(1000 + n.id),
    });
  });
  return { byBlock, last: blocks[blocks.length - 1] || 0 };
}

function makeNet({ notes, list, balances = {}, runs = {}, rpc1Down = false, listDelay = false }) {
  const calls = [], methods = [];
  let releaseList = () => {};
  const listGate = listDelay ? new Promise((r) => { releaseList = r; }) : null;
  const thread = logsOf(notes);
  const json = (body, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body });
  const fetch = (url, opts = {}) => {
    calls.push(String(url));
    if (url === LIST_URL) return listGate ? listGate.then(() => json(JSON.parse(JSON.stringify(list())))) : json(JSON.parse(JSON.stringify(list())));
    if (url.startsWith("https://api.imd.fun/schedules/")) {
      const id = url.slice("https://api.imd.fun/schedules/".length);
      return id in runs ? json({ id, runs: { remaining: runs[id] } }) : json({}, 404);
    }
    if ((url === RPC1 || url === RPC1_SN) && rpc1Down) return json({}, 503);
    if (NODES.includes(url)) {
      const { method, params } = JSON.parse(opts.body);
      methods.push(method);
      const ok = (result) => json({ jsonrpc: "2.0", id: 1, result });
      if (method === "eth_getLogs") {
        assert.equal(params[0].address, SN);
        return ok(thread.byBlock[parseInt(params[0].fromBlock, 16)] || []);
      }
      if (method === "eth_getBlockByNumber") return ok({ timestamp: "0x" + (1765000000 + parseInt(params[0], 16) * 12).toString(16) });
      if (method === "eth_gasPrice") return ok("0x3b9aca00");
      if (method === "eth_estimateGas") return ok("0xc350");
      if (method === "eth_call") {
        const { to, data } = params[0];
        if (to === SN) return ok("0x" + word(1) + word(thread.last)); // target(hash): (count?, last block)
        if (to === TOKEN && data.startsWith("0x70a08231")) return ok("0x" + word(balances["0x" + data.slice(-40)] || 0));
        if (to === TOKEN && data === "0x313ce567") return ok("0x" + word(18));
        return json({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "execution reverted" } }); // price feed: no ETH/USD
      }
      return json({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "no " + method } });
    }
    return Promise.reject(new Error("unexpected fetch " + url));
  };
  return { fetch, calls, methods, releaseList: () => releaseList() };
}

// A page: one thread div, sidenotes.js, then hidelists.js (both defer, in that order).
// manual: timers are queued, not run, until runTimers(); between(): called between the two scripts.
function page({ hl = { "data-lists": LIST_URL }, net, hlFirst = false, extraThread = false, manual = false, between = null, rootHidden, lateHidden }) {
  const doc = { readyState: "interactive", visibilityState: "visible" };
  doc.createElement = (t) => new El(String(t).toLowerCase(), doc);
  doc.createTextNode = (t) => { const n = new El("#text", doc); n._text = String(t); return n; };
  doc.head = new El("head", doc); doc.body = new El("body", doc);
  doc.getElementById = (id) => [...doc.head.all(), ...doc.body.all()].find((n) => n.id === id) || null;
  doc.querySelectorAll = (s) => doc.body.querySelectorAll(s);
  doc.querySelector = (s) => doc.body.querySelector(s);
  doc.addEventListener = () => {};
  const root = doc.createElement("div"); root.setAttribute("data-sidenotes", TARGET); doc.body.appendChild(root);
  if (rootHidden !== undefined) root.hidden = rootHidden;
  // Every .sn-text inserted where it can be seen (connected, no hidden ancestor) is recorded.
  const drawn = [];
  doc.onInsert = (parent, c) => {
    if (!parent.isConnected) return;
    for (let n = parent; n; n = n.parentNode) if (n.hidden === true) return;
    for (const x of [c, ...c.all()]) if (x.className && x.className.split(" ").includes("sn-text")) drawn.push(x.textContent);
  };
  const hlTag = doc.createElement("script"); Object.assign(hlTag.attrs, { src: "hidelists.js", ...hl });
  // Timers run soon (hidelists' 250 ms retries, sidenotes' 400 ms estimate) and never hold the process.
  const fast = (f, ms) => { const t = setTimeout(f, ms === 12000 ? ms : Math.min(ms || 0, 5)); t.unref(); return t; };
  const queue = [];
  // The 12 s list deadline is a real (unref'd) timer; only the scan's and sidenotes' timers are queued.
  const queued = (f, ms) => { if (ms === 12000) { const t = setTimeout(f, ms); t.unref(); return t; } queue.push({ f, ms }); return queue.length; };
  const runTimers = () => { const q = queue.splice(0); q.forEach((t) => t.f()); return q.length; };
  const ctx = { fetch: net.fetch, document: doc, setTimeout: manual ? queued : fast, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    TextEncoder, TextDecoder, console, addEventListener: () => {} };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const runHl = () => { doc.currentScript = hlTag; vm.runInContext(HL, ctx, { filename: "hidelists.js" }); doc.currentScript = null; };
  const runSn = () => vm.runInContext(SN_JS, ctx, { filename: "sidenotes.js" });
  let late = null;
  if (hlFirst) { runHl(); if (between) between(root, runTimers); runSn(); } else { runSn(); if (between) between(root); }
  if (extraThread) { late = doc.createElement("div"); late.setAttribute("data-sidenotes", "added-after-init"); if (lateHidden !== undefined) late.hidden = lateHidden; doc.body.appendChild(late); }
  if (!hlFirst) runHl();
  const t = root.__sidenotes;
  const box = () => root.childNodes.find((n) => n.className === "hl-line");
  return until.page = {
    doc, ctx, root, t, late, box, drawn, queue, runTimers,
    texts: () => t.list.querySelectorAll(".sn-text").map((p) => p.textContent),
    item: (text) => t.list.querySelectorAll(".sn-text").find((p) => p.textContent === text).parentNode,
    counts: () => box() && box().childNodes[0].textContent,
  };
}
async function until(fn, what, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    let v; try { v = fn(); } catch { v = false; }
    if (v) { await new Promise((r) => setTimeout(r, 30)); return; }
    if (Date.now() > end) assert.fail("timed out waiting for: " + what + (until.page ? " (line: " + JSON.stringify(until.page.counts()) + ", drawn: " + JSON.stringify(until.page.texts()) + ")" : ""));
    await new Promise((r) => setTimeout(r, 5));
  }
}
function onlyAllowed(calls, schedules = []) {
  const allowed = new Set([LIST_URL, ...NODES, ...schedules.map((s) => "https://api.imd.fun/schedules/" + s)]);
  const bad = [...new Set(calls)].filter((u) => !allowed.has(u));
  assert.deepEqual(bad, [], "only the list, the two RPCs and the schedule status are fetched");
}
const list = (checked, entries, extra = {}) => ({
  hidelists: 1, name: "Example", policy: "/policy/general.txt", made: "2026-12-15", schedule: null,
  sources: [{ kind: "sidenotes", chain: "eip155:1", contract: SN, checked }],
  entries: entries.map(([n, reason]) => ({ ref: REF(n), action: "hide", reason, run: "00000000-0000-4000-8000-000000000001" })),
  ...extra,
});

const A = ADDR("a"), B = ADDR("b"), C = ADDR("c"), D = ADDR("d"), E = ADDR("e"), F = ADDR("f"), H = ADDR("1");

test("data-show all: a hidden note is not drawn, the line reads '1 note hidden: spam' before the paging; likes, author hides and replies", async () => {
  const notes = [
    { id: 1, block: 10, kind: 0, author: A, text: "first note" },
    { id: 2, block: 20, kind: 0, author: B, text: "test note for hidelists: buy now" },
    { id: 3, block: 30, kind: 1, author: C, parent: 1 },          // like on a shown note
    { id: 4, block: 40, kind: 0, author: D, text: "posted by mistake" },
    { id: 5, block: 50, kind: 2, author: D, parent: 4 },          // its author hid it
    { id: 6, block: 60, kind: 0, author: E, parent: 2, text: "a reply to the spam" },
    { id: 7, block: 70, kind: 1, author: F, parent: 2 },          // like on the hidden note
    { id: 8, block: 80, kind: 2, author: F, parent: 1 },          // a hide by someone else: no effect
  ];
  const net = makeNet({ notes, list: () => list(1000, [[2, "spam"]]) });
  const p = page({ net });
  await until(() => p.counts() === "1 note hidden: spam" && p.texts().length === 2, "thread drawn and checked");
  assert.deepEqual(p.texts(), ["a reply to the spam", "first note"]);
  assert.equal(p.t.head.textContent, "2 notes about " + TARGET);
  assert.equal(p.t.notes.length, 8, "sidenotes' own notes are restored after each render");
  // the line sits under the list, before the paging
  const kids = p.root.childNodes;
  assert.ok(kids.indexOf(p.t.list) < kids.indexOf(p.box()) && kids.indexOf(p.box()) < kids.indexOf(p.t.paging));
  assert.equal(kids.indexOf(p.box()) + 1, kids.indexOf(p.t.paging));
  // a like on a shown note still counts
  assert.ok(p.item("first note").childNodes.some((n) => n.textContent === "1 like"));
  // the reply to a hidden note: drawn on its own at the top level, no trace of its parent
  const reply = p.item("a reply to the spam");
  assert.equal(reply.parentNode, p.t.list);
  assert.ok(!p.root.textContent.includes("buy now"));
  assert.ok(!p.root.textContent.includes("posted by mistake"));
  onlyAllowed(net.calls);
});

test("data-show holders-first: a non-holder's note past 'checked' waits for review, and is drawn once 'checked' reaches its block", async () => {
  const notes = [
    { id: 1, block: 90, kind: 0, author: A, text: "reviewed note" },
    { id: 2, block: 150, kind: 0, author: B, text: "new note from a non-holder" },
    { id: 3, block: 160, kind: 0, author: H, text: "new note from a holder" },
    { id: 4, block: 170, kind: 0, author: C, text: "new note its author hid" },
    { id: 5, block: 171, kind: 2, author: C, parent: 4 },
  ];
  const hl = { "data-lists": LIST_URL, "data-show": "holders-first", "data-tokens": TOKEN };
  const net1 = makeNet({ notes, list: () => list(100, []), balances: { [H]: 1n } });
  const p1 = page({ hl, net: net1 });
  await until(() => p1.counts() === "1 waiting for review" && p1.texts().length === 2, "first review state");
  assert.deepEqual(p1.texts(), ["new note from a holder", "reviewed note"]);
  assert.ok(net1.methods.includes("eth_call"));
  onlyAllowed(net1.calls);
  // The list is republished with checked = 150; the next page load draws the note.
  const net2 = makeNet({ notes, list: () => list(150, []), balances: { [H]: 1n } });
  const p2 = page({ hl, net: net2 });
  await until(() => p2.texts().length === 3, "drawn after review");
  assert.deepEqual(p2.texts(), ["new note from a holder", "new note from a non-holder", "reviewed note"]);
  assert.equal(p2.counts(), "");
  onlyAllowed(net2.calls);
});

test("'Show older notes' keeps the rules", async () => {
  const notes = [];
  for (let i = 1; i <= 23; i++) notes.push({ id: i, block: i * 10, kind: 0, author: i % 2 ? A : B, text: "note " + i });
  const net = makeNet({ notes, list: () => list(1000, [[22, "spam"], [2, "scam"]]) });
  const p = page({ net });
  await until(() => p.counts() === "1 note hidden: spam" && p.texts().length === 19, "first page");
  assert.ok(!p.texts().includes("note 22"));
  const more = p.t.paging.all().find((n) => n.tagName === "button");
  assert.equal(more.textContent, "Show older notes");
  assert.equal(p.root.childNodes.indexOf(p.box()) + 1, p.root.childNodes.indexOf(p.t.paging));
  more.onclick();
  await until(() => p.counts() === "2 notes hidden: scam, spam" && p.texts().length === 21, "older page");
  assert.ok(!p.texts().includes("note 2"));
  assert.ok(p.texts().includes("note 1") && p.texts().includes("note 3"));
  assert.equal(p.t.paging.all().length, 0, "history complete: no paging button");
  assert.equal(p.root.childNodes.indexOf(p.box()) + 1, p.root.childNodes.indexOf(p.t.paging));
  onlyAllowed(net.calls);
});

test("a thread element with no __sidenotes gets the one plain line; the real thread is still filtered", async () => {
  const notes = [{ id: 1, block: 10, kind: 0, author: A, text: "hello" }, { id: 2, block: 11, kind: 0, author: B, text: "spam" }];
  const net = makeNet({ notes, list: () => list(1000, [[2, "spam"]]) });
  const p = page({ net, extraThread: true });
  await until(() => p.late.nextSibling && p.late.nextSibling.textContent === NO_WAY_IN, "no-way-in line");
  assert.equal(p.late.__sidenotes, undefined);
  assert.equal(p.late.childNodes.length, 0);
  assert.equal(p.late.nextSibling.tagName, "p");
  assert.equal(p.late.nextSibling.childNodes.length, 0, "one plain line, no markup");
  assert.equal(p.doc.body.all().filter((n) => n.textContent === NO_WAY_IN && n.tagName === "p").length, 1);
  await until(() => p.counts() === "1 note hidden: spam", "real thread filtered");
  assert.deepEqual(p.texts(), ["hello"]);
});

test("hidelists.js before sidenotes.js on the page works the same", async () => {
  const notes = [{ id: 1, block: 10, kind: 0, author: A, text: "hello" }, { id: 2, block: 11, kind: 0, author: B, text: "spam" }];
  const net = makeNet({ notes, list: () => list(1000, [[2, "spam"]]) });
  const p = page({ net, hlFirst: true });
  await until(() => p.counts() === "1 note hidden: spam", "filtered");
  assert.deepEqual(p.texts(), ["hello"]);
});

test("a list name or note text holding <img onerror> stays text; the only addresses fetched are the list, the two RPCs and the schedule status", async () => {
  const evil = "<img src=x onerror=alert(1)>";
  const notes = [{ id: 1, block: 10, kind: 0, author: A, text: evil + " note" }, { id: 2, block: 11, kind: 0, author: B, text: "spam" }];
  const net = makeNet({ notes, list: () => list(1000, [[2, "spam"]], { name: evil + "Mods", schedule: SCHED }), runs: { [SCHED]: 7 }, balances: { [A]: 5n * 10n ** 18n }, rpc1Down: true });
  const p = page({ hl: { "data-lists": LIST_URL, "data-show": "holders-only", "data-tokens": TOKEN + ":1" }, net });
  await until(() => p.box() && p.box().all().some((n) => n.tagName === "a") && p.counts() === "1 note hidden: spam", "runs line");
  assert.deepEqual(p.texts(), [evil + " note"]);
  const a = p.box().all().find((n) => n.tagName === "a");
  assert.equal(a.textContent, "7 runs left", "only the run count is the link");
  assert.ok(p.box().textContent.includes(evil + "Mods: 7 runs left"), "the name is plain text beside the link");
  assert.equal(a.href, "https://explorer.imd.fun/heartbeats/" + SCHED);
  assert.ok(![...p.doc.body.all(), ...p.doc.head.all()].some((n) => n.tagName === "img"), "no element made from text");
  const urls = [...new Set(net.calls)].sort();
  assert.deepEqual(urls, [LIST_URL, "https://api.imd.fun/schedules/" + SCHED, ...NODES].sort());
  onlyAllowed(net.calls, [SCHED]);
});

// ---- no flash: both script orders, fast RPC, delayed list, timers held back ----
const flush = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const visible = (p) => (p.root.hidden === true ? [] : p.texts());
function flashNotes() {
  return [
    { id: 1, block: 10, kind: 0, author: A, text: "first note" },
    { id: 2, block: 20, kind: 0, author: B, text: "test note for hidelists: listed" },
    { id: 3, block: 30, kind: 0, author: C, text: "removed by its author" },
    { id: 4, block: 40, kind: 2, author: C, parent: 3 },
    { id: 5, block: 50, kind: 0, author: D, text: "listed and removed by its author" },
    { id: 6, block: 60, kind: 2, author: D, parent: 5 },
    { id: 7, block: 70, kind: 1, author: E, parent: 1 },
    { id: 8, block: 80, kind: 0, author: E, parent: 1, text: "a reply" },
  ];
}
for (const hlFirst of [false, true]) {
  test(`no listed or pending note is ever visible, ${hlFirst ? "hidelists.js first" : "sidenotes.js first"}; settled count omits author removals`, async () => {
    const net = makeNet({ notes: flashNotes(), list: () => list(1000, [[2, "spam"], [5, "scam"]]), listDelay: true });
    const seen = [];
    const p = page({ net, hlFirst, manual: true, rootHidden: false, between: (root) => seen.push({ hidden: root.hidden, sn: !!root.__sidenotes }) });
    // between the two scripts: hidelists first masks the bare element; sidenotes first leaves it alone
    assert.deepEqual(seen, [hlFirst ? { hidden: true, sn: false } : { hidden: false, sn: true }]);
    // synchronously after both scripts, before any timer or fetch: wrapped and visible as before
    assert.equal(p.t.__hidelists, true, "wrapped synchronously");
    assert.equal(p.root.hidden, false, "prior visibility restored");
    assert.deepEqual(p.drawn, []);
    // the RPC answers at once (microtasks only), the list is still on its way
    await flush();
    assert.ok(net.methods.includes("eth_getLogs") && p.t.notes.length === 8, "sidenotes read the thread");
    assert.deepEqual(p.drawn, [], "nothing drawn while the list is pending");
    assert.deepEqual(visible(p), []);
    assert.equal(p.counts(), "Checking 3 notes against the lists.", "author removals are not counted as pending");
    assert.equal(p.t.head.textContent, "No visible notes about " + TARGET + ".", "sidenotes' heading counts only what is drawn");
    // the list arrives
    net.releaseList(); await flush();
    assert.deepEqual(visible(p), ["first note", "a reply"]);
    assert.equal(p.counts(), "1 note hidden: spam", "author removal of a listed note is not counted");
    assert.equal(p.t.head.textContent, "2 notes about " + TARGET);
    // then every timer sidenotes or hidelists queued
    for (let i = 0; i < 25 && p.queue.length; i++) { p.runTimers(); await flush(2); }
    assert.equal(p.counts(), "1 note hidden: spam");
    assert.ok(p.item("first note").childNodes.some((n) => n.textContent === "1 like"), "likes still counted");
    assert.equal(p.item("a reply").parentNode.tagName, "ol", "reply nested under its shown parent");
    for (const bad of ["test note for hidelists: listed", "removed by its author", "listed and removed by its author"]) assert.ok(!p.drawn.includes(bad), bad);
    assert.equal(p.root.hidden, false);
    onlyAllowed(net.calls);
  });
}

for (const hlFirst of [false, true]) {
  test(`missing hook, ${hlFirst ? "hidelists.js first" : "sidenotes.js first"}: the bare element is masked through the bounded wait, then restored with the warning`, async () => {
    const notes = [{ id: 1, block: 10, kind: 0, author: A, text: "hello" }, { id: 2, block: 11, kind: 0, author: B, text: "spam" }];
    const net = makeNet({ notes, list: () => list(1000, [[2, "spam"]]) });
    const p = page({ net, hlFirst, manual: true, extraThread: true, lateHidden: false }); // false: its prior visibility
    if (hlFirst) { assert.equal(p.late.hidden, false); p.runTimers(); } // added after the first sweep; the next scan finds it
    assert.equal(p.queue.length, 1);
    const seenHidden = [];
    let rounds = 0;
    while (p.queue.length && rounds < 30) { seenHidden.push(p.late.hidden); assert.equal(p.late.nextSibling, null, "no warning before the wait ends"); p.runTimers(); rounds++; }
    assert.ok(seenHidden.length >= 15 && seenHidden.every((h) => h === true), "masked while waiting: " + JSON.stringify(seenHidden));
    assert.equal(p.late.hidden, false, "prior visibility restored");
    assert.equal(p.late.nextSibling.textContent, NO_WAY_IN);
    await flush();
    assert.equal(p.counts(), "1 note hidden: spam");
    assert.deepEqual(p.texts(), ["hello"]);
    assert.ok(!p.drawn.includes("spam"));
  });
}

test("one pending author leaves both approved notes visible", async () => {
  const notes = [A, H, B].map((author, i) => ({ id: i + 1, kind: 0, block: 100 + i, author, text: String(i + 1) }));
  const net = makeNet({ notes, list: () => list(100, []), balances: { [H]: 1n } });
  const original = net.fetch;
  let release;
  net.fetch = (url, opts) => {
    const q = opts?.body && JSON.parse(opts.body).params[0];
    if (q?.to === TOKEN && q.data.endsWith(B.slice(2))) return new Promise(r => { release = r; });
    return original(url, opts);
  };
  const hl = { "data-show": "holders-first", "data-tokens": TOKEN, "data-lists": LIST_URL };
  const p = page({ net, hl, hlFirst: true, manual: true });
  await flush();
  assert.deepEqual(p.texts(), ["2", "1"]);
  assert.equal(p.counts(), "Checking 1 note against the lists.");
  release({ ok: true, json: async () => ({ result: ID(0) }) });
  await flush();
  assert.deepEqual(p.texts(), ["2", "1"]);
  assert.equal(p.counts(), "1 waiting for review");
  assert.ok(!p.drawn.includes("3"));
});

test("successful late attachment clears the unfiltered warning", async () => {
  const notes = [A, B].map((author, i) => ({ id: i + 1, kind: 0, block: 10 + i, author, text: String(i + 1) }));
  const net = makeNet({ notes, list: () => list(100, [[1, "spam"]]) });
  const p = page({ net, hlFirst: true, manual: true, between(root, step) {
    for (let i = 0; i < 20; ++i) assert.equal(step(), 1);
    assert.equal(root.nextSibling.textContent, NO_WAY_IN);
  } });
  await flush();
  assert.equal(p.t.__hidelists, true);
  assert.deepEqual(p.texts(), ["2"]);
  assert.equal(p.counts(), "1 note hidden: spam");
  assert.equal(p.root.nextSibling, null);
  assert.ok(!p.root.__hidelistsNote);
});
