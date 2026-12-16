// @ts-check
// Interaction tests for the export's hidelists.js, run in a VM with a fake document and fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { listProblems } from "../scripts/pinned.mjs";

const SRC = readFileSync(new URL("../dist/hidelists.js", import.meta.url), "utf8");
const EXAMPLE = JSON.parse(readFileSync(new URL("../dist/lists/example.json", import.meta.url), "utf8"));
const C = "0x6225e2eacdf209fa4c28c14e645135176b805898";
const HIDDEN = EXAMPLE.entries[0].ref;
const OTHER = `eip155:1:${C}/0x${"ab".repeat(32)}`;
const HOLDER = "0x" + "11".repeat(20), STRANGER = "0x" + "22".repeat(20), HALF = "0x" + "33".repeat(20);
const IMD = "0xd34a99bc0f67ae1bbd63c660e6d0b0dd03e263b7";
const word = (/** @type {bigint} */ n) => "0x" + n.toString(16).padStart(64, "0");
const E18 = 10n ** 18n;

class El {
  /** @param {string} tag */
  constructor(tag) {
    this.tag = tag;
    this.textContent = "";
    this.className = "";
    this.href = "";
    /** @type {any[]} */
    this.children = [];
    /** @type {any} */
    this.parentNode = null;
  }
  /** @param {any} c */ appendChild(c) { return this.insertBefore(c, null); }
  /** @param {any} c @param {any} ref */
  insertBefore(c, ref) {
    if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1);
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
    c.parentNode = this; return c;
  }
  get nextSibling() { const s = this.parentNode && this.parentNode.children; return s ? s[s.indexOf(this) + 1] || null : null; }
  /** @returns {string} */ text() { return this.children.length ? this.children.map((c) => c.text()).join("") : this.textContent; }
}

/**
 * Loads hidelists.js fresh with the given script-tag attributes and served files.
 * @param {Record<string, string>} attrs
 * @param {{lists?: Record<string, any>, balances?: Record<string, Record<string, bigint>>, decimals?: Record<string, number>, schedules?: Record<string, any>, roots?: any[]}} opt
 */
function load(attrs, opt = {}) {
  /** @type {string[]} */ const calls = [];
  const lists = opt.lists || { "lists/example.json": EXAMPLE };
  const json = (/** @type {any} */ body, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 404, json: () => Promise.resolve(body) });
  /** @param {string} url @param {any} init */
  const fetch = (url, init) => {
    calls.push(url);
    if (url in lists) return lists[url] === 404 ? json(null, false) : json(lists[url]);
    if (url.startsWith("https://api.imd.fun/schedules/")) {
      const s = (opt.schedules || {})[url.slice(30)];
      return s ? json(s) : json(null, false);
    }
    if (["https://rpc.mevblocker.io", "https://rpc.flashbots.net", "https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"].includes(url)) {
      const { method, params } = JSON.parse(init.body);
      assert.equal(method, "eth_call", "only eth_call reaches the RPC");
      const { to, data } = params[0];
      if (data === "0x313ce567") return json({ result: word(BigInt((opt.decimals || {})[to] ?? 18)) });
      assert.ok(data.startsWith("0x70a08231"), "only balanceOf and decimals are called");
      const who = "0x" + data.slice(-40);
      return json({ result: word(((opt.balances || {})[to] || {})[who] || 0n) });
    }
    return Promise.reject(new Error("unexpected fetch " + url));
  };
  const document = {
    currentScript: { getAttribute: (/** @type {string} */ n) => attrs[n] ?? null },
    readyState: "complete",
    querySelectorAll: () => opt.roots || [],
    createElement: (/** @type {string} */ t) => new El(t),
    createTextNode: (/** @type {string} */ s) => Object.assign(new El("#text"), { textContent: s }),
  };
  // The 12 s list deadline never fires here (these lists all answer); other timers run at once.
  const ctx = vm.createContext({ document, fetch, setTimeout: (/** @type {() => void} */ f, /** @type {number} */ ms) => ms === 12000 ? 0 : setImmediate(f), console });
  vm.runInContext(SRC, ctx);
  return { api: /** @type {any} */ (ctx).hidelists, calls };
}
const plain = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v));
const flush = () => new Promise((r) => setTimeout(r, 30));

test("example list passes the version 1 format and carries no message text", () => {
  assert.deepEqual(listProblems(EXAMPLE), []);
  assert.equal(EXAMPLE.sources[0].checked, 26633040);
  assert.equal(EXAMPLE.made, "2026-12-15T03:34:47.000Z");
  assert.equal(EXAMPLE.entries[0].run, "0028e655-59ba-4a4a-a3e8-84d6bbc94ee5");
  assert.equal(EXAMPLE.schedule, null);
  assert.ok(!JSON.stringify(EXAMPLE).includes("test note"));
});

