// @ts-check
// Review round 5 checks, all calls answered locally, at 390 and 1280 px:
// 1. the "Started by" ENS lookup (td.by): a JSON-RPC refusal from MEV Blocker sends the call to Flashbots at
//    once, and its answer is drawn; an execution error (code 3, "execution reverted") from MEV Blocker does too.
// 2. a scheduled file list in the working example: its name is plain text, only the run count is a link.
// 3. Copy with the clipboard refused: the code block gets focus and exactly its text is selected.
// node tests/review.mjs [--executable chromium-path]
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";

const args = process.argv.slice(2);
const opt = (/** @type {string} */ k, d = "") => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const FIX = JSON.parse(await readFile(new URL("./fixtures/heartbeat.json", import.meta.url), "utf8"));
const EXAMPLE = JSON.parse(await readFile(new URL("../dist/lists/example.json", import.meta.url), "utf8"));
const VITALIK = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const SCHED = "5f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" };
const word = (/** @type {string} */ h) => h.padStart(64, "0");
const name = Buffer.from("vitalik.eth").toString("hex");
const ENS_RESULT = "0x" + word("60") + word(VITALIK.slice(2)) + word(VITALIK.slice(2)) + word((name.length / 2).toString(16)) + name.padEnd(64, "0");

let failures = 0;
const expect = (/** @type {boolean} */ ok, /** @type {string} */ what) => { console.log(`${ok ? "pass" : "FAIL"}  ${what}`); if (!ok) failures++; };
const server = await serve(new URL("../dist", import.meta.url).pathname);
const browser = await chromium.launch({ executablePath: opt("--executable") || undefined });

/**
 * @param {import("playwright").BrowserContext} ctx
 * @param {(host: string, body: any) => any} rpc answer for an RPC call: {status, json} or null to abort
 * @param {string[]} log
 */
async function routes(ctx, rpc, log) {
  const sched = { ...FIX.schedule, owner: VITALIK, latest: [] };
  await ctx.route(/^https:\/\/api\.imd\.fun\/schedules/, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/schedules") return route.fulfill({ headers: cors, json: { count: 1, schedules: [sched] } });
    if (u.pathname === "/schedules/" + SCHED) return route.fulfill({ headers: cors, json: { id: SCHED, runs: { total: 30, remaining: 27 } } });
    if (u.pathname === "/schedules/" + sched.id) return route.fulfill({ headers: cors, json: sched });
    return route.fulfill({ status: 404, headers: cors, body: "" });
  });
  await ctx.route(/^https:\/\/raw\.githubusercontent\.com\//, (route) => route.fulfill({ status: 404, headers: cors, body: "" }));
  await ctx.route(/\/lists\/example\.json$/, (route) => route.fulfill({ headers: cors, json: { ...EXAMPLE, name: "Quiet notes", schedule: SCHED } }));
  await ctx.route(/^https:\/\/(rpc\.mevblocker\.io|rpc\.flashbots\.net|ethereum-rpc\.publicnode\.com|eth\.drpc\.org)\/?$/, (route) => {
    const req = route.request(), host = new URL(req.url()).hostname;
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    let body = null;
    try { body = JSON.parse(req.postData() || "null"); } catch { /* not json */ }
    const ens = JSON.stringify(body || "").includes("0x5d78a217");
    if (ens) log.push(host);
    const a = ens ? rpc(host, body) : null;
    if (!a) return route.abort();
    return route.fulfill({ status: a.status || 200, headers: cors, contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: body && body.id, ...a.json }) });
  });
  await ctx.route(/^https:\/\/sidenotes\.imd\.site\//, (route) => route.abort());
}

