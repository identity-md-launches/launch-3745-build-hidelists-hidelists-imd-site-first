// Tests for site/hidelists.js. Run: npm test (node --test test/). No network: fetch is stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../site/hidelists.js", import.meta.url), "utf8");
const SN = "0x6225e2eacdf209fa4c28c14e645135176b805898";
const TOKEN = "0xd34a99bc0f67ae1bbd63c660e6d0b0dd03e263b7";
const HOLDER = "0x" + "a".repeat(40);
const OTHER = "0x" + "b".repeat(40);
const SCHED = "123e4567-e89b-12d3-a456-426614174000";
const ID = (n) => "0x" + n.toString(16).padStart(64, "0");
const noteRef = (n) => `eip155:1:${SN}/${ID(n)}`;
const TXREF = "eip155:8453:tx:0x" + "c".repeat(64) + "#3";

// ---- a tiny DOM: enough for the script, and innerHTML is refused ----
class Node {
  constructor(tag, doc) { this.tagName = tag; this.ownerDocument = doc; this.childNodes = []; this.parentNode = null; this.attrs = {}; this._text = ""; this.className = ""; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) + 1] || null; }
  get isConnected() { return true; }
  appendChild(c) { return this.insertBefore(c, null); }
  insertBefore(c, ref) {
    if (c.parentNode) c.parentNode.childNodes.splice(c.parentNode.childNodes.indexOf(c), 1);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(c); else this.childNodes.splice(i, 0, c);
    c.parentNode = this; return c;
  }
  get textContent() { return this.tagName === "#text" ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = String(v); }
  set innerHTML(v) { throw new Error("innerHTML used"); }
  get innerHTML() { throw new Error("innerHTML read"); }
  insertAdjacentHTML() { throw new Error("insertAdjacentHTML used"); }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  all() { return this.childNodes.flatMap((c) => [c, ...c.all()]); }
}
function makeDoc(scriptAttrs) {
  const doc = { readyState: "complete" };
  doc.createElement = (t) => new Node(t, doc);
  doc.createTextNode = (t) => { const n = new Node("#text", doc); n._text = String(t); return n; };
  doc.body = new Node("body", doc);
  const s = new Node("script", doc); Object.assign(s.attrs, scriptAttrs);
  doc.currentScript = s;
  doc.querySelectorAll = (sel) => (sel === "[data-sidenotes]" ? doc.body.all().filter((n) => n.attrs["data-sidenotes"] != null) : []);
  doc.addEventListener = () => {};
  return doc;
}