test("default show=all: the listed note hides as spam, others show at once", async () => {
  const { api } = load({ "data-lists": "lists/example.json" });
  assert.equal(api.settings.show, "all");
  assert.deepEqual(plain(await api.check(HIDDEN, STRANGER, 1)), { action: "hide", reason: "spam" });
  assert.deepEqual(plain(await api.check(HIDDEN.toUpperCase().replace("EIP155", "eip155"), STRANGER, 1)), { action: "hide", reason: "spam" });
  assert.deepEqual(plain(await api.check(OTHER, STRANGER, 99999999)), { action: "show", reason: "" });
});

test("any hide from any data-lists URL wins, even for holders", async () => {
  const other = { ...EXAMPLE, name: "b", entries: [] };
  const { api } = load({ "data-lists": "a.json, b.json", "data-tokens": `${IMD}:1`, "data-show": "holders-first" },
    { lists: { "a.json": other, "b.json": EXAMPLE }, balances: { [IMD]: { [HOLDER]: 5n * E18 } } });
  assert.deepEqual(plain(await api.check(HIDDEN, HOLDER, 1)), { action: "hide", reason: "spam" });
});

test("holders-first: others wait until a list has checked their block; holders show", async () => {
  const { api } = load({ "data-lists": "lists/example.json", "data-tokens": `${IMD}:1`, "data-show": "holders-first" },
    { balances: { [IMD]: { [HOLDER]: E18 } } });
  assert.deepEqual(plain(await api.check(OTHER, STRANGER, 26633040)), { action: "show", reason: "" });
  assert.deepEqual(plain(await api.check(OTHER, STRANGER, 26633041)), { action: "hide", reason: "waiting for review" });
  assert.deepEqual(plain(await api.check(OTHER, HOLDER, 26633041)), { action: "show", reason: "" });
});

test("any matching list reviews up to its checked block", async () => {
  const a = { ...EXAMPLE, entries: [], sources: [{ ...EXAMPLE.sources[0], checked: 100 }] };
  const b = { ...EXAMPLE, entries: [], sources: [{ ...EXAMPLE.sources[0], checked: 200 }] };
  const wrong = { ...EXAMPLE, entries: [], sources: [{ ...EXAMPLE.sources[0], contract: "0x" + "99".repeat(20), checked: 999 }] };
  const { api } = load({ "data-lists": "a.json,b.json,w.json", "data-show": "holders-first" }, { lists: { "a.json": a, "b.json": b, "w.json": wrong } });
  assert.equal((await api.check(OTHER, STRANGER, 150)).action, "show");
  assert.equal((await api.check(OTHER, STRANGER, 201)).reason, "waiting for review");
  // A tx ref cannot borrow a sidenotes review, even with that contract as the fourth argument.
  const tx = `eip155:1:tx:0x${"cd".repeat(32)}#3`;
  assert.equal((await api.check(tx, STRANGER, 150, C)).reason, "waiting for review");
  assert.equal((await api.check(`eip155:8453:tx:0x${"cd".repeat(32)}#3`, STRANGER, 1, C)).reason, "waiting for review");
  // An events source on its chain reviews it for the contract passed as the fourth argument.
  const ev = { ...EXAMPLE, entries: [], sources: [{ ...EXAMPLE.sources[0], kind: "events", checked: 200 }] };
  const e = load({ "data-lists": "e.json", "data-show": "holders-first" }, { lists: { "e.json": ev } }).api;
  assert.equal((await e.check(tx, STRANGER, 150, C)).action, "show");
  assert.equal((await e.check(tx, STRANGER, 201, C)).reason, "waiting for review");
});

test("holders-only excludes others, even reviewed ones", async () => {
  const { api } = load({ "data-lists": "lists/example.json", "data-tokens": IMD, "data-show": "holders-only" },
    { balances: { [IMD]: { [HOLDER]: 1n } } });
  assert.deepEqual(plain(await api.check(OTHER, STRANGER, 1)), { action: "hide", reason: "not a holder" });
  assert.deepEqual(plain(await api.check(OTHER, HOLDER, 1)), { action: "show", reason: "" });
});

test("token minimum counts whole tokens using decimals; several tokens are alternatives", async () => {
  const NFT = "0x" + "44".repeat(20);
  const { api } = load({ "data-lists": "lists/example.json", "data-tokens": `${IMD}:1, ${NFT}:2`, "data-show": "holders-only" },
    { balances: { [IMD]: { [HALF]: E18 / 2n, [HOLDER]: E18 }, [NFT]: { [STRANGER]: 2n } }, decimals: { [NFT]: 0 } });
  assert.equal(api.settings.tokens.length, 2);
  assert.equal((await api.check(OTHER, HALF, 1)).reason, "not a holder");
  assert.equal((await api.check(OTHER, HOLDER, 1)).action, "show");
  assert.equal((await api.check(OTHER, STRANGER, 1)).action, "show");
});

