// @ts-check
// This pass: the served sha-256, the node order and its immediate fallover, the 2,000-block cap, the
// builder files and the two "use this list" texts. Runs against dist/ with fake fetches; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { serve } from "../scripts/serve.mjs";

const dist = new URL("../dist/", import.meta.url);
const read = (/** @type {string} */ f) => readFileSync(new URL(f, dist), "utf8");
const HTML = read("index.html"), SRC = read("hidelists.js"), APP = read("app.js");
const EXAMPLE = JSON.parse(read("lists/example.json"));
const INLINE = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
const NODES = ["https://rpc.mevblocker.io", "https://rpc.flashbots.net", "https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"];
const C = "0x6225e2eacdf209fa4c28c14e645135176b805898";
const TARGET = "eip155:1:" + C;
const HIDDEN = EXAMPLE.entries[0].ref.split("/")[1]; // the example list's one entry: spam
const sha = (/** @type {Buffer|string} */ b) => createHash("sha256").update(b).digest("hex");

test("/hidelists.js.sha256 equals the digest of the served /hidelists.js (file and over HTTP)", async () => {
  const line = read("hidelists.js.sha256");
  assert.match(line, /^[0-9a-f]{64}\n$/, "one line of hex");
  assert.equal(line.trim(), sha(readFileSync(new URL("hidelists.js", dist))));
  const srv = await serve(new URL(".", dist).pathname, "/");
  try {
    const js = Buffer.from(await (await fetch(srv.url + "hidelists.js")).arrayBuffer());
    const r = await fetch(srv.url + "hidelists.js.sha256");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type") || "", /^text\/plain/);
    assert.equal((await r.text()).trim(), sha(js));
    for (const f of ["integrate.txt", "llms.txt"]) {
      const t = await fetch(srv.url + f);
      assert.equal(t.status, 200, f);
      assert.match(t.headers.get("content-type") || "", /^text\/plain/, f);
    }
  } finally { srv.close(); }
});

test("/integrate.txt: plain text under 4,000 characters with every requested part", () => {
  const t = read("integrate.txt");
  assert.ok(t.length < 4000, `${t.length} characters`);
  assert.doesNotMatch(t, /<(?!script src="\.\/hidelists\.js"|\/script>|list id>|id>|target>)[a-z!/]/i, "no html besides the one script line");
  for (const part of [
    "a public list of notes to hide, written by a scheduled swarm job from a written policy.",
    "it only hides notes on the site that follows it; nothing onchain changes.",
    "do not use a script tag that points at another site, and do not use an iframe.",
    "script-src 'self'", "frame-ancestors 'none'",
    "download https://hidelists.imd.site/hidelists.js",
    "https://hidelists.imd.site/hidelists.js.sha256",
    '<script src="./hidelists.js" data-lists="<list id>"></script>',
    "do not edit it.",
    "https://sidenotes.imd.site/integrate.txt",
    "use the list the brief names.",
    "GET https://api.imd.fun/schedules?limit=100",
    "job.open", 'starts with "hidelist:"', '"policy."', "runs.remaining",
    'oldest list (createdAt) named "general" that still has\nruns left, and write its id and its policy line in the site\'s README.',
    "data-lists=", "a note is hidden if any list hides it.", "data-show=", "data-tokens=", "data-fallback=",
    "hidden notes are not drawn.", "one line of counts with reasons", "no way to reveal",
    "a list with no runs left is frozen: it still hides what it listed and looks at nothing new.",
    "https://explorer.imd.fun/heartbeats/<id>",
    "the script never asks for a wallet.",
    "a copy does not update itself. record the sha-256 used in the site's README.",
  ]) assert.ok(t.includes(part), part);
});

