// @ts-check
// Browser check of the finished export at 1280, 390 and 320 px. Serves dist/ under /preview/.
// api.imd.fun is answered from tests/fixtures/heartbeat.json (live IMD has no hidelist heartbeat yet),
// plus a frozen copy and one run pointing at the real tested job 0acfbb02, read live from GitHub.
// node tests/browser.mjs [--out dir] [--executable chromium-path] [--rpc url] [--skip-stall]
// --rpc answers the page's calls to the two public RPCs from another Ethereum mainnet endpoint.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";

const args = process.argv.slice(2);
const opt = (/** @type {string} */ k, d = "") => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = opt("--out", "test/scratch/shots");
const RPC = opt("--rpc");
const FIX = JSON.parse(await readFile(new URL("./fixtures/heartbeat.json", import.meta.url), "utf8"));
const RAW = "https://raw.githubusercontent.com/Identity-md/research/main/jobs/";
const TESTED = "0acfbb02-667f-4ec2-ad7c-a3eea9c79aa5";
const VITALIK = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const live = { ...FIX.schedule, owner: VITALIK, latest: [{ seq: 4, result: { id: TESTED } }, ...FIX.schedule.latest] };
const frozen = { ...FIX.schedule, id: "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c", status: "exhausted", runs: { total: 10, remaining: 0 }, cadence: { cron: "0 10 * * 1", tz: "Asia/Seoul" },
  input: { objective: FIX.schedule.input.objective.replace("hidelist: calm notes", "hidelist: frozen list") }, lastRunAt: "2026-12-01T10:00:00.000Z" };
const low = { ...FIX.schedule, id: "7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4d", runs: { total: 30, remaining: 5 }, cadence: { every: "PT12H" },
  input: { objective: "hidelist: low on runs\npolicy.\n\nHide scams only." } };
const other = { id: "8f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4e", action: "job.open", status: "active", input: { objective: "weekly digest" } };
const ALL = [frozen, live, low, other];
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" };
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } : undefined;

/** @param {import("playwright").Page} page @param {{empty?: boolean, stallList?: boolean, stallDetail?: string}} o */
async function prepare(page, o = {}) {
  await page.route(/^https:\/\/api\.imd\.fun\/schedules/, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/schedules") return route.fulfill({ headers: cors, json: { count: 4, schedules: o.empty ? [other] : ALL } });
    if (o.stallDetail && u.pathname.endsWith(o.stallDetail)) return; // never answers
    const s = ALL.find((x) => x.id === u.pathname.split("/")[2]);
    return s ? route.fulfill({ headers: cors, json: s }) : route.fulfill({ status: 404, headers: cors, body: "" });
  });
  await page.route((url) => url.href.startsWith(RAW) && !url.href.includes(TESTED), (route) => {
    const [job, ...rest] = route.request().url().slice(RAW.length).split("/");
    const r = FIX.runs[job], path = rest.join("/");
    if (r && path === "_identitymd/manifest.json") return route.fulfill({ headers: cors, json: r.manifest });
    if (r && path === "files/artifacts/report.md") return route.fulfill({ headers: cors, body: r.report });
    return route.fulfill({ status: 404, headers: cors, body: "" });
  });
  if (o.stallList) await page.route(/lists\/example\.json$/, () => { /* never answers */ });
  if (RPC) await page.route(/^https:\/\/(ethereum-rpc\.publicnode\.com|eth\.drpc\.org)\/?$/, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: req.postData() || "" });
    return route.fulfill({ status: r.status, contentType: "application/json", headers: cors, body: await r.text() });
  });
  return page;
}

await mkdir(out, { recursive: true });
const server = await serve(new URL("../dist", import.meta.url).pathname);
const ALLOWED = ["127.0.0.1", "ethereum-rpc.publicnode.com", "eth.drpc.org", "api.imd.fun", "raw.githubusercontent.com"];
let failures = 0;
const expect = (/** @type {boolean} */ ok, /** @type {string} */ what) => { console.log(`${ok ? "pass" : "FAIL"}  ${what}`); if (!ok) failures++; };
const browser = await chromium.launch({ executablePath: opt("--executable") || undefined, proxy });

