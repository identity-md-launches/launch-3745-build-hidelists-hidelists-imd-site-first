// @ts-check
// Heartbeat lists and data-fallback, run against dist/hidelists.js in a VM with a fake fetch.
// Fixture: tests/fixtures/heartbeat.json, one heartbeat list with three runs; the newest fails its sha-256 check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../dist/hidelists.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../dist/app.js", import.meta.url), "utf8");
const FIX = JSON.parse(readFileSync(new URL("./fixtures/heartbeat.json", import.meta.url), "utf8"));
const EXAMPLE = JSON.parse(readFileSync(new URL("../dist/lists/example.json", import.meta.url), "utf8"));
const C = "0x6225e2eacdf209fa4c28c14e645135176b805898";
const ref = (/** @type {string} */ b) => `eip155:1:${C}/0x${b.repeat(32)}`;
const ID = FIX.schedule.id;
const RAW = "https://raw.githubusercontent.com/Identity-md/research/main/jobs/";
const plain = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v));
const STRANGER = "0x" + "22".repeat(20);

/** A fake AbortSignal.timeout: the 12 s deadline fires after `ms` real milliseconds instead. */
function fakeAbortSignal(ms = 40) {
  return {
    /** @param {number} wait */
    timeout(wait) {
      assert.equal(wait, 12000, "lists get 12 seconds");
      /** @type {(() => void)[]} */ const fns = [];
      const s = { aborted: false, addEventListener: (/** @type {string} */ _e, /** @type {() => void} */ f) => fns.push(f) };
      setTimeout(() => { s.aborted = true; fns.forEach((f) => f()); }, ms).unref();
      return s;
    },
  };
}

/**
 * @param {Record<string, string>} attrs
 * @param {{schedules?: Record<string, any>, runs?: Record<string, any>, files?: Record<string, any>, stall?: string[]}} opt
 */
function load(attrs, opt = {}) {
  /** @type {string[]} */ const calls = [];
  const schedules = opt.schedules || { [ID]: FIX.schedule };
  const runs = opt.runs || FIX.runs;
  const files = opt.files || { "lists/example.json": EXAMPLE };
  const res = (/** @type {number} */ status, /** @type {string} */ body) => Promise.resolve({
    ok: status >= 200 && status < 300, status,
    json: () => Promise.resolve(JSON.parse(body)),
    text: () => Promise.resolve(body),
    arrayBuffer: () => Promise.resolve(new TextEncoder().encode(body).buffer),
  });
  /** @param {string} url */
  const fetch = (url) => {
    calls.push(url);
    if ((opt.stall || []).some((s) => url.includes(s))) return new Promise(() => {}); // never answers
    if (url in files) return files[url] === 404 ? res(404, "") : res(200, JSON.stringify(files[url]));
    if (url.startsWith("https://api.imd.fun/schedules/")) {
      const s = schedules[url.slice(30)];
      return s ? res(200, JSON.stringify(s)) : res(404, "");
    }
    if (url.startsWith(RAW)) {
      const [job, ...rest] = url.slice(RAW.length).split("/");
      const run = runs[job];
      const path = rest.join("/");
      if (!run) return res(404, "");
      if (path === "_identitymd/manifest.json") return run.manifest ? res(200, JSON.stringify(run.manifest)) : res(404, "");
      if (path === "files/artifacts/report.md") return res(200, run.report);
      return res(404, "");
    }
    return Promise.reject(new Error("unexpected fetch " + url));
  };
  const document = {
    currentScript: { getAttribute: (/** @type {string} */ n) => attrs[n] ?? null },
    readyState: "complete", querySelectorAll: () => [],
    createElement: () => ({}), createTextNode: () => ({}),
  };
  const ctx = vm.createContext({ document, fetch, crypto: globalThis.crypto, TextDecoder, AbortSignal: fakeAbortSignal(), setTimeout: (/** @type {() => void} */ f) => setImmediate(f), console });
  vm.runInContext(SRC, ctx);
  return { api: /** @type {any} */ (ctx).hidelists, calls };
}

/** Builds a valid run (manifest hash matches) for the given entries. */
function run(/** @type {string} */ job, /** @type {number} */ checked, /** @type {[string, string][]} */ entries) {
  const report = "# run\n\n```json\n" + JSON.stringify({ hidelists: 1, name: "n", sources: [{ kind: "sidenotes", chain: 1, contract: C, checked }], entries: entries.map(([r, reason]) => ({ ref: ref(r), action: "hide", reason })) }) + "\n```\n";
  return { manifest: { artifacts: [{ name: "report", path: "artifacts/report.md", hash: createHash("sha256").update(report).digest("hex") }] }, report };
}

test("fixture: run 3's report really does not match its manifest; runs 1 and 2 do", () => {
  const ok = Object.values(FIX.runs).map((/** @type {any} */ r) => createHash("sha256").update(r.report).digest("hex") === r.manifest.artifacts[0].hash);
  assert.deepEqual(ok, [true, true, false]);
});