test("/llms.txt is three lines and points at /integrate.txt", () => {
  const lines = read("llms.txt").replace(/\n$/, "").split("\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[2], "to add a hide list to a site read /integrate.txt");
});

test("findable: head link, the line under the opening, noscript in place of the table, the foot", () => {
  assert.ok(HTML.includes('<link rel="alternate" type="text/plain" href="./integrate.txt" title="how to add a hide list to a site">'));
  assert.match(HTML, /<p class="lede">[^<]*<\/p>\s*<p class="builders">Building on IMD, or with an agent\? Start at <a href="\.\/integrate\.txt">for builders ↗<\/a><\/p>/);
  assert.match(HTML, /<noscript><p class="status">The lists are read live\. See <a href="\.\/integrate\.txt">\/integrate\.txt<\/a> for how to list them\.<\/p><\/noscript>\s*<div id="lists-wrap"/);
  assert.match(HTML, /<footer>.*<a href="\.\/integrate\.txt">for builders ↗<\/a>.*<\/footer>/);
  assert.doesNotMatch(HTML.replace(/<noscript>[\s\S]*?<\/noscript>/g, ""), /display:\s*none|visibility:\s*hidden|class="sr"[^>]*>[^<]*integrate/i, "no hidden text for builders");
});

test("node order: mevblocker, flashbots, then publicnode and drpc, in hidelists.js and in the page's own code", () => {
  const order = (/** @type {string} */ s) => NODES.map((n) => s.indexOf('"' + n + '"'));
  for (const [name, s] of [["hidelists.js", SRC], ["app.js", APP], ["index.html", INLINE]]) {
    const at = order(s);
    assert.ok(at.every((i) => i >= 0), name + " names all four nodes");
    assert.deepEqual([...at].sort((a, b) => a - b), at, name + " lists them in order");
  }
});

// ---- the working example, with the real hidelists.js and the real example list ----
const word = (/** @type {number|bigint} */ n) => BigInt(n).toString(16).padStart(64, "0");
const str = (/** @type {string} */ s) => { const b = Buffer.from(s); return word(b.length) + b.toString("hex").padEnd(Math.ceil(b.length / 32) * 64, "0"); };
/** A Note log: id (hex word), kind, previous block, block. */
function note(/** @type {string} */ id, /** @type {number} */ block, /** @type {number} */ previous, /** @type {string} */ text, logIndex = 0) {
  const head = [0, 0, previous, 0, 0, 0, 256, 256 + str(TARGET).length / 2];
  return { topics: ["", id, "0x" + word(7), ""], data: "0x" + head.map(word).join("") + str(TARGET) + str(text),
    logIndex: "0x" + logIndex.toString(16), blockNumber: "0x" + block.toString(16) };
}
const KEEP = "0x" + "ab".repeat(32);

/**
 * Runs dist/hidelists.js and the page's inline reader in one VM. `answer(url, n)` gives the HTTP status
 * a node answers its n-th call with (200: a real answer). Timers never fire: a fallover that waited for
 * a timeout would never finish.
 * @param {(url: string, body: any) => number | "notjson" | "rpcerror"} answer
 */
async function example(answer) {
  /** @type {string[]} */ const urls = [];
  /** @type {any[]} */ const logRanges = [];
  /** @type {string[]} */ const drawn = [];
  /** @type {Record<string, any>} */ const nodes = { notes: { append: (/** @type {any} */ p) => drawn.push(p.textContent) }, counts: {}, policy: {}, runs: null };
  const thread = { 300: [note(KEEP, 300, 200, "kept note")], 200: [note(HIDDEN, 200, 0, "spam note")] };
  const ctx = vm.createContext({
    AbortController, TextDecoder, console, Promise,
    setTimeout: () => 0, clearTimeout: () => {},
    document: { currentScript: { getAttribute: (/** @type {string} */ n) => (n === "data-lists" ? "lists/example.json" : null) },
      readyState: "complete", querySelectorAll: () => [], getElementById: (/** @type {string} */ id) => nodes[id], createElement: () => ({}) },
    fetch: async (/** @type {string} */ url, /** @type {any} */ o) => {
      if (url === "policy/general.txt") return { ok: true, status: 200, text: async () => "p" };
      if (url === "lists/example.json") return { ok: true, status: 200, json: async () => EXAMPLE };
      urls.push(url);
      const body = JSON.parse(o.body), a = answer(url, body);
      if (body.method === "eth_getLogs") logRanges.push(body.params[0]);
      if (a === "notjson") return { ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token <"); } };
      if (a === "rpcerror") return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "query exceeds max results" } }) };
      if (a !== 200) return { ok: false, status: a, json: async () => ({ error: a === 403 ? "Archive requests require a personal token" : "too many requests" }) };
      const result = body.method === "eth_call" ? "0x" + word(200) + word(300) + word(2)
        : /** @type {any} */ (thread)[parseInt(body.params[0].fromBlock, 16)] || [];
      return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
    },
  });
  vm.runInContext(SRC, ctx);
  await vm.runInContext(INLINE, ctx);
  return { urls, logRanges, drawn, counts: nodes.counts.textContent };
}

test("first node 403, second 429: the working example draws from the third at once, with 1 note hidden: spam", async () => {
  const page = await example((url) => (url === NODES[0] ? 403 : url === NODES[1] ? 429 : 200));
  assert.deepEqual(page.drawn, ["kept note"]);
  assert.equal(page.counts, "1 note hidden: spam");
  // each of the three reads (target, block 300, block 200) went 403, 429, then publicnode
  assert.deepEqual(page.urls, [0, 1, 2].flatMap(() => NODES.slice(0, 3)));
});