test("an unknown data-show falls back to all; no tokens means nobody is a holder", async () => {
  const { api, calls } = load({ "data-lists": "lists/example.json", "data-show": "everyone" });
  assert.equal(api.settings.show, "all");
  const h = load({ "data-lists": "lists/example.json", "data-show": "holders-only" });
  assert.equal((await h.api.check(OTHER, HOLDER, 1)).reason, "not a holder");
  assert.ok(!h.calls.some((u) => u.includes("rpc") || u.includes("drpc")), "no RPC without data-tokens");
  await api.check(OTHER, STRANGER, 1);
  assert.deepEqual(calls, ["lists/example.json"]);
});

test("line(): one line of counts and reasons, never the note text", async () => {
  const { api } = load({ "data-lists": "lists/example.json,missing.json" }, { lists: { "lists/example.json": EXAMPLE, "missing.json": 404 } });
  await api.check(OTHER, STRANGER, 1);
  const line = api.line([{ action: "hide", reason: "spam" }, { action: "hide", reason: "scam" }, { action: "hide", reason: "spam" },
    { action: "hide", reason: "waiting for review" }, { action: "hide", reason: "not a holder" }, { action: "show", reason: "" }]);
  assert.equal(line, "3 notes hidden: scam, spam; 1 waiting for review; 1 not from a holder; list skipped: missing.json");
  assert.ok(!line.includes("\n"));
  assert.equal(load({ "data-lists": "lists/example.json" }).api.line([{ action: "show", reason: "" }]), "");
});

test("sidenotes.js threads: hidden notes are not drawn, counts and runs left are shown", async () => {
  const SCHED = "0b1f3c3e-1111-4222-8333-444455556666";
  const scheduled = { ...EXAMPLE, schedule: SCHED };
  const root = new El("div");
  new El("section").appendChild(root);
  /** @type {any[][]} */ const drawn = [];
  const notes = [
    { id: HIDDEN.split("/")[1], kind: 0, author: STRANGER, block: 26632066, parent: "0x" },
    { id: "0x" + "ab".repeat(32), kind: 0, author: STRANGER, block: 26632991, parent: "0x" },
    { id: "0x" + "cd".repeat(32), kind: 1, author: STRANGER, block: 26632992, parent: "0x" + "ab".repeat(32) },
  ];
  /** @type {any} */ (root).__sidenotes = { notes, render() { drawn.push(this.notes.slice()); } };
  const { api, calls } = load({ "data-lists": "lists/example.json" }, { lists: { "lists/example.json": scheduled }, roots: [root], schedules: { [SCHED]: { runs: { remaining: 7 } } } });
  await flush();
  const last = drawn.at(-1) || [];
  assert.deepEqual(last.map((n) => n.id), [notes[1].id, notes[2].id], "the hidden note is filtered, the like passes through");
  assert.equal(/** @type {any} */ (root).__sidenotes.notes.length, 3, "the thread's own notes are restored");
  const box = root.children.find((c) => c.className === "hl-line");
  assert.ok(box, "a counts line is inserted in the thread");
  assert.equal(box.children[0].textContent, "1 note hidden: spam");
  const runsHost = box.children[1];
  assert.equal(runsHost.children[0].tag, "#text", "the name is a text node, not inside the link");
  assert.equal(runsHost.children[0].textContent, "hidelists example: ");
  const link = runsHost.children[1];
  assert.equal(link.textContent, "7 runs left", "only the run count is the link");
  assert.equal(link.href, `https://explorer.imd.fun/heartbeats/${SCHED}`);
  assert.ok(calls.every((u) => u === "lists/example.json" || u === `https://api.imd.fun/schedules/${SCHED}`), calls.join());
  assert.equal(typeof api.check, "function");
});

test("a sidenotes.js thread without the hook gets a plain unfiltered line", async () => {
  const root = new El("div");
  new El("section").appendChild(root);
  load({ "data-lists": "lists/example.json" }, { roots: [root] });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(root.nextSibling?.textContent, "hidelists: sidenotes.js gives no way in here, so this thread is not filtered.");
});

test("hidelists.js sets text only and never asks a wallet or sends a transaction", () => {
  for (const bad of ["innerHTML", "outerHTML", "insertAdjacentHTML", "eth_requestAccounts", "eth_sendTransaction", "ethereum.request", "localStorage", "sendBeacon", "import("])
    assert.ok(!SRC.includes(bad), bad);
  const hosts = [...SRC.matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]).filter((h, i, a) => a.indexOf(h) === i);
  assert.deepEqual(hosts.sort(), ["api.imd.fun", "eth.drpc.org", "ethereum-rpc.publicnode.com", "explorer.imd.fun", "raw.githubusercontent.com", "rpc.flashbots.net", "rpc.mevblocker.io"]);
});

// Heartbeat lists and data-fallback (fixture with three runs, one invalid).
import "./heartbeat.test.mjs";
// This pass: the served sha-256, the node order and fallover, the builder files and the two tabs.
import "./builders.test.mjs";
