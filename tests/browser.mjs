// @ts-check
// Browser check of the finished export: serves dist/ under /preview/, reads the live thread through
// the page's own public RPCs, and checks layout, network and failure states.
// node tests/browser.mjs [--out dir-for-screenshots] [--engines chromium,webkit] [--rpc url]
// --rpc answers the page's calls to the two public RPCs from another Ethereum mainnet endpoint, so a
// run does not depend on their free-tier rate limits. Without it the public RPCs are used as is.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";

const args = process.argv.slice(2);
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : "test/scratch/shots";
const RPC = args.includes("--rpc") ? args[args.indexOf("--rpc") + 1] : "";
/** @param {import("playwright").Page} page */
async function prepare(page) {
  if (!RPC) return page;
  await page.route(/^https:\/\/(ethereum-rpc\.publicnode\.com|eth\.drpc\.org)\/?$/, async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: req.postData() || "" });
    return route.fulfill({ status: r.status, contentType: "application/json", headers: cors, body: await r.text() });
  });
  return page;
}
const engines = (args.includes("--engines") ? args[args.indexOf("--engines") + 1] : "chromium,webkit").split(",");
await mkdir(out, { recursive: true });
const dist = new URL("../dist", import.meta.url).pathname;
const server = await serve(dist);
const ALLOWED = ["127.0.0.1", "ethereum-rpc.publicnode.com", "eth.drpc.org", "api.imd.fun"];
let failures = 0;
/** @param {boolean} ok @param {string} what */
const expect = (ok, what) => { console.log(`${ok ? "pass" : "FAIL"}  ${what}`); if (!ok) failures++; };