test("a heartbeat list is the union of its valid runs; the run failing sha-256 is skipped; checked is the highest", async () => {
  const { api } = load({ "data-lists": ID });
  const l = await api.heartbeat(ID);
  assert.equal(l.name, "calm notes");
  assert.equal(l.schedule, ID);
  assert.deepEqual(plain(l.hides), { [ref("11")]: "spam", [ref("22")]: "scam" }, "run 3's threat entry is not used");
  assert.equal(l.sources.length, 1);
  assert.equal(l.sources[0].checked, 200, "run 2 checked the most; run 3's 300 is not trusted");
  assert.deepEqual(plain(l.runs.map((/** @type {any} */ r) => r.status)), ["invalid", "valid", "valid"]);
  assert.match(l.report, /bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb\/files\/artifacts\/report\.md$/);
  // run 2's report quotes an earlier json block; only its last block counts
  assert.ok(!(ref("99") in l.hides));
  assert.deepEqual(plain(await api.check(ref("22"), STRANGER, 1)), { action: "hide", reason: "scam" });
  assert.deepEqual(plain(await api.check(ref("11"), STRANGER, 1)), { action: "hide", reason: "spam" });
  assert.deepEqual(plain(await api.check(ref("33"), STRANGER, 1)), { action: "show", reason: "" });
});

test("data-lists mixes heartbeat ids and list file URLs; holders-first reviews up to the union's checked block", async () => {
  const { api } = load({ "data-lists": `lists/example.json, ${ID.toUpperCase()}`, "data-show": "holders-first" });
  assert.deepEqual(plain(await api.check(EXAMPLE.entries[0].ref, STRANGER, 1)), { action: "hide", reason: "spam" });
  assert.deepEqual(plain(await api.check(ref("22"), STRANGER, 1)), { action: "hide", reason: "scam" });
  // the example file checked through 26633040, so any block up to there is reviewed
  assert.equal((await api.check(ref("44"), STRANGER, 150)).action, "show");
  assert.equal((await api.check(ref("44"), STRANGER, 26633041)).reason, "waiting for review");
  assert.equal(api.line([]), "");
});

test("unfinished or missing runs are skipped", async () => {
  const runs = { ...FIX.runs, "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb": { manifest: null } };
  const { api } = load({ "data-lists": ID }, { runs });
  const l = await api.heartbeat(ID);
  assert.deepEqual(plain(l.hides), { [ref("11")]: "spam" });
  assert.equal(l.sources[0].checked, 100);
  assert.deepEqual(plain(l.runs.map((/** @type {any} */ r) => r.status)), ["invalid", "missing", "valid"]);
});

test("only the 7 newest valid runs count", async () => {
  /** @type {Record<string, any>} */ const runs = {};
  const latest = [];
  for (let seq = 1; seq <= 9; seq++) {
    const job = `0000000${seq}-0000-4000-8000-000000000000`;
    runs[job] = run(job, seq * 10, [[String(seq).repeat(2), "spam"]]);
    latest.push({ seq, result: { id: job } });
  }
  const { api } = load({ "data-lists": ID }, { schedules: { [ID]: { ...FIX.schedule, latest } }, runs });
  const l = await api.heartbeat(ID);
  assert.deepEqual(Object.keys(l.hides).sort(), ["33", "44", "55", "66", "77", "88", "99"].map(ref).sort());
  assert.equal(l.sources[0].checked, 90);
});

test("a heartbeat that is not a list (wrong first line or action) is skipped", async () => {
  const other = { ...FIX.schedule, input: { objective: "weekly digest\nhidelist: not on the first line" } };
  const { api } = load({ "data-lists": ID }, { schedules: { [ID]: other } });
  assert.deepEqual(plain(await api.check(ref("22"), STRANGER, 1)), { action: "show", reason: "" });
  assert.equal(api.line([]), "list skipped: " + ID);
  assert.equal(api.heartbeatInfo({ ...FIX.schedule, action: "oracle.request" }), null);
  assert.equal(api.heartbeatInfo(FIX.schedule).policy, "hide threats, doxxing, scams, illegal content and spam. <img src=x onerror=alert(1)>");
});

test('data-fallback="show" (default): a list that never answers is skipped after the deadline and notes show', async () => {
  const { api } = load({ "data-lists": `lists/example.json, ${ID}` }, { stall: ["/schedules/"] });
  assert.equal(api.settings.fallback, "show");
  assert.deepEqual(plain(await api.check(ref("44"), STRANGER, 1)), { action: "show", reason: "" });
  assert.deepEqual(plain(await api.check(EXAMPLE.entries[0].ref, STRANGER, 1)), { action: "hide", reason: "spam" }, "the readable list still applies");
  assert.equal(api.line([{ action: "hide", reason: "spam" }]), "1 note hidden: spam; list skipped: " + ID);
});