for (const width of [390, 1280]) {
  // 1. ENS: JSON-RPC refusal at MEV Blocker, Flashbots answers
  {
    const ctx = await browser.newContext({ viewport: { width, height: 844 } });
    /** @type {string[]} */ const log = [];
    await routes(ctx, (host) => host === "rpc.mevblocker.io" ? { json: { error: { code: -32005, message: "rate limit" } } }
      : host === "rpc.flashbots.net" ? { json: { result: ENS_RESULT } } : null, log);
    const page = await ctx.newPage();
    await page.goto(server.url);
    const t0 = Date.now();
    const ok = await page.waitForFunction(() => /vitalik\.eth/.test(document.querySelector("tr.list td.by")?.textContent || ""), null, { timeout: 15000 }).then(() => true, () => false);
    expect(ok && log[0] === "rpc.mevblocker.io" && log[1] === "rpc.flashbots.net" && Date.now() - t0 < 5000,
      `${width}: ENS JSON-RPC refusal goes to the next node at once: started "${await page.locator("tr.list td.by").first().textContent()}", nodes ${JSON.stringify(log)}, ${Date.now() - t0} ms`);
    await ctx.close();
  }
  // 1b. ENS: an execution error (code 3) at MEV Blocker also goes to the next node, and Flashbots' name is drawn
  {
    const ctx = await browser.newContext({ viewport: { width, height: 844 } });
    /** @type {string[]} */ const log = [];
    await routes(ctx, (host) => host === "rpc.mevblocker.io" ? { json: { error: { code: 3, message: "execution reverted", data: "0x" } } }
      : host === "rpc.flashbots.net" ? { json: { result: ENS_RESULT } } : null, log);
    const page = await ctx.newPage();
    await page.goto(server.url);
    await page.locator("tr.list").first().waitFor({ timeout: 15000 });
    const ok = await page.waitForFunction(() => /vitalik\.eth/.test(document.querySelector("tr.list td.by")?.textContent || ""), null, { timeout: 5000 }).then(() => true, () => false);
    await page.waitForTimeout(1000);
    const started = await page.locator("tr.list td.by").first().textContent();
    expect(ok && JSON.stringify(log) === '["rpc.mevblocker.io","rpc.flashbots.net"]' && /vitalik\.eth/.test(started || ""), `${width}: ENS execution error goes to the next node: "${started}", nodes ${JSON.stringify(log)}`);
    await ctx.close();
  }
  // 2 + 3. working example runs line; copy with clipboard refused
  {
    const ctx = await browser.newContext({ viewport: { width, height: 844 } });
    await routes(ctx, () => null, []);
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")), readText: () => Promise.reject() } });
    });
    const page = await ctx.newPage();
    /** @type {string[]} */ const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(server.url);
    await page.waitForFunction(() => /27 runs left/.test(document.getElementById("runs")?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
    const runs = await page.evaluate(() => {
      const r = /** @type {HTMLElement} */ (document.getElementById("runs"));
      return { kids: Array.from(r.childNodes).map((n) => [n.nodeName, n.textContent]), links: Array.from(r.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")]) };
    });
    expect(JSON.stringify(runs.kids) === JSON.stringify([["#text", "Quiet notes: "], ["A", "27 runs left"]]) && runs.links[0][1] === "https://explorer.imd.fun/heartbeats/" + SCHED,
      `${width}: file list name is plain text, the link is the run count: ${JSON.stringify(runs)}`);

    await page.locator("tr.list").first().getByRole("button", { name: "Use this list" }).click();
    const panel = page.locator(`#use-${FIX.schedule.id}`);
    for (const [tab, label] of [["Building on IMD", "Copy the text for your brief"], ["Any other site", "Copy the three lines"]]) {
      await panel.getByRole("tab", { name: tab }).click();
      const btn = panel.locator("[role=tabpanel]:not([hidden])").getByRole("button", { name: label });
      await btn.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => {
        const pane = /** @type {HTMLElement} */ (document.querySelector(".use [role=tabpanel]:not([hidden])") || document.querySelector("[role=tabpanel]:not([hidden])"));
        const code = /** @type {HTMLElement} */ (pane.querySelector("pre code"));
        return { sel: String(getSelection()), text: code.textContent, focus: document.activeElement === code.parentElement,
          status: pane.querySelector(".ok")?.textContent, mine: pane.querySelectorAll(".mine").length };
      });
      expect(r.sel === r.text && r.focus && r.status === "Text selected. Copy it with your keyboard." && (tab === "Building on IMD" || r.mine === 1),
        `${width}: ${tab}: refused copy selects the code block for the keyboard (${JSON.stringify({ ...r, text: r.text?.slice(0, 40), sel: r.sel.slice(0, 40), same: r.sel === r.text })})`);
    }
    expect(errors.length === 0, `${width}: no page errors ${JSON.stringify(errors)}`);
    await ctx.close();
  }
}

await browser.close();
server.close();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