for (const name of engines) {
  const browser = await (name === "webkit" ? webkit : chromium).launch();
  for (const width of [390, 1280, 320]) {
    const page = await prepare(await browser.newPage({ viewport: { width, height: width === 1280 ? 800 : 844 } }));
    /** @type {string[]} */ const errors = [];
    /** @type {string[]} */ const hosts = [];
    /** @type {string[]} */ const failed = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (r) => hosts.push(new URL(r.url()).hostname));
    /** @type {string[]} */ const bad = [];
    page.on("requestfailed", (r) => failed.push(r.url()));
    page.on("response", (r) => { if (r.status() >= 400) bad.push(`${new URL(r.url()).hostname} ${r.status()}`); });
    await page.goto(server.url);
    await page.waitForFunction(() => document.getElementById("counts")?.textContent !== "Reading notes…", null, { timeout: 60000 });
    const s = await page.evaluate(() => ({
      counts: document.getElementById("counts")?.textContent,
      notes: Array.from(document.querySelectorAll("#notes p")).map((p) => p.textContent),
      policy: document.getElementById("policy")?.textContent,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      threadTop: document.getElementById("thread")?.getBoundingClientRect().top,
      h1: getComputedStyle(document.querySelector("h1") || document.body).fontSize,
    }));
    const tag = `${name} ${width}px`;
    console.log(`${tag}: counts "${s.counts}", notes ${JSON.stringify(s.notes)}, thread top ${Math.round(s.threadTop || 0)}px, h1 ${s.h1}`);
    expect(s.counts === "1 note hidden: spam", `${tag} counts line is "1 note hidden: spam"`);
    expect(!s.notes.some((t) => t?.startsWith("test note for hidelists")), `${tag} the listed note is not drawn`);
    expect(s.notes.includes("writing from appcaster") && s.notes.includes("hi"), `${tag} other live notes are drawn as text`);
    expect(!!s.policy?.startsWith("hide: threats of violence"), `${tag} policy text loads`);
    expect(s.overflow <= 0, `${tag} no horizontal scroll (${s.overflow}px)`);
    // A public RPC that rate-limits answers 403/429; the page then tries the next one. That is the
    // RPC's state, not the site's, so it is reported, and only other HTTP errors fail the check.
    const rpcBad = bad.filter((b) => /publicnode|drpc/.test(b));
    if (rpcBad.length) console.log(`note  ${tag} public RPC answered ${rpcBad.join(", ")}; the page fell back to the next RPC`);
    let allowance = rpcBad.length;
    const siteErrors = errors.filter((e) => !(e.startsWith("Failed to load resource") && allowance-- > 0));
    expect(bad.length === rpcBad.length, `${tag} no HTTP errors from the site ${bad.join(" ")}`);
    expect(siteErrors.length === 0, `${tag} no console errors ${siteErrors.join(" | ")}`);
    expect(failed.length === 0, `${tag} no failed requests ${failed.join(" ")}`);
    expect(hosts.every((h) => ALLOWED.includes(h)), `${tag} only lists and public RPC are contacted: ${[...new Set(hosts)].join(", ")}`);
    if (width !== 320) await page.screenshot({ path: join(out, `${name}-${width}-first.png`) });
    if (width !== 320) await page.screenshot({ path: join(out, `${name}-${width}-full.png`), fullPage: true });
    if (name === "chromium" && width === 390) {
      await page.keyboard.press("Tab");
      const f = await page.evaluate(() => { const a = document.activeElement; const cs = a && getComputedStyle(a); return a && cs ? `${a.tagName} "${a.textContent}" outline ${cs.outlineStyle} ${cs.outlineWidth}` : "none"; });
      console.log(`${tag} first Tab stop: ${f}`);
      expect(f.startsWith("A \"example list\""), `${tag} first Tab stop is the example list link`);
      await page.screenshot({ path: join(out, `${name}-${width}-focus.png`) });
      await Promise.all([page.waitForURL(/lists\/example\.json$/), page.keyboard.press("Enter")]);
      expect((await page.content()).includes("0028e655-59ba-4a4a-a3e8-84d6bbc94ee5"), `${tag} example list link opens the JSON relative to the subpath`);
    }
    await page.close();
  }
  // A real sidenotes.js thread filtered by the exported hidelists.js. The test page exists only in
  // this check: it is answered by the route below, next to the export, and is not part of dist/.
  const live = await prepare(await browser.newPage({ viewport: { width: 390, height: 844 } }));
  const THREAD_PAGE = `${server.url}thread-check.html`;
  await live.route(THREAD_PAGE, (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><title>thread check</title>
<div data-sidenotes="eip155:1:0x6225e2eacdf209fa4c28c14e645135176b805898"></div>
<script src="hidelists.js" data-lists="lists/example.json"></script>
<script src="https://sidenotes.imd.site/sidenotes.js" defer></script>` }));
  await live.goto(THREAD_PAGE);
  const lineOk = await live.waitForFunction(() => document.querySelector(".hl-line p")?.textContent === "1 note hidden: spam", null, { timeout: 60000 }).then(() => true, () => false);
  const body = await live.evaluate(() => document.querySelector("[data-sidenotes]")?.textContent || "");
  expect(lineOk, `${name} sidenotes.js thread shows "1 note hidden: spam" (${await live.evaluate(() => document.querySelector(".hl-line")?.textContent)})`);
  expect(body.includes("writing from appcaster") && !body.includes("test note for hidelists"), `${name} sidenotes.js thread draws other notes and not the listed one`);
  await live.screenshot({ path: join(out, `${name}-sidenotes-thread.png`), fullPage: true });
  await live.close();
  // Failure states: no RPC, and a missing list.
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route(/publicnode|drpc/, (r) => r.abort());
  await page.goto(server.url);
  await page.waitForFunction(() => document.getElementById("counts")?.textContent !== "Reading notes…", null, { timeout: 60000 });
  const down = await page.textContent("#counts");
  expect(down === "Could not read the thread. Reload to try again.", `${name} RPC down: "${down}"`);
  await page.close();
  const p2 = await prepare(await browser.newPage({ viewport: { width: 390, height: 844 } }));
  await p2.route(/lists\/example\.json$/, (r) => r.fulfill({ status: 404, body: "" }));
  await p2.goto(server.url);
  await p2.waitForFunction(() => document.getElementById("counts")?.textContent !== "Reading notes…", null, { timeout: 60000 });
  const skipped = await p2.textContent("#counts");
  expect(skipped === "list skipped: lists/example.json", `${name} list missing: "${skipped}"`);
  await p2.close();
  await browser.close();
}
server.close();
console.log(RPC ? "RPC calls answered through --rpc" : "RPC calls went to the public RPCs");
console.log(failures ? `${failures} failed` : "all browser checks passed");
process.exit(failures ? 1 : 0);