test('data-fallback="show": a stalled report body (raw.githubusercontent.com) is also bounded', async () => {
  const { api } = load({ "data-lists": ID }, { stall: ["files/artifacts/report.md"] });
  assert.equal((await api.check(ref("22"), STRANGER, 1)).action, "show");
  assert.equal(api.line([]), "list skipped: " + ID);
});

test('data-fallback="hold": an unreadable list holds every note behind one plain retry line', async () => {
  const { api } = load({ "data-lists": `lists/example.json, ${ID}`, "data-fallback": "Hold" }, { stall: ["/schedules/"] });
  assert.equal(api.settings.fallback, "hold");
  const answers = [await api.check(ref("44"), STRANGER, 1), await api.check(EXAMPLE.entries[0].ref, STRANGER, 1)];
  assert.deepEqual(plain(answers), [{ action: "hide", reason: "list unreadable" }, { action: "hide", reason: "list unreadable" }]);
  assert.equal(api.line(answers), "Notes are held because a list could not be read. Reload to try again.");
});

test('data-fallback="hold" with every list readable behaves exactly like show', async () => {
  const { api } = load({ "data-lists": ID, "data-fallback": "hold" });
  assert.deepEqual(plain(await api.check(ref("44"), STRANGER, 1)), { action: "show", reason: "" });
  assert.deepEqual(plain(await api.check(ref("22"), STRANGER, 1)), { action: "hide", reason: "scam" });
});

test("a 404 list file is unreadable too: hold holds, show skips", async () => {
  const hold = load({ "data-lists": "gone.json", "data-fallback": "hold" }, { files: { "gone.json": 404 } }).api;
  assert.equal((await hold.check(ref("44"), STRANGER, 1)).reason, "list unreadable");
  const show = load({ "data-lists": "gone.json" }, { files: { "gone.json": 404 } }).api;
  assert.equal((await show.check(ref("44"), STRANGER, 1)).action, "show");
});

// ---- the page's own helpers (dist/app.js) ----
function page() {
  const ctx = vm.createContext({ document: { getElementById: () => null }, console });
  vm.runInContext(APP, ctx);
  return /** @type {any} */ (ctx).hidelistsPage;
}

test("create form: the brief fills in name and policy, starts with 'hidelist: <name>' and is read back as a list", () => {
  const p = page();
  const b = p.brief('  calm\n "notes"  ', "hide scams.");
  const lines = b.split("\n");
  assert.equal(lines[0], 'hidelist: calm "notes"');
  assert.equal(lines[3], "policy. hide scams.");
  assert.equal(lines.length, 8);
  const json = /\{"hidelists":1,"name":"(.*?)","sources"/.exec(b);
  assert.equal(json && JSON.parse('"' + json[1] + '"'), 'calm "notes"', "the name is JSON-escaped inside the block");
  assert.ok(b.includes('"contract":"0x6225e2eacdf209fa4c28c14e645135176b805898","checked":<newest block read>'));
  const { api } = load({});
  const info = api.heartbeatInfo({ id: ID, action: "job.open", input: { objective: b } });
  assert.equal(info.name, 'calm "notes"');
  assert.equal(info.policy, "hide scams.");
});

test("use this list: the line carries the heartbeat id and follows the choices", () => {
  const p = page();
  assert.equal(p.scriptLine(ID, "all", "show"), `<script src="https://hidelists.imd.site/hidelists.js"\n  data-lists="${ID}"></script>`);
  const held = p.scriptLine(ID, "holders-only", "hold");
  assert.match(held, /data-show="holders-only"/);
  assert.match(held, /data-tokens="0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7:1"/);
  assert.match(held, /data-fallback="hold"/);
  assert.doesNotMatch(p.scriptLine(ID, "holders-first", "show"), /data-fallback/);
});

test("table formatting: cadence and last-ran wording", () => {
  const p = page();
  assert.equal(p.cadence({ every: "P1D" }), "every day");
  assert.equal(p.cadence({ every: "PT24H" }), "every day");
  assert.equal(p.cadence({ every: "PT1H" }), "every hour");
  assert.equal(p.cadence({ every: "PT12H" }), "every 12 hours");
  assert.equal(p.cadence({ cron: "30 10 * * *", tz: "UTC" }), "every day at 10:30 UTC");
  const now = Date.parse("2026-12-15T16:00:00Z");
  assert.equal(p.ago("2026-12-15T10:00:00Z", now), "last ran 6 h ago");
  assert.equal(p.ago(null, now), "not run yet");
});

test("the page sets text only: no innerHTML, no wallet, only the allowed hosts", () => {
  for (const src of [SRC, APP]) {
    assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|window\.ethereum|eth_requestAccounts|eth_send|personal_sign|wallet_/);
  }
  const hosts = [...APP.matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]).filter((h, i, a) => a.indexOf(h) === i).sort();
  assert.deepEqual(hosts, ["api.imd.fun", "eth.drpc.org", "ethereum-rpc.publicnode.com", "explorer.imd.fun", "github.com", "hidelists.imd.site", "raw.githubusercontent.com"]);
});