for (const width of [1280, 390, 320]) {
  const page = await prepare(await browser.newPage({ viewport: { width, height: width === 1280 ? 800 : 844 } }));
  /** @type {string[]} */ const errors = [];
  /** @type {string[]} */ const hosts = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => hosts.push(new URL(r.url()).hostname));
  await page.goto(server.url, { waitUntil: "load" });
  await page.locator("tr.list").first().waitFor({ timeout: 15000 });
  const rows = await page.locator("tr.list .name").allTextContents();
  expect(JSON.stringify(rows) === JSON.stringify(["calm notes", "low on runs", "frozen list"]), `${width}: only lists, running first: ${JSON.stringify(rows)}`);
  expect(await page.locator("tr.list").first().locator(".sub").first().textContent() === "hide threats, doxxing, scams, illegal content and spam. <img src=x onerror=alert(1)>", `${width}: policy line shown as text`);
  expect(await page.locator("img").count() === 0, `${width}: stranger text never becomes HTML`);
  expect((await page.locator("#list-6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c").textContent() || "").includes("no runs left · frozen"), `${width}: frozen row says so`);
  expect((await page.locator("#list-6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c").textContent() || "").includes("every Monday at 10:00 Asia/Seoul"), `${width}: weekly cadence said in full`);
  expect(await page.locator("#list-7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4d .sub").first().textContent() === "Hide scams only.", `${width}: a policy heading on its own line shows the next line`);
  expect(await page.locator("#list-7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4d .bar.low").count() === 1, `${width}: under a quarter of runs left draws the orange bar`);
  const first = page.locator(`#list-${FIX.schedule.id}`);
  expect((await first.textContent() || "").includes("27 of 30 runs left"), `${width}: runs left`);
  await page.waitForFunction((id) => !(document.querySelector(`#list-${id}`)?.textContent || "").includes("counting"), FIX.schedule.id, { timeout: 20000 });
  const hidesText = await first.locator("td").nth(4).textContent();
  expect(hidesText === "Hides: 3 notes" || hidesText === "3 notes", `${width}: hides count from the union of valid runs (live job 0acfbb02 hides 1, fixture runs 1-2 hide 2; run 3 fails sha-256): ${hidesText}`);
  await page.waitForFunction(() => /vitalik\.eth/.test(document.body.textContent || ""), null, { timeout: 15000 }).then(() => expect(true, `${width}: owner ENS name resolved`), () => expect(false, `${width}: owner ENS name resolved`));
  // use this list
  await first.getByRole("button", { name: "Use this list" }).click();
  const panel = page.locator(`#use-${FIX.schedule.id}`);
  expect(await panel.isVisible(), `${width}: use panel opens under its row`);
  const code = panel.locator("pre code");
  expect((await code.textContent() || "").includes(`data-lists="${FIX.schedule.id}"`), `${width}: line carries the heartbeat id`);
  await panel.getByLabel("Holders only").check();
  await panel.getByLabel("Hold notes and say so").check();
  const line = await code.textContent() || "";
  expect(line.includes('data-show="holders-only"') && line.includes('data-fallback="hold"'), `${width}: choices update the line`);
  expect(await panel.getByRole("link", { name: "Add runs ↗" }).getAttribute("href") === `https://explorer.imd.fun/heartbeats/${FIX.schedule.id}`, `${width}: add runs link`);
  await panel.getByRole("link", { name: "Newest report ↗" }).waitFor({ timeout: 15000 }).then(() => expect(true, `${width}: newest report link`), () => expect(false, `${width}: newest report link`));
  expect((await panel.locator("pre").nth(1).textContent() || "").startsWith("hidelist: calm notes"), `${width}: full brief as plain text`);
  // Close: accent text on the tint, measured with the pointer away from it
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400); // past the .15 s background transition
  const closeColors = await first.getByRole("button", { name: "Close" }).evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]);
  expect(JSON.stringify(closeColors) === JSON.stringify(["rgb(17, 92, 80)", "rgb(234, 241, 234)"]), `${width}: Close is accent #115c50 on tint #eaf1ea ${JSON.stringify(closeColors)}`);
  if (width === 1280) {
    // whole values on one line at table widths
    const lines = await page.evaluate(() => Array.from(document.querySelectorAll("thead th:not(:has(.sr)), tr.list td .mono, tr.list td.hides span")).map((e) => {
      const r = document.createRange(); r.selectNodeContents(e);
      return { text: e.textContent, n: new Set(Array.from(r.getClientRects()).map((x) => Math.round(x.top))).size };
    }));
    expect(lines.every((l) => l.n <= 1), `${width}: headers, owner addresses and counts on one line ${JSON.stringify(lines.filter((l) => l.n > 1))}`);
  }
  if (width !== 320) await page.screenshot({ path: join(out, `use-${width}.png`), fullPage: false, clip: undefined }).catch(() => {});
  // create form
  await page.locator("#copy-brief").click();
  expect((await page.locator("#list-name-err").textContent() || "").startsWith("Name the list first"), `${width}: copy without a name explains and focuses`);
  expect(await page.evaluate(() => document.activeElement?.id) === "list-name", `${width}: focus moves to the name`);
  await page.locator("#list-name").fill("my calm list");
  await page.locator("#list-policy").fill("hide scams only.");
  const brief = await page.locator("#list-brief").inputValue();
  expect(brief.startsWith("hidelist: my calm list\n") && brief.includes("\npolicy. hide scams only.\n") && brief.includes('"name":"my calm list"'), `${width}: brief fills in name and policy`);
  // the working example still reads the live thread through hidelists.js
  await page.waitForFunction(() => document.getElementById("counts")?.textContent !== "Reading notes…", null, { timeout: 30000 }).catch(() => {});
  const counts = await page.locator("#counts").textContent();
  expect(counts !== "Reading notes…", `${width}: example thread settled: "${counts}" / ${await page.locator("#notes p").count()} notes drawn`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow <= 0, `${width}: no horizontal scroll (${overflow}px)`);
  expect(errors.length === 0, `${width}: no console errors ${JSON.stringify(errors)}`);
  const strange = [...new Set(hosts)].filter((h) => !ALLOWED.includes(h));
  expect(strange.length === 0, `${width}: only allowed hosts ${JSON.stringify([...new Set(hosts)])}`);
  if (width !== 320) {
    await panel.getByRole("button").first().isVisible();
    await page.goto(server.url);
    await page.locator("tr.list").first().waitFor({ timeout: 15000 });
    await page.screenshot({ path: join(out, `first-${width}.png`) });
    await page.screenshot({ path: join(out, `full-${width}.png`), fullPage: true });
  }
  await page.close();
}