// ---- fetch stub: lists by URL, eth_call by data, schedules ----
// decimals[token]: a number, "down" (HTTP 503 on both RPCs), "malformed" (result "0x") or absent
// (execution reverted). erc165[token]: true/false answer to supportsInterface(0x80ac58cd), absent
// reverts. down: { balance: true } makes every balanceOf a 503 on every node; rpc1Down: first node 503.
const NODES = ["https://rpc.mevblocker.io", "https://rpc.flashbots.net", "https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"];
function makeFetch({ files = {}, balances = {}, decimals = {}, erc165 = {}, runs = {}, down = {}, rpc1Down = false, schedule }) {
  const calls = [], rpcData = [];
  const fetch = async (url, opts = {}) => {
    calls.push(url);
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => (typeof body === "string" ? JSON.parse(body) : body) });
    if (url in files) return files[url] === 404 ? json({}, 404) : json(files[url]);
    if (url.startsWith("https://api.imd.fun/schedules/")) {
      const id = url.split("/").pop();
      if (schedule) return json(schedule(id));
      return id in runs ? json({ id, runs: { remaining: runs[id] } }) : json({}, 404);
    }
    if (NODES.includes(url)) {
      const { params } = JSON.parse(opts.body);
      const { to, data } = params[0];
      rpcData.push(data.slice(0, 10));
      if (rpc1Down && url === NODES[0]) return json({}, 503);
      const word = (v) => "0x" + BigInt(v).toString(16).padStart(64, "0");
      if (data === "0x313ce567") {
        const d = decimals[to];
        if (d === "down") return json({}, 503);
        if (d === "malformed") return json({ result: "0x" });
        return d === undefined ? json({ error: { message: "execution reverted" } }) : json({ result: word(d) });
      }
      if (data.startsWith("0x01ffc9a7")) {
        assert.equal(data, "0x01ffc9a7" + "80ac58cd" + "0".repeat(56));
        return to in erc165 ? json({ result: word(erc165[to] ? 1 : 0) }) : json({ error: { message: "execution reverted" } });
      }
      assert.ok(data.startsWith("0x70a08231"));
      if (down.balance) return json({}, 503);
      const who = "0x" + data.slice(-40);
      const bal = (balances[to] || {})[who] || 0n;
      return json({ result: "0x" + bal.toString(16).padStart(64, "0") });
    }
    throw new Error("unexpected fetch " + url);
  };
  return { fetch, calls, rpcData };
}
function load(scriptAttrs, net) {
  const doc = makeDoc(scriptAttrs);
  const stub = makeFetch(net || {});
  const ctx = { fetch: stub.fetch, document: doc, setTimeout, BigInt, Promise, console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { hl: ctx.hidelists, doc, ctx, calls: stub.calls, rpcData: stub.rpcData };
}
const plain = (o) => JSON.parse(JSON.stringify(o));
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

const LIST = {
  hidelists: 1, name: "Example", policy: "/policy/general.txt", made: "2026-12-15", schedule: null,
  sources: [{ kind: "sidenotes", chain: 1, contract: SN, checked: 100 }, { kind: "events", chain: 8453, contract: "0x" + "d".repeat(40), checked: 500 }],
  entries: [
    { ref: noteRef(7).toUpperCase().replace("EIP155", "eip155"), action: "hide", reason: "spam", run: "r1" },
    { ref: noteRef(8), action: "hide", reason: "scam", run: "r1" },
    { ref: TXREF, action: "hide", reason: "threat", run: "r2" },
    { ref: noteRef(9), action: "hide", reason: "opinion", run: "r3" },
  ],
};

test("data-show all: shows until a list hides it; sidenote ref compared in lowercase", async () => {
  const { hl } = load({ "data-lists": "/a.json" }, { files: { "/a.json": LIST } });
  assert.equal(hl.settings.show, "all");
  assert.deepEqual(plain(await hl.check(noteRef(1), OTHER, 999999)), { action: "show", reason: "" });
  assert.deepEqual(plain(await hl.check(noteRef(7), OTHER, 1)), { action: "hide", reason: "spam" });
  assert.deepEqual(plain(await hl.check(noteRef(8).toUpperCase().replace("EIP155", "eip155"), OTHER, 1)), { action: "hide", reason: "scam" });
  // an entry with a reason outside the five is not a hide
  assert.equal((await hl.check(noteRef(9), OTHER, 1)).action, "show");
});

test("tx ref hides are exact and review needs the emitter", async () => {
  const { hl } = load({ "data-lists": "/a.json", "data-show": "holders-first" }, { files: { "/a.json": LIST } });
  assert.deepEqual(plain(await hl.check(TXREF, OTHER, 1)), { action: "hide", reason: "threat" });
  const other = "eip155:8453:tx:0x" + "e".repeat(64) + "#0";
  assert.deepEqual(plain(await hl.check(other, OTHER, 500)), WAIT);
  assert.equal((await hl.check(other, OTHER, 500, "0x" + "d".repeat(40))).action, "show");
  assert.deepEqual(plain(await hl.check(other, OTHER, 501)), { action: "hide", reason: "waiting for review" });
  assert.equal((await hl.check(other, OTHER, 400, "0x" + "d".repeat(40))).action, "show");
  assert.deepEqual(plain(await hl.check(other, OTHER, 400, "0x" + "f".repeat(40))), { action: "hide", reason: "waiting for review" });
  assert.deepEqual(plain(await hl.check("eip155:10:tx:0x" + "e".repeat(64) + "#0", OTHER, 1)), { action: "hide", reason: "waiting for review" });
});

test("data-show holders-first: holders at once, others after review, a list's hide wins", async () => {
  const net = { files: { "/a.json": LIST }, balances: { [TOKEN]: { [HOLDER]: 2n * 10n ** 18n, [OTHER]: 10n ** 17n } }, decimals: { [TOKEN]: 18 } };
  const { hl } = load({ "data-lists": "/a.json", "data-show": "holders-first", "data-tokens": TOKEN + ":1" }, net);
  assert.equal(hl.settings.tokens.length, 1);
  assert.equal((await hl.check(noteRef(1), HOLDER, 5000)).action, "show");
  assert.deepEqual(plain(await hl.check(noteRef(1), OTHER, 5000)), { action: "hide", reason: "waiting for review" }); // 0.1 < 1 token
  assert.equal((await hl.check(noteRef(1), OTHER, 100)).action, "show"); // checked >= block
  assert.deepEqual(plain(await hl.check(noteRef(7), HOLDER, 1)), { action: "hide", reason: "spam" });
});

test("data-show holders-only: only holders; no minimum means any balance; an ERC-165 NFT counts whole items", async () => {
  const NFT = "0x" + "1".repeat(40);
  const net = { files: { "/a.json": LIST }, balances: { [NFT]: { [HOLDER]: 1n } }, erc165: { [NFT]: true } };
  const { hl } = load({ "data-lists": "/a.json", "data-show": "holders-only", "data-tokens": `${TOKEN}:1, ${NFT}` }, net);
  assert.equal((await hl.check(noteRef(1), HOLDER, 1)).action, "show");
  assert.deepEqual(plain(await hl.check(noteRef(1), OTHER, 1)), { action: "hide", reason: "not a holder" });
  assert.deepEqual(plain(await hl.check(noteRef(8), HOLDER, 1)), { action: "hide", reason: "scam" });
  const { hl: h2 } = load({ "data-show": "holders-only", "data-tokens": NFT + ":1" }, { balances: { [NFT]: { [HOLDER]: 1n } }, erc165: { [NFT]: true } });
  assert.equal((await h2.check(noteRef(1), HOLDER, 1)).action, "show"); // decimals reverts, ERC-165 says ERC-721 -> 0, 1 >= 1
  const { hl: h3 } = load({ "data-show": "nonsense" }, {});
  assert.equal(h3.settings.show, "all");
});

test("line: counts only, no text", async () => {
  const { hl } = load({ "data-lists": "/a.json" }, { files: { "/a.json": LIST } });
  await hl.check(noteRef(1), OTHER, 1);
  assert.equal(hl.line([]), "");
  assert.equal(hl.line([{ action: "show", reason: "" }]), "");
  assert.equal(hl.line([{ action: "hide", reason: "spam" }, { action: "hide", reason: "scam" }, ...Array(3).fill({ action: "hide", reason: "waiting for review" })]),
    "2 notes hidden: scam, spam; 3 waiting for review");
  assert.equal(hl.line([{ action: "hide", reason: "spam" }, { action: "hide", reason: "not a holder" }]), "1 note hidden: spam; 1 not from a holder");
});

test("a list that cannot be read or is not format 1 is skipped and named in the line", async () => {
  const files = { "/a.json": LIST, "/gone.json": 404, "/v2.json": { ...LIST, hidelists: 2 } };
  const { hl } = load({ "data-lists": "/gone.json, /a.json, /v2.json, /missing.json" }, { files });
  assert.deepEqual(plain(await hl.check(noteRef(7), OTHER, 1)), { action: "hide", reason: "spam" });
  assert.equal(hl.line([{ action: "hide", reason: "spam" }]), "1 note hidden: spam; lists skipped: /gone.json, /v2.json, /missing.json");
});

function fakeSidenotes(doc, notes) {
  const root = doc.createElement("div"); root.setAttribute("data-sidenotes", "hidelists");
  doc.body.appendChild(root);
  const t = {
    notes, renders: 0,
    head: root.appendChild(doc.createElement("p")),
    list: root.appendChild(doc.createElement("ol")),
    paging: root.appendChild(doc.createElement("div")),
    render() {
      this.renders++;
      this.list.textContent = "";
      this.notes.filter((n) => n.kind === 0).forEach((n) => { const li = doc.createElement("li"); li.textContent = n.text; this.list.appendChild(li); });
    },
  };
  root.__sidenotes = t;
  return { root, t };
}

test("wrapped thread: draws only shown notes, writes the counts line and runs left; HTML stays text", async () => {
  const list = { ...LIST, name: "<img src=x onerror=alert(1)>Mods", schedule: SCHED };
  const ctxNet = { files: { "/a.json": list }, runs: { [SCHED]: 42 } };
  const doc = makeDoc({ "data-lists": "/a.json", "data-show": "holders-first" });
  const notes = [
    { id: ID(1), kind: 0, author: OTHER, block: 50, text: "<b>reviewed</b>" },
    { id: ID(7), kind: 0, author: OTHER, block: 50, text: "spam text" },
    { id: ID(2), kind: 0, author: OTHER, block: 200, text: "too new" },
    { id: ID(3), kind: 1, author: OTHER, block: 50, parent: ID(1), text: "" },
  ];
  const { root, t } = fakeSidenotes(doc, notes);
  const stub = makeFetch(ctxNet);
  const ctx = { fetch: stub.fetch, document: doc, setTimeout, BigInt, Promise, console };
  ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(SRC, ctx);
  await tick(60);
  assert.equal(t.notes.length, 4, "notes restored after render");
  const items = t.list.childNodes.map((li) => li.textContent);
  assert.deepEqual(items, ["<b>reviewed</b>"]);
  const box = root.childNodes.find((n) => n.className === "hl-line");
  assert.ok(box, "counts line under the thread");
  assert.equal(root.childNodes.indexOf(box), root.childNodes.indexOf(t.paging) - 1);
  assert.equal(box.childNodes[0].textContent, "1 note hidden: spam; 1 waiting for review");
  const a = box.all().find((n) => n.tagName === "a");
  assert.equal(a.textContent, "42 runs left", "only the run count is the link");
  assert.ok(box.textContent.includes("<img src=x onerror=alert(1)>Mods: 42 runs left"), "the name is plain text beside the link");
  assert.equal(a.href, "https://explorer.imd.fun/heartbeats/" + SCHED);
  assert.ok(!doc.body.all().some((n) => n.tagName === "img"), "no element made from list text");
  // only the lists, the schedule status: no RPC needed without data-tokens
  assert.deepEqual([...new Set(stub.calls)].sort(), ["/a.json", "https://api.imd.fun/schedules/" + SCHED]);
  // a new note arriving is checked on the next render
  t.notes.push({ id: ID(4), kind: 0, author: OTHER, block: 90, text: "later" });
  t.render(); await tick(30);
  assert.deepEqual(t.list.childNodes.map((li) => li.textContent), ["<b>reviewed</b>", "later"]);
});

test("a schedule that is not a UUID is not called", async () => {
  const doc = makeDoc({ "data-lists": "/a.json" });
  const { root } = fakeSidenotes(doc, []);
  const stub = makeFetch({ files: { "/a.json": { ...LIST, schedule: "../../admin" } } });
  const ctx = { fetch: stub.fetch, document: doc, setTimeout, BigInt, Promise, console };
  ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(SRC, ctx);
  await tick(40);
  assert.deepEqual(stub.calls, ["/a.json"]);
  assert.equal(root.childNodes.find((n) => n.className === "hl-line").all().filter((n) => n.tagName === "a").length, 0);
});

test("no way in: thread without __sidenotes.render is left alone and one plain line says so", async () => {
  const doc = makeDoc({ "data-lists": "/a.json" });
  const root = doc.createElement("div"); root.setAttribute("data-sidenotes", "x"); doc.body.appendChild(root);
  root.__sidenotes = { notes: [] }; // no render
  const ctx = { fetch: makeFetch({ files: { "/a.json": LIST } }).fetch, document: doc, setTimeout, BigInt, Promise, console };
  ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(SRC, ctx);
  await tick(20);
  assert.equal(root.childNodes.length, 0);
  assert.equal(root.nextSibling.textContent, "hidelists: sidenotes.js gives no way in here, so this thread is not filtered.");
});

// ---- holders: thresholds, decimals and failures ----
const ONE = 10n ** 18n;
const T18 = TOKEN, T0 = "0x" + "2".repeat(40), NFT721 = "0x" + "3".repeat(40), NOID = "0x" + "4".repeat(40);
const holderNet = (extra = {}) => ({
  files: { "/a.json": LIST },
  balances: { [T18]: { [HOLDER]: ONE - 1n, [OTHER]: ONE } },
  decimals: { [T18]: 18 },
  ...extra,
});
const who = (h, author, block = 5000) => h.check(noteRef(1), author, block).then(plain);
const NOT = { action: "hide", reason: "not a holder" }, WAIT = { action: "hide", reason: "waiting for review" }, SHOW = { action: "show", reason: "" };

test("holders-only, minimum 1, 18 decimals: 10^18 - 1 base units is not a holder, exactly 10^18 is", async () => {
  const { hl } = load({ "data-lists": "/a.json", "data-show": "holders-only", "data-tokens": T18 + ":1" }, holderNet());
  assert.deepEqual(await who(hl, HOLDER), NOT);
  assert.deepEqual(await who(hl, OTHER), SHOW);
});

test("decimals unavailable on both RPCs, or malformed, or reverting without ERC-721: never read as 0 decimals", async () => {
  for (const d of ["down", "malformed", undefined]) {
    for (const mode of ["holders-only", "holders-first"]) {
      const net = holderNet({ decimals: d === undefined ? {} : { [T18]: d }, erc165: { [T18]: false } });
      const { hl, rpcData } = load({ "data-lists": "/a.json", "data-show": mode, "data-tokens": T18 + ":1" }, net);
      const r = await who(hl, HOLDER);
      assert.deepEqual(r, mode === "holders-only" ? NOT : WAIT, `decimals ${d} ${mode}`);
      // unknown scale: even a large balance does not meet an explicit minimum
      assert.deepEqual(await who(hl, OTHER), mode === "holders-only" ? NOT : WAIT);
      assert.ok(rpcData.includes("0x313ce567"));
      // reviewed notes still show under holders-first
      if (mode === "holders-first") assert.deepEqual(await who(hl, HOLDER, 100), SHOW);
    }
  }
});

test("true zero decimals are honoured", async () => {
  const net = { balances: { [T0]: { [HOLDER]: 1n, [OTHER]: 0n } }, decimals: { [T0]: 0 } };
  const { hl } = load({ "data-show": "holders-only", "data-tokens": T0 + ":1" }, net);
  assert.deepEqual(await who(hl, HOLDER), SHOW);
  assert.deepEqual(await who(hl, OTHER), NOT);
  const { hl: h2 } = load({ "data-show": "holders-only", "data-tokens": T0 + ":2" }, net);
  assert.deepEqual(await who(h2, HOLDER), NOT);
});

test("NFT minima: kept with ERC-165 ERC-721 identification, refused without it", async () => {
  const bal = { [NFT721]: { [HOLDER]: 1n, [OTHER]: 2n }, [NOID]: { [HOLDER]: 1n, [OTHER]: 2n } };
  const { hl } = load({ "data-show": "holders-only", "data-tokens": NFT721 + ":2" }, { balances: bal, erc165: { [NFT721]: true } });
  assert.deepEqual(await who(hl, HOLDER), NOT);
  assert.deepEqual(await who(hl, OTHER), SHOW);
  const { hl: h2 } = load({ "data-show": "holders-only", "data-tokens": NOID + ":1" }, { balances: bal }); // no decimals, no ERC-165
  assert.deepEqual(await who(h2, OTHER), NOT);
  const { hl: h3 } = load({ "data-show": "holders-first", "data-tokens": NFT721 + ":1" }, { balances: bal, erc165: { [NFT721]: true } });
  assert.deepEqual(await who(h3, HOLDER), SHOW);
});

test("no minimum: any positive balance is enough and decimals is never asked, even when it would fail", async () => {
  for (const mode of ["holders-only", "holders-first"]) {
    const net = holderNet({ decimals: { [T18]: "down" }, balances: { [T18]: { [HOLDER]: 1n } } });
    const { hl, rpcData } = load({ "data-show": mode, "data-tokens": T18 }, net);
    assert.deepEqual(await who(hl, HOLDER), SHOW);
    assert.deepEqual(await who(hl, OTHER), mode === "holders-only" ? NOT : WAIT); // zero balance
    assert.ok(!rpcData.includes("0x313ce567") && !rpcData.includes("0x01ffc9a7"));
  }
});

test("provider failure: balanceOf down on both RPCs is not a holder; first RPC down falls back to the second", async () => {
  const { hl } = load({ "data-show": "holders-only", "data-tokens": T18 + ":1" }, holderNet({ down: { balance: true } }));
  assert.deepEqual(await who(hl, OTHER), NOT);
  const { hl: h2, calls } = load({ "data-show": "holders-only", "data-tokens": T18 + ":1" }, holderNet({ rpc1Down: true }));
  assert.deepEqual(await who(h2, OTHER), SHOW);
  assert.deepEqual(await who(h2, HOLDER), NOT);
  assert.ok(calls.includes(NODES[1]));
});

test("list precedence: a list's hide wins over a holder in both holder modes", async () => {
  for (const mode of ["holders-only", "holders-first"]) {
    const { hl } = load({ "data-lists": "/a.json", "data-show": mode, "data-tokens": T18 + ":1" }, holderNet());
    assert.deepEqual(plain(await hl.check(noteRef(8), OTHER, 1)), { action: "hide", reason: "scam" });
    assert.deepEqual(await who(hl, OTHER), SHOW);
  }
});

// ---- runs left: only a whole number >= 0 is a count ----
async function runsLink(body) {
  const doc = makeDoc({ "data-lists": "/a.json" });
  const { root } = fakeSidenotes(doc, []);
  const stub = makeFetch({ files: { "/a.json": { ...LIST, name: "<b>Mods</b>", schedule: SCHED } }, schedule: () => body });
  const ctx = { fetch: stub.fetch, document: doc, setTimeout, BigInt, Promise, console };
  ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(SRC, ctx);
  await tick(30);
  const box = root.childNodes.find((n) => n.className === "hl-line");
  const as = box.all().filter((n) => n.tagName === "a");
  assert.equal(as.length, 1);
  assert.equal(as[0].href, "https://explorer.imd.fun/heartbeats/" + SCHED);
  assert.equal(as[0].childNodes.length, 0, "plain text only");
  assert.ok(!doc.body.all().some((n) => n.tagName === "b"));
  // The list's name is a plain text node beside the link; only the run count is the link's label.
  const host = [box, ...box.all()].find((n) => n.childNodes && n.childNodes.includes(as[0]));
  const before = host.childNodes[host.childNodes.indexOf(as[0]) - 1];
  assert.equal(before && before.tagName, "#text", "the name is a text node beside the link");
  return before.textContent + "|" + as[0].textContent;
}
test("scheduled list: missing, null or invalid runs.remaining shows unknown", async () => {
  const bodies = [{}, { runs: null }, { runs: {} }, { runs: { remaining: null } }, { runs: { remaining: "5" } }, { runs: { remaining: -1 } },
    { runs: { remaining: 2.5 } }, { runs: { remaining: true } }, { runs: { remaining: "" } }, { runs: { remaining: 1e300 } }, null, "7"];
  for (const b of bodies) assert.equal(await runsLink(b), "<b>Mods</b>: |Runs left unknown", JSON.stringify(b));
});
test("scheduled list: 0, 1 and larger counts keep their labels", async () => {
  assert.equal(await runsLink({ runs: { remaining: 0 } }), "<b>Mods</b>: |0 runs left");
  assert.equal(await runsLink({ runs: { remaining: 1 } }), "<b>Mods</b>: |1 run left");
  assert.equal(await runsLink({ runs: { remaining: 250 } }), "<b>Mods</b>: |250 runs left");
});

test("an Ethereum event cannot borrow the Sidenotes review", async () => {
  const ref = "eip155:1:tx:" + ID(44) + "#3";
  const list = JSON.parse(readFileSync(new URL("../site/lists/example.json", import.meta.url)));
  const attrs = { "data-lists": "/list", "data-show": "holders-first" };
  const { hl, calls } = load(attrs, { files: { "/list": list } });
  assert.deepEqual(plain(await hl.check(ref, OTHER, 26632066)), WAIT);
  assert.deepEqual(plain(await hl.check(ref, OTHER, 26632066, T0)), WAIT);
  assert.deepEqual(calls, ["/list"]);
});

test("receipt review needs the exact log, chain, emitter and block", async () => {
  const ref = "eip155:1:tx:" + ID(44) + "#3";
  const list = { ...LIST, sources: [{ kind: "events", chain: 1, contract: T0, checked: 100 }] };
  const attrs = { "data-lists": "/list", "data-show": "holders-first" };
  const receipt = { transactionHash: ID(44), blockNumber: "0x64",
    logs: [{ logIndex: "0x2", address: T0 }, { logIndex: "0x3", address: NFT721 }] };
  const ctx = { document: makeDoc(attrs), fetch: async (url, opts) => {
    if (url === "/list") return { ok: true, json: async () => list };
    assert.equal(JSON.parse(opts.body).method, "eth_getTransactionReceipt");
    return { ok: true, json: async () => ({ result: receipt }) };
  }};
  vm.runInNewContext(SRC, ctx);
  const check = async b => plain(await ctx.hidelists.check(ref, OTHER, b));
  assert.deepEqual(await check(100), WAIT);
  receipt.logs[1].address = T0;
  assert.deepEqual(await check(100), SHOW);
  assert.deepEqual(await check(99), WAIT);
  assert.deepEqual(await check(101), WAIT);
  receipt.logs[1].removed = true;
  assert.deepEqual(await check(100), WAIT);
});

test("same-page holder transfers and RPC recovery are rechecked", async () => {
  const attrs = { "data-show": "holders-only", "data-tokens": TOKEN };
  const balances = { [TOKEN]: { [HOLDER]: 1n } };
  const first = load(attrs, { balances });
  assert.deepEqual(await who(first.hl, HOLDER, 10), SHOW);
  balances[TOKEN][HOLDER] = 0n;
  assert.deepEqual(plain(await first.hl.check(noteRef(2), HOLDER, 11)), NOT);
  assert.equal(first.calls.length, 2);
  const down = { balance: true };
  const second = load(attrs, { balances, down });
  assert.deepEqual(await who(second.hl, HOLDER, 10), NOT);
  down.balance = false;
  balances[TOKEN][HOLDER] = 1n;
  assert.deepEqual(plain(await second.hl.check(noteRef(2), HOLDER, 11)), SHOW);
  assert.equal(second.calls.length, NODES.length + 1, "every node once while down, then one answer");
});

test("a hung balanceOf attempt expires and falls back", async () => {
  const { hl, ctx } = load({ "data-show": "holders-only", "data-tokens": TOKEN });
  const calls = [];
  ctx.fetch = async url => {
    calls.push(url);
    if (calls.length === 1) return new Promise(() => {});
    return { ok: true, json: async () => ({ result: ID(1) }) };
  };
  ctx.setTimeout = (fn, ms) => { assert.equal(ms, 12000); return setTimeout(fn, 5); };
  ctx.clearTimeout = clearTimeout;
  const active = who(hl, HOLDER);
  await tick(25);
  assert.deepEqual(await active, SHOW);
  assert.deepEqual(calls, [NODES[0], NODES[1]]);
});