test("a 400 about range, a body that is not JSON and a JSON-RPC error each move to the next node", async () => {
  const kinds = /** @type {const} */ ([400, "notjson", "rpcerror"]);
  for (const k of kinds) {
    const page = await example((url) => (url === NODES[0] ? k : 200));
    assert.equal(page.counts, "1 note hidden: spam", String(k));
    assert.deepEqual(page.urls, [0, 1, 2].flatMap(() => NODES.slice(0, 2)), String(k));
  }
  const all = await example((url) => (url === NODES[3] ? 200 : 429));
  assert.equal(all.counts, "1 note hidden: spam", "three refusals, the fourth node answers");
});

test("the working example never asks for a log range wider than 2,000 blocks, and refuses to", async () => {
  const page = await example(() => 200);
  assert.ok(page.logRanges.length >= 2);
  for (const r of page.logRanges) assert.ok(parseInt(r.toBlock, 16) - parseInt(r.fromBlock, 16) + 1 <= 2000, JSON.stringify(r));
  const ctx = vm.createContext({ AbortController, TextDecoder, console, setTimeout: () => 0, clearTimeout: () => {},
    document: { getElementById: (/** @type {string} */ id) => (id === "counts" ? {} : null), createElement: () => ({}) }, fetch: () => { throw new Error("no request expected"); },
    hidelists: { check: async () => ({ action: "show" }), line: () => "" } });
  await vm.runInContext(INLINE, ctx);
  await assert.rejects(vm.runInContext('rpc("eth_getLogs", [{ fromBlock: "0x1", toBlock: "0x7d1" }])', ctx), /2000 blocks/);
  await assert.rejects(vm.runInContext('rpc("eth_getLogs", [{ fromBlock: "0x1", toBlock: "0x7d0" }])', ctx), /no request expected|RPC unavailable/);
});

test("hidelists.js: a 403 then a 429 move a holder check to publicnode at once", async () => {
  /** @type {string[]} */ const urls = [];
  const ctx = vm.createContext({ AbortController, console, setTimeout: () => 0, clearTimeout: () => {},
    document: { currentScript: { getAttribute: (/** @type {string} */ n) => ({ "data-show": "holders-only", "data-tokens": "0x" + "cd".repeat(20) })[n] ?? null },
      readyState: "complete", querySelectorAll: () => [] },
    fetch: async (/** @type {string} */ url) => {
      urls.push(url);
      if (url === NODES[0]) return { ok: false, status: 403, json: async () => ({}) };
      if (url === NODES[1]) return { ok: false, status: 429, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ result: "0x" + word(1) }) };
    } });
  vm.runInContext(SRC, ctx);
  const a = await /** @type {any} */ (ctx).hidelists.check(`${TARGET}/${KEEP}`, "0x" + "11".repeat(20), 1);
  assert.equal(a.action, "show", "the holder is found through the third node");
  assert.deepEqual(urls, NODES.slice(0, 3));
});

// ---- "use this list": the two tabs' texts ----
function page() {
  const ctx = vm.createContext({ document: { getElementById: () => null }, console, setTimeout, clearTimeout });
  vm.runInContext(APP, ctx);
  return /** @type {any} */ (ctx).hidelistsPage;
}
const ID = "b9c08bf8-dc01-4140-b2ce-554b816e095a";

test('"building on imd": the requested text with the list\'s name and id', () => {
  const p = page();
  assert.equal(p.imdBrief([{ id: ID, name: "general" }]),
    `add moderation with the hide list "general": copy https://hidelists.imd.site/hidelists.js into this site's own files at build, check its sha-256 against https://hidelists.imd.site/hidelists.js.sha256, and load it from ./hidelists.js with data-lists="${ID}". it filters the sidenotes thread on the page. imd sites cannot load scripts from other sites. full steps: https://hidelists.imd.site/integrate.txt`);
  assert.match(p.imdBrief([{ id: ID, name: "general" }], "holders-first", "hold"),
    /data-lists="[^"]+" data-tokens="0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7:1" data-show="holders-first" data-fallback="hold"\./);
  assert.match(p.imdBrief([{ id: "a", name: "one" }, { id: "b", name: "two" }, { id: "c", name: "three" }]),
    /^add moderation with the hide lists "one", "two" and "three": .* data-lists="a, b, c"\. a note is hidden if any of these lists hides it\. /);
});

test('"any other site": the two sidenotes lines, then this list\'s line', () => {
  const p = page();
  assert.deepEqual([...p.otherLines([ID])], [
    '<script src="https://sidenotes.imd.site/sidenotes.js" defer></script>',
    '<div data-sidenotes="https://name.imd.site"></div>',
    `<script src="https://hidelists.imd.site/hidelists.js" data-lists="${ID}"></script>`,
  ]);
  assert.equal(p.otherLines(["a", "b"], "holders-only", "hold")[2],
    '<script src="https://hidelists.imd.site/hidelists.js" data-lists="a, b" data-tokens="0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7:1" data-show="holders-only" data-fallback="hold"></script>');
});