// No lists yet: the empty state and the example stay.
{
  const page = await prepare(await browser.newPage({ viewport: { width: 390, height: 844 } }), { empty: true });
  await page.goto(server.url);
  await page.waitForFunction(() => document.getElementById("lists-status")?.textContent === "No lists yet.", null, { timeout: 10000 }).catch(() => {});
  expect(await page.locator("#lists-status").textContent() === "No lists yet.", "empty: says no lists yet");
  expect(await page.locator("#lists-empty-next").isVisible() && await page.locator("#thread").count() === 1, "empty: create link and working example remain");
  await page.screenshot({ path: join(out, "empty-390.png") });
  await page.close();
}

// One heartbeat whose own record never answers: the table still draws from the collection at once,
// and only that row says its runs are unreadable after the 12 s deadline.
if (!args.includes("--skip-stall")) {
  const page = await prepare(await browser.newPage({ viewport: { width: 390, height: 844 } }), { stallDetail: low.id });
  await page.goto(server.url);
  const t0 = Date.now();
  await page.locator("tr.list").first().waitFor({ timeout: 5000 }).catch(() => {});
  expect(await page.locator("tr.list").count() === 3 && await page.getByRole("button", { name: "Use this list" }).count() === 3, `stalled heartbeat: 3 rows and 3 use buttons after ${Date.now() - t0} ms`);
  const lowRow = page.locator(`#list-${low.id}`);
  await page.waitForFunction((id) => /Runs unreadable/.test(document.querySelector(`#list-${id}`)?.textContent || ""), low.id, { timeout: 20000 }).catch(() => {});
  expect((await lowRow.locator("td.hides").textContent() || "").includes("Runs unreadable. Reload to try again."), `stalled heartbeat: its row says "Runs unreadable" after ${Math.round((Date.now() - t0) / 1000)} s`);
  expect(!/counting/.test(await page.locator(`#list-${FIX.schedule.id}`).textContent() || ""), "stalled heartbeat: other rows counted");
  await lowRow.getByRole("button", { name: "Use this list" }).click();
  expect((await page.locator(`#use-${low.id}`).textContent() || "").includes("Runs unreadable. Reload to try again."), "stalled heartbeat: its panel stays usable and says so");
  await page.close();
}

// A stalled list: data-fallback="show" (the page's default) draws the notes after 12 s with a skipped line.
if (!args.includes("--skip-stall")) {
  const page = await prepare(await browser.newPage({ viewport: { width: 390, height: 844 } }), { stallList: true });
  await page.goto(server.url);
  const t0 = Date.now();
  await page.waitForFunction(() => /list skipped/.test(document.getElementById("counts")?.textContent || ""), null, { timeout: 30000 }).catch(() => {});
  const c = await page.locator("#counts").textContent();
  expect(/list skipped/.test(c || ""), `stalled list: after ${Math.round((Date.now() - t0) / 1000)} s the line reads "${c}" and ${await page.locator("#notes p").count()} notes show`);
  await page.close();
}

await browser.close();
server.close();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
