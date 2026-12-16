import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)];

test("three sections in order (lists, create, how it works) and IMD minimum of one", () => {
  // Updated for the heartbeat redesign: the documentation is now section 03, with the working example in it.
  const headings = [...html.matchAll(/<section[^>]*>\s*<h2[^>]*>(.*?)<\/h2>/g)];
  assert.deepEqual(headings.map(m => m[1]), ["Lists", "Create a list", "How it works"]);
  assert.match(html, /data-tokens="0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7:1"/);
});

test("plain local script before the reader, no HTML injection or wallet calls", () => {
  assert.equal(scripts.length, 3); // hidelists.js, the reader, then the page's app.js
  assert.equal(scripts[0][1].trim(), 'src="./hidelists.js" data-lists="lists/example.json"');
  assert.match(scripts[1][2], /hidelists\.check\(/);
  assert.equal(scripts[2][1].trim(), 'src="./app.js"');
  assert.doesNotMatch(html, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|window\.ethereum|\.request\s*\(|eth_requestAccounts|eth_send|personal_sign|wallet_/i);
});

const word = n => n.toString(16).padStart(64, "0");
const target = "eip155:1:0x6225e2eacdf209fa4c28c14e645135176b805898";
const string = s => {
  const bytes = Buffer.from(s);
  return word(bytes.length) + bytes.toString("hex").padEnd(Math.ceil(bytes.length / 32) * 64, "0");
};
function log(id, author, kind, parent, previous, text = "") {
  const head = [parent, kind, previous, 0, 0, id, 256, 256 + string(target).length / 2];
  return {
    topics: ["", "0x" + word(id), "0x" + word(author)],
    data: "0x" + head.map(word).join("") + string(target) + string(text),
    logIndex: id, blockNumber: id > 3 ? "0xb" : "0xa"
  };
}

test("only an author's own hide removes a note before filtering", async () => {
  const visible = "<b>hello 🌍</b>";
  const logs = {
    "0xb": [log(4, 1, 2, 1, 10), log(5, 2, 2, 2, 11), log(6, 1, 3, 2, 11)],
    "0xa": [log(1, 1, 0, 0, 0, "removed"), log(2, 1, 0, 0, 10, visible),
            log(3, 1, 0, 0, 10, "filtered")]
  };
  const notes = [];
  const nodes = { notes: { append: p => notes.push(p.textContent) }, counts: {}, policy: {} };
  const checked = [];
  const methods = [];
  await runInNewContext(scripts[1][2], {
    AbortSignal, TextDecoder,
    document: { getElementById: id => nodes[id], createElement: () => ({}) },
    async fetch(url, opts) {
      if (url === "policy/general.txt") return { ok: true, text: async () => "<i>policy</i>" };
      const { method, params } = JSON.parse(opts.body);
      methods.push(method);
      const result = method === "eth_call" ? "0x" + word(10) + word(11) + word(3) : logs[params[0].fromBlock];
      return { ok: true, json: async () => ({ result }) };
    },
    hidelists: {
      async check(ref, author, block) {
        checked.push([ref, author, block]);
        return { action: ref.endsWith(word(3)) ? "hide" : "show" };
      },
      line: answers => answers.map(a => a.action).join(",")
    }
  });
  assert.deepEqual(methods, ["eth_call", "eth_getLogs", "eth_getLogs"]);
  assert.deepEqual(checked, [3, 2].map(id => [target + "/0x" + word(id), "0x" + word(1).slice(-40), 10]));
  assert.deepEqual(notes, [visible]);
  assert.equal(nodes.counts.textContent, "hide,show");
  assert.equal(nodes.policy.textContent, "<i>policy</i>");
});

const library = readFileSync(new URL("../site/hidelists.js", import.meta.url), "utf8");
const primary = "https://rpc.mevblocker.io";
const fallback = "https://rpc.flashbots.net";
const contract = target.split(":")[2];
const hash = "0x1f8585e42b6b597b0c8ebe77dd71e5418e69d35d16656f7983947ff241a84001";
const topic = "0x94d608d7839641065dab138f6f1de153b120f8e2ab086f1b58f7a91c50e0197c";
const targetCall = [primary, "eth_call", [{ to: contract, data: "0x90c9d877" + hash.slice(2) }, "latest"]];
const logsCall = (url, height) => [url, "eth_getLogs", [{
  address: contract, fromBlock: height, toBlock: height, topics: [topic, null, null, hash]
}]];

async function readThread(last, replies) {
  const calls = [], drawn = [];
  const nodes = { notes: { append: p => drawn.push(p.textContent) }, counts: {}, policy: {} };
  const context = {
    AbortSignal, TextDecoder,
    document: {
      currentScript: { getAttribute: name => name === "data-lists" ? "lists/example.json" : null },
      getElementById: id => nodes[id], createElement: () => ({})
    },
    async fetch(url, opts) {
      if (url === "policy/general.txt") return { ok: true, text: async () => "policy" };
      if (url === "lists/example.json") return { ok: true, json: async () => ({
        hidelists: 1, entries: [{ ref: target + "/0x" + word(2), action: "hide", reason: "spam" }]
      }) };
      const { method, params } = JSON.parse(opts.body);
      calls.push([url, method, params]);
      const result = method === "eth_call" ? "0x" + word(last ? 10 : 0) + word(last) + word(last ? 4 : 0) : replies.shift();
      if (result instanceof Error) throw result;
      return { ok: true, json: async () => ({ result }) };
    }
  };
  runInNewContext(library, context);
  await runInNewContext(scripts[1][2], context);
  return { calls, drawn, counts: nodes.counts.textContent };
}

test("empty primary logs retry each linked block and filter fallback notes before drawing", async () => {
  const page = await readThread(11, [
    [], [log(4, 1, 0, 0, 10, "middle"), log(5, 1, 0, 0, 11, "newest")],
    [], [log(1, 1, 0, 0, 0, "oldest"), log(2, 1, 0, 0, 10, "listed")]
  ]);
  assert.deepEqual(page.calls, [
    targetCall, logsCall(primary, "0xb"), logsCall(fallback, "0xb"),
    logsCall(primary, "0xa"), logsCall(fallback, "0xa")
  ]);
  assert.deepEqual(page.drawn, ["newest", "middle", "oldest"]);
  assert.equal(page.counts, "1 note hidden: spam");
});

test("fallback logs must still point to a strictly earlier block", async () => {
  const page = await readThread(11, [[], [log(4, 1, 0, 0, 11, "partial")]]);
  assert.deepEqual(page.calls, [targetCall, logsCall(primary, "0xb"), logsCall(fallback, "0xb")]);
  assert.deepEqual(page.drawn, []);
  assert.equal(page.counts, "Could not read the thread. Reload to try again.");
});

for (const failure of ["empty", "unavailable"]) {
  test(`every node ${failure} at prevBlock leaves no partial notes`, async () => {
    const reply = () => failure === "empty" ? [] : new Error("offline");
    const page = await readThread(11, [[log(4, 1, 0, 0, 10, "partial")], reply(), reply(), reply(), reply()]);
    assert.deepEqual(page.calls, [
      targetCall, logsCall(primary, "0xb"), logsCall(primary, "0xa"), logsCall(fallback, "0xa"),
      logsCall("https://ethereum-rpc.publicnode.com", "0xa"), logsCall("https://eth.drpc.org", "0xa")
    ]);
    assert.deepEqual(page.drawn, []);
    assert.equal(page.counts, "Could not read the thread. Reload to try again.");
  });
}

test("zero last block is an empty thread without log requests or fallback", async () => {
  const page = await readThread(0, []);
  assert.deepEqual(page.calls, [targetCall]);
  assert.deepEqual(page.drawn, []);
  assert.equal(page.counts, "No notes yet.");
});

async function example(targets, schedule) {
  const list = JSON.parse(readFileSync(new URL("../site/lists/example.json", import.meta.url)));
  list.schedule = schedule;
  const runs = [], notes = [], requests = [];
  const nodes = { policy: {}, counts: {}, notes: { append: p => notes.push(p.textContent) },
    runs: { appendChild: a => runs.push(a) } };
  const context = {
    AbortSignal, TextDecoder,
    document: {
      currentScript: { getAttribute: name => name === "data-lists" ? "lists/example.json" : null },
      getElementById: id => nodes[id], createElement: tag => ({ tag }), createTextNode: t => ({ tag: "#text", textContent: t })
    },
    async fetch(url, opts) {
      requests.push(url);
      if (url === "policy/general.txt") return { ok: true, text: async () => "policy" };
      if (url === "lists/example.json") return { ok: true, json: async () => list };
      if (url === "https://api.imd.fun/schedules/" + schedule)
        return { ok: true, json: async () => ({ runs: { remaining: 5 } }) };
      const { method } = JSON.parse(opts.body);
      const result = method === "eth_call" ? targets.shift() : [log(1, 1, 0, 0, 0, "visible")];
      return { ok: true, json: async () => ({ result }) };
    }
  };
  runInNewContext(library, context);
  await runInNewContext(scripts[1][2], context);
  await new Promise(resolve => setImmediate(resolve));
  return { runs, notes, requests, count: nodes.counts.textContent };
}

test("standalone reader shows the scheduled list link", async () => {
  const id = "0b6f2c1e-6a5d-4c8e-9f3a-2d1b7c4e5f60";
  const page = await example(["0x" + word(0).repeat(3)], id);
  assert.equal(page.runs.length, 2);
  assert.deepEqual(page.runs[0], { tag: "#text", textContent: "hidelists example: " }, "the name is plain text");
  assert.equal(page.runs[1].tag, "a");
  assert.equal(page.runs[1].textContent, "5 runs left");
  assert.equal(page.runs[1].href, "https://explorer.imd.fun/heartbeats/" + id);
  assert.equal(page.requests.filter(u => u.startsWith("https://api.imd.fun/")).length, 1);
});

test("malformed targets retry and two invalid answers give a read error", async () => {
  for (const bad of ["0x", "0x" + word(0).repeat(2), "0x" + "x".repeat(192)]) {
    const page = await example([bad, "0x" + word(10) + word(10) + word(1)], null);
    assert.deepEqual(page.notes, ["visible"]);
    assert.deepEqual(page.requests.filter(u => u.startsWith("https:")), [primary, fallback, primary]);
    assert.deepEqual(page.runs, []);
  }
  const both = await example(["0x", "0x"], null);
  assert.equal(both.count, "Could not read the thread. Reload to try again.");
  assert.deepEqual(both.notes, []);
});
