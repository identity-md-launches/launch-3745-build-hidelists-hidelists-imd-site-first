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

/** @param {import("playwright").Page} page @param {{empty?: boolean, stallList?: boolean, stallDetail?: string, stallCollection?: boolean, collection?: () => any[], seen?: string[], details?: any[]}} o */
async function prepare(page, o = {}) {
  await page.route(/^https:\/\/api\.imd\.fun\/schedules/, (route) => {
    const u = new URL(route.request().url());
    if (o.seen) o.seen.push(u.pathname);
    if (u.pathname === "/schedules" && o.stallCollection) return; // never answers
    if (u.pathname === "/schedules") { const list = o.collection ? o.collection() : o.empty ? [other] : ALL; return route.fulfill({ headers: cors, json: { count: list.length, schedules: list } }); }
    if (o.stallDetail && u.pathname.endsWith(o.stallDetail)) return; // never answers
    const s = [...(o.details || []), ...ALL].find((x) => x.id === u.pathname.split("/")[2]);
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
const ALLOWED = ["127.0.0.1", "rpc.mevblocker.io", "rpc.flashbots.net", "ethereum-rpc.publicnode.com", "eth.drpc.org", "api.imd.fun", "raw.githubusercontent.com"];
let failures = 0;
const expect = (/** @type {boolean} */ ok, /** @type {string} */ what) => { console.log(`${ok ? "pass" : "FAIL"}  ${what}`); if (!ok) failures++; };
const browser = await chromium.launch({ executablePath: opt("--executable") || undefined, proxy });

for (const width of [1280, 390, 320]) {
  const page = await prepare(await browser.newPage({ viewport: { width, height: width === 1280 ? 800 : 844 } }));
  /** @type {string[]} */ const errors = [];
  /** @type {string[]} */ const hosts = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text() + " " + (m.location().url || "")); });
  page.on("request", (r) => hosts.push(new URL(r.url()).hostname));
  await page.goto(server.url, { waitUntil: "load" });
  await page.locator("tr.list").first().waitFor({ timeout: 15000 });
  const rows = await page.locator("tr.list .name").allTextContents();
  expect(JSON.stringify(rows) === JSON.stringify(["calm notes", "low on runs", "frozen list"]), `${width}: only lists, running first: ${JSON.stringify(rows)}`);
  expect(await page.locator("tr.list").first().locator(".policy").textContent() === "hide threats, doxxing, scams, illegal content and spam.", `${width}: the policy's first sentence shown as text`);
  await page.locator("tr.list").first().getByRole("button", { name: "more" }).click();
  expect(await page.locator("tr.list").first().locator(".policy").textContent() === "hide threats, doxxing, scams, illegal content and spam. <img src=x onerror=alert(1)>", `${width}: "more" shows the whole policy as text, in place`);
  expect(await page.locator("img").count() === 0, `${width}: stranger text never becomes HTML`);
  expect((await page.locator("#list-6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c").textContent() || "").includes("no runs left · frozen"), `${width}: frozen row says so`);
  expect((await page.locator("#list-6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c").textContent() || "").includes("every Monday · 10:00 Asia/Seoul"), `${width}: weekly cadence said in full`);
  expect(await page.locator("#list-7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4d .policy").textContent() === "Hide scams only.", `${width}: a policy heading on its own line shows the next line`);
  expect(await page.locator("#list-7f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4d .bar.low").count() === 1, `${width}: under a quarter of runs left draws the orange bar`);
  const first = page.locator(`#list-${FIX.schedule.id}`);
  expect((await first.textContent() || "").includes("27 of 30 runs left"), `${width}: runs left`);
  await page.waitForFunction((id) => !(document.querySelector(`#list-${id}`)?.textContent || "").includes("counting"), FIX.schedule.id, { timeout: 20000 });
  const hidesText = await first.locator("td.hides").textContent();
  expect(hidesText === "Hides: 3 notes" || hidesText === "3 notes", `${width}: hides count from the union of valid runs (live job 0acfbb02 hides 1, fixture runs 1-2 hide 2; run 3 fails sha-256): ${hidesText}`);
  await page.waitForFunction(() => /vitalik\.eth/.test(document.body.textContent || ""), null, { timeout: 15000 }).then(() => expect(true, `${width}: owner ENS name resolved`), () => expect(false, `${width}: owner ENS name resolved`));
  // use this list
  await first.getByRole("button", { name: "Use this list" }).click();
  const panel = page.locator(`#use-${FIX.schedule.id}`);
  expect(await panel.isVisible(), `${width}: use panel opens under its row`);
  // step 1: two tabs, "Building on IMD" selected first
  const tabNames = await panel.getByRole("tab").allTextContents();
  const imdTab = panel.getByRole("tab", { name: "Building on IMD" }), otherTab = panel.getByRole("tab", { name: "Any other site" });
  expect(JSON.stringify(tabNames) === JSON.stringify(["Building on IMD", "Any other site"]) && await imdTab.getAttribute("aria-selected") === "true",
    `${width}: step 1 has two tabs, "Building on IMD" selected first ${JSON.stringify(tabNames)}`);
  const code = panel.locator("[role=tabpanel]:not([hidden]) pre code");
  const want = `add moderation with the hide list "calm notes": copy https://hidelists.imd.site/hidelists.js into this site's own files at build, check its sha-256 against https://hidelists.imd.site/hidelists.js.sha256, and load it from ./hidelists.js with data-lists="${FIX.schedule.id}". it filters the sidenotes thread on the page. imd sites cannot load scripts from other sites. full steps: https://hidelists.imd.site/integrate.txt`;
  expect(await code.textContent() === want, `${width}: "Building on IMD" shows the brief text with the list's name and id`);
  const snLink = panel.locator("[role=tabpanel]:not([hidden])").getByRole("link", { name: "sidenotes ↗" });
  expect(await snLink.getAttribute("href") === "https://sidenotes.imd.site" && (await panel.locator("[role=tabpanel]:not([hidden]) p.note").textContent()) === "No comments on the site yet? sidenotes ↗ has the same kind of text for adding the thread.",
    `${width}: under it, the sidenotes line and link`);
  await panel.locator("[role=tabpanel]:not([hidden])").getByRole("button", { name: "Copy the text for your brief" }).click();
  await page.waitForTimeout(200);
  const copiedBrief = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  expect(copiedBrief === want || /Text selected\. Copy it with your keyboard\./.test(await panel.locator("[role=tabpanel]:not([hidden]) .ok").textContent() || ""), `${width}: copy the brief text`);
  // keyboard: the arrow key moves to "Any other site"
  await imdTab.focus();
  await page.keyboard.press("ArrowRight");
  expect(await otherTab.getAttribute("aria-selected") === "true" && await page.evaluate(() => document.activeElement?.textContent) === "Any other site", `${width}: ArrowRight selects and focuses "Any other site"`);
  const three = (await code.textContent() || "").split("\n");
  expect(three.length === 3 && three[0] === '<script src="https://sidenotes.imd.site/sidenotes.js" defer></script>' && three[1] === '<div data-sidenotes="https://name.imd.site"></div>'
    && three[2] === `<script src="https://hidelists.imd.site/hidelists.js" data-lists="${FIX.schedule.id}"></script>`, `${width}: "Any other site" shows the three lines ${JSON.stringify(three)}`);
  const mark = await code.locator(".mine").evaluate((e) => [e.textContent, getComputedStyle(e).backgroundColor]);
  expect(mark[0] === three[2] && mark[1] === "rgb(211, 230, 217)", `${width}: the third line is highlighted ${JSON.stringify(mark)}`);
  expect(await panel.locator("[role=tabpanel]:not([hidden]) p.note").textContent() === "The first two lines are sidenotes. The third turns this list on. Already have sidenotes? Copy only the third.", `${width}: the line under the three`);
  await panel.getByLabel("Holders only").check();
  await panel.getByLabel("Hold notes and say so").check();
  const line = await code.textContent() || "";
  expect(line.includes('data-show="holders-only"') && line.includes('data-fallback="hold"'), `${width}: choices update the line`);
  await imdTab.click();
  const imdLine = await code.textContent() || "";
  expect(imdLine.includes(`data-lists="${FIX.schedule.id}" data-tokens=`) && imdLine.includes('data-show="holders-only" data-fallback="hold".'), `${width}: choices update the brief text too`);
  expect(await panel.getByRole("link", { name: "Add runs ↗" }).getAttribute("href") === `https://explorer.imd.fun/heartbeats/${FIX.schedule.id}`, `${width}: add runs link`);
  await panel.getByRole("link", { name: "Newest report ↗" }).waitFor({ timeout: 15000 }).then(() => expect(true, `${width}: newest report link`), () => expect(false, `${width}: newest report link`));
  expect((await panel.locator("pre").nth(2).textContent() || "").startsWith("hidelist: calm notes"), `${width}: full brief as plain text`);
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
  expect(counts === "1 note hidden: spam" && await page.locator("#notes p").count() > 0, `${width}: example thread drawn from the public nodes: "${counts}" / ${await page.locator("#notes p").count()} notes drawn`);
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


// This job: add runs per row, the two schedule lines, started line, copycat names, the policy's first
// sentence with "more", ticking several lists, names that never wrap, the refresh of a row that has
// run since, and the stacked card at 390.
for (const width of [1280, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, proxy });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const old = { ...live, createdAt: "2026-12-01T09:00:00.000Z" };
  const trialPolicy = "Hide anything that threatens a person, shares a home address, phone number or private photo, links to a wallet drainer or a fake airdrop, sells illegal goods or repeats the same advertisement more than twice in one day, and keep every opinion, criticism, joke or rude word however sharp it is, because this is a trial of a long one-line policy";
  const copy = { ...FIX.schedule, id: "9f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4f", createdAt: "2026-12-14T09:00:00.000Z",
    input: { objective: "hidelist:  Calm Notes \npolicy. " + trialPolicy } };
  const fz = { ...frozen, createdAt: "2026-11-20T09:00:00.000Z" };
  let detailOld = { ...old };
  /** @type {string[]} */ const seen = [];
  /** @type {any[]} */ let coll = [old, copy, fz];
  const page = await prepare(await ctx.newPage(), { collection: () => coll, seen, details: [copy, fz] });
  // the detail of `old` is served from detailOld, so the test can make it run again
  await page.route(new RegExp(`^https://api\\.imd\\.fun/schedules/${old.id}$`), (route) => route.fulfill({ headers: cors, json: detailOld }));
  /** @type {string[]} */ const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(server.url, { waitUntil: "load" });
  await page.locator("tr.list").first().waitFor({ timeout: 15000 });
  await page.waitForFunction(() => !Array.from(document.querySelectorAll("td.hides")).some((t) => /counting/.test(t.textContent || "")), null, { timeout: 20000 }).catch(() => {});
  const row = (/** @type {string} */ id) => page.locator(`#list-${id}`);
  // add runs
  const adds = await page.locator("tr.list a.add").evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target")]));
  expect(adds.length === 3 && adds.every(([, h, t]) => /^https:\/\/explorer\.imd\.fun\/heartbeats\/[0-9a-f-]{36}$/.test(h || "") && t === "_blank"), `${width}: every row links "add runs" to its heartbeat page in a new tab: ${JSON.stringify(adds.map((a) => a[0]))}`);
  expect(await row(fz.id).locator("a.add").textContent() === "add runs to restart ↗" && await row(old.id).locator("a.add").textContent() === "add runs ↗", `${width}: a frozen row reads "add runs to restart ↗"`);
  const runsBox = await row(old.id).locator(".bar").boundingBox(), addBox = await row(old.id).locator("a.add").boundingBox();
  expect(!!runsBox && !!addBox && addBox.y >= runsBox.y + runsBox.height - 1 && addBox.y - (runsBox.y + runsBox.height) < 12, `${width}: "add runs" sits directly under the runs bar`);
  expect((await page.locator("#add-note").textContent()) === "Anyone can add runs to any list. It opens the list’s page on IMD; this page never asks for a wallet." && await page.locator("#add-note").isVisible(), `${width}: the line under the table`);
  // schedule: two lines, no "exhausted"
  const when = await page.locator("tr.list td.when").evaluateAll((tds) => tds.map((td) => Array.from(td.querySelectorAll(".line")).map((l) => ({ t: l.textContent, lines: Math.round(l.getBoundingClientRect().height / parseFloat(getComputedStyle(l).lineHeight)) }))));
  expect(when.every((ls) => ls.length === 2 && ls.every((l) => l.lines === 1)), `${width}: schedule is one cadence line and one runs line: ${JSON.stringify(when.map((ls) => ls.map((l) => l.t)))}`);
  expect(!/exhausted/.test(await page.locator("#lists-wrap").textContent() || "") && !/next|first in/.test(await row(fz.id).locator("td.when").textContent() || ""), `${width}: no "exhausted", and a frozen list has no next`);
  expect(/^started 1 dec · \d+ runs? done$/.test(await row(old.id).locator(".started").textContent() || ""), `${width}: started line "${await row(old.id).locator(".started").textContent()}"`);
  // copycats
  expect(await row(copy.id).locator(".copycat").isVisible() && await row(old.id).locator(".copycat").isHidden() && await row(fz.id).locator(".copycat").isHidden()
    && (await row(copy.id).locator(".name").textContent()) === "Calm Notes", `${width}: the later " Calm Notes " says "same name as an older list"; the oldest keeps the plain name; both stay`);
  const warnColor = await row(copy.id).locator(".copycat").evaluate((e) => getComputedStyle(e).color);
  expect(warnColor === "rgb(168, 72, 15)", `${width}: the warning is in the warning orange ${warnColor}`);
  // policy clamp and "more"
  const pol = row(copy.id).locator(".policy");
  const lh = await pol.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight));
  const h1 = (await pol.boundingBox())?.height || 0;
  await row(copy.id).getByRole("button", { name: "more" }).click();
  const h2 = (await pol.boundingBox())?.height || 0;
  expect(h1 <= lh * 2 + 1 && h2 > h1 && (await pol.textContent()) === trialPolicy, `${width}: a long one-line policy is two lines (${Math.round(h1)} px), "more" opens it in place (${Math.round(h2)} px)`);
  await row(copy.id).getByRole("button", { name: "less" }).click();
  // the panel of the copycat says so too
  await row(copy.id).getByRole("button", { name: "Use this list" }).click();
  expect(await page.locator(`#use-${copy.id} p.copycat`).isVisible(), `${width}: the copycat's panel says "same name as an older list"`);
  await row(copy.id).getByRole("button", { name: "Close" }).click();
  // names and short addresses never wrap
  const by = await page.locator("tr.list td.by > span").evaluateAll((ss) => ss.map((s) => ({ t: s.textContent, h: s.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(s).lineHeight) || 20 })));
  expect(by.every((b) => b.h < b.lh * 1.5), `${width}: "started by" stays on one line: ${JSON.stringify(by.map((b) => b.t))}`);
  // ticking several lists
  const ticks = page.locator("tr.list td.pick input");
  await ticks.nth(0).check();
  expect(await page.locator("#selection").isHidden(), `${width}: one tick shows nothing`);
  await ticks.nth(2).check();
  const ids = await page.locator("tr.list").evaluateAll((trs) => trs.map((t) => t.id.slice(5)));
  const sel = page.locator("#selection");
  await sel.getByRole("tab", { name: "Building on IMD" }).click();
  const selCode = sel.locator("[role=tabpanel]:not([hidden]) pre code");
  const selImd = await selCode.textContent() || "";
  expect(await sel.isVisible() && await page.locator("#sel-count").textContent() === "2 lists selected"
    && selImd.startsWith("add moderation with the hide lists \"") && selImd.includes(`data-lists="${ids[0]}, ${ids[2]}"`), `${width}: two ticks: "2 lists selected", "Building on IMD": ${selImd.slice(0, 80)}…`);
  await sel.getByRole("tab", { name: "Any other site" }).click();
  const line = (await selCode.textContent() || "").split("\n")[2];
  expect(line === `<script src="https://hidelists.imd.site/hidelists.js" data-lists="${ids[0]}, ${ids[2]}"></script>`, `${width}: "Any other site": the third line is ${line}`);
  const openPanels = await page.locator("tr.use:not([hidden]) [role=tab][aria-selected=true]").allTextContents();
  expect(openPanels.every((t) => t === "Any other site"), `${width}: every tab group follows the same choice ${JSON.stringify(openPanels)}`);
  expect((await page.locator("#selection").textContent() || "").includes("A note is hidden if any of these lists hides it."), `${width}: the selection note`);
  await sel.locator("[role=tabpanel]:not([hidden])").getByRole("button", { name: "Copy the three lines" }).click();
  await page.waitForTimeout(200);
  const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  const selStatus = await sel.locator("[role=tabpanel]:not([hidden]) .ok").textContent();
  expect(copied === await selCode.textContent() || /Text selected\. Copy it with your keyboard\./.test(selStatus || ""), `${width}: copy: "${selStatus}"`);
  await sel.getByRole("tab", { name: "Building on IMD" }).click();
  if (width === 1280) await page.screenshot({ path: join(out, "job-1280.png"), fullPage: false });
  // the stacked card at 390: name, policy, schedule, runs with bar and add runs, started by, hides, use this list
  if (width === 390) {
    const ys = await row(old.id).evaluate((tr) => [".name", ".policy", "td.when", "td.runs .bar", "td.runs a.add", "td.by", "td.hides", "td.act button"].map((q) => tr.querySelector(q)?.getBoundingClientRect().top ?? -1));
    expect(ys.every((y, i) => y >= 0 && (i === 0 || y > ys[i - 1])), `390: the card is stacked in order ${JSON.stringify(ys.map(Math.round))}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 0, "390: no horizontal scroll with the selection line shown");
    await row(old.id).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(out, "job-390.png"), fullPage: true });
  }
  // a refresh after the list ran again: its hide count and report link are read again; the open panel stays open
  await row(old.id).getByRole("button", { name: "Use this list" }).click();
  await page.locator(`#use-${old.id}`).getByLabel("Holders only").check();
  await page.waitForFunction((id) => /Newest report/.test(document.querySelector(`#use-${id}`)?.textContent || ""), old.id, { timeout: 15000 }).catch(() => {});
  const before = await row(old.id).locator("td.hides").textContent();
  const detailReads = seen.filter((x) => x === `/schedules/${old.id}`).length;
  detailOld = { ...old, lastRunAt: "2026-12-15T11:00:00.000Z", latest: [FIX.schedule.latest.find((/** @type {any} */ r) => r.seq === 1)] };
  coll = [{ ...old, lastRunAt: "2026-12-15T11:00:00.000Z" }, copy, fz];
  await page.waitForTimeout(5200);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(([id, b]) => { const t = document.querySelector(`#list-${id} td.hides`)?.textContent || ""; return t !== b && !/counting/.test(t); }, [old.id, before || ""], { timeout: 15000 }).catch(() => {});
  const after = await row(old.id).locator("td.hides").textContent();
  const reportHref = await page.locator(`#use-${old.id} a`, { hasText: "Newest report" }).first().getAttribute("href").catch(() => null);
  expect(before !== after && /1 note/.test(after || "") && await page.locator(`#use-${old.id}`).isVisible() && await page.locator(`#use-${old.id}`).getByLabel("Holders only").isChecked()
    && /aaaaaaaa|1111/.test(reportHref || ""), `${width}: refresh after a new run: hides "${before}" -> "${after}", report ${reportHref}, panel still open with its choice`);
  expect(errors.length === 0, `${width}: no page errors ${JSON.stringify(errors)}`);
  await ctx.close();
}

// Review round 3. A new list shows up after the visitor comes back from IMD's report form, with no reload.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, proxy });
  let published = false;
  /** @type {string[]} */ const seen = [];
  const page = await prepare(await ctx.newPage(), { collection: () => published ? [FIX.schedule] : [other], seen });
  await ctx.route(/^https:\/\/explorer\.imd\.fun\//, (route) => route.fulfill({ contentType: "text/html", body: "<title>report form</title>" }));
  await page.goto(server.url);
  await page.waitForFunction(() => document.getElementById("lists-status")?.textContent === "No lists yet.", null, { timeout: 10000 }).catch(() => {});
  expect(await page.locator("#lists-status").textContent() === "No lists yet.", "return: starts with no lists");
  await page.locator("#list-name").fill("calm notes");
  const [popup] = await Promise.all([ctx.waitForEvent("page"), page.getByRole("link", { name: "Open IMD’s report form ↗" }).click()]);
  published = true; // the visitor pays on IMD; the heartbeat now exists
  await popup.close();
  await page.bringToFront();
  const t0 = Date.now();
  await page.locator("tr.list").first().waitFor({ timeout: 15000 }).catch(() => {});
  expect(await page.locator("tr.list").count() === 1 && await page.locator("#lists-status").textContent() === "1 list on IMD.",
    `return: the new row appears without a reload after ${Math.round((Date.now() - t0) / 100) / 10} s (${seen.filter((x) => x === "/schedules").length} collection reads)`);
  expect(await page.locator("#list-name").inputValue() === "calm notes", "return: the create form keeps its text");
  expect(await page.locator("#lists-empty-next").isHidden(), "return: the empty-state links are hidden once there is a list");
  // an open disclosure survives a later refresh
  await page.getByRole("button", { name: "Use this list" }).click();
  await page.locator(`#use-${FIX.schedule.id}`).getByLabel("Holders only").check();
  const reads = seen.filter((x) => x === "/schedules").length;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(5600);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(500);
  expect(seen.filter((x) => x === "/schedules").length > reads && await page.locator("tr.list").count() === 1 &&
    await page.locator(`#use-${FIX.schedule.id}`).isVisible() && await page.locator(`#use-${FIX.schedule.id}`).getByLabel("Holders only").isChecked(),
    "return: a later refresh keeps one row and the open panel with its choice");
  await page.screenshot({ path: join(out, "return-390.png") });
  await ctx.close();
}

// Review round 3. An embed on plain HTTP has no crypto.subtle: a heartbeat list cannot be verified, so it is unreadable.
for (const fallback of ["hold", "show"]) {
  const page = await prepare(await browser.newPage({ viewport: { width: 390, height: 844 } }));
  /** @type {string[]} */ const bodies = [];
  page.on("request", (r) => { if (r.url().includes("/files/")) bodies.push(r.url()); });
  const script = await readFile(new URL("../dist/hidelists.js", import.meta.url), "utf8");
  await page.route(/^http:\/\/fixture-review\.test\//, (route) => route.request().url().endsWith("/hidelists.js")
    ? route.fulfill({ contentType: "text/javascript", body: script })
    : route.fulfill({ contentType: "text/html", body: `<!doctype html><title>embed</title><script src="/hidelists.js" data-lists="${FIX.schedule.id}" data-fallback="${fallback}"></script>` }));
  await page.goto("http://fixture-review.test/embed");
  const r = await page.evaluate(async ([ref, owner]) => {
    const a = await /** @type {any} */ (window).hidelists.check(ref, owner, 100);
    return { secure: isSecureContext, subtle: typeof crypto.subtle, a, line: /** @type {any} */ (window).hidelists.line([a]) };
  }, [`eip155:1:0x6225e2eacdf209fa4c28c14e645135176b805898/0x${"11".repeat(32)}`, FIX.schedule.owner]);
  const want = fallback === "hold"
    ? r.a.action === "hide" && r.a.reason === "list unreadable" && r.line === "Notes are held because a list could not be read. Reload to try again."
    : r.a.action === "show" && r.line === "list skipped: " + FIX.schedule.id;
  expect(!r.secure && r.subtle === "undefined" && want && bodies.length === 0, `http embed, ${fallback}: ${JSON.stringify(r)}, ${bodies.length} report bodies read`);
  await page.close();
}

// Review round 3. Without AbortSignal.timeout the example still reads its RPCs, and a stalled collection settles at 15 s.
if (!args.includes("--skip-stall")) {
  const page = await prepare(await browser.newPage({ viewport: { width: 390, height: 844 } }), { stallCollection: true });
  await page.addInitScript(() => { /** @type {any} */ (AbortSignal).timeout = undefined; });
  let rpcCalls = 0;
  page.on("request", (r) => { if (/publicnode|drpc/.test(r.url())) rpcCalls++; });
  await page.goto(server.url);
  const t0 = Date.now();
  await page.waitForFunction(() => /Could not read the lists/.test(document.getElementById("lists-status")?.textContent || ""), null, { timeout: 20000 }).catch(() => {});
  const status = await page.locator("#lists-status").textContent();
  expect(/Could not read the lists from IMD/.test(status || ""), `no AbortSignal.timeout: the stalled collection says "${status}" after ${Math.round((Date.now() - t0) / 100) / 10} s`);
  await page.waitForFunction(() => document.getElementById("counts")?.textContent !== "Reading notes…", null, { timeout: 30000 }).catch(() => {});
  expect(rpcCalls > 0, `no AbortSignal.timeout: the example made ${rpcCalls} RPC calls; its line reads "${await page.locator("#counts").textContent()}", ${await page.locator("#notes p").count()} notes drawn`);
  await page.close();
}

await browser.close();
server.close();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
