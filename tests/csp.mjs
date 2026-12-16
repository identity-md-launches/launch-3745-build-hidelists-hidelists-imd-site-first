// @ts-check
// An imd-style page under a strict content-security-policy loads ./sidenotes.js and ./hidelists.js from
// its own files, and hides a listed note. The page is tests/fixtures/csp/index.html. Its copies are made as
// integrate.txt says: hidelists.js is dist/hidelists.js checked against dist/hidelists.js.sha256, and
// sidenotes.js is sidenotes.imd.site's 2.0 file, pinned below. The list is dist/lists/example.json, which
// hides one note of the Sidenotes contract's own thread as spam. The thread is read live from the public
// Ethereum nodes sidenotes.js names (connect-src https: allows them).
// A control page loads https://hidelists.imd.site/hidelists.js instead and must be refused by the policy.
// node tests/csp.mjs [--executable chromium-path] [--out dir]
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const opt = (/** @type {string} */ k, d = "") => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const out = opt("--out", "test/scratch/csp");
const CSP = "default-src 'self'; script-src 'self'; connect-src 'self' https:";
const SIDENOTES_SHA = "7c5d33d57495b1702c71001c89622c6bcaf7eeaac509c882f60b987dcebb2274"; // sidenotes.js 2.0, 16 dec
const root = new URL("..", import.meta.url).pathname;
const sha = (/** @type {Buffer} */ b) => createHash("sha256").update(b).digest("hex");

let failed = 0;
function expect(/** @type {boolean} */ ok, /** @type {string} */ what) {
  console.log((ok ? "pass " : "FAIL ") + what);
  if (!ok) failed++;
}

// The site's own files, made the way integrate.txt says.
const hl = await readFile(join(root, "dist/hidelists.js"));
const want = (await readFile(join(root, "dist/hidelists.js.sha256"), "utf8")).trim();
expect(sha(hl) === want, "the copy of hidelists.js matches /hidelists.js.sha256");
const sn = await readFile(join(root, "tests/fixtures/csp/sidenotes.js"));
expect(sha(sn) === SIDENOTES_SHA, "the copy of sidenotes.js matches its pinned sha-256");
/** @type {Record<string, [string, Buffer]>} */
const files = {
  "/": ["text/html; charset=utf-8", await readFile(join(root, "tests/fixtures/csp/index.html"))],
  "/remote.html": ["text/html; charset=utf-8", await readFile(join(root, "tests/fixtures/csp/remote.html"))],
  "/hidelists.js": ["text/javascript; charset=utf-8", hl],
  "/sidenotes.js": ["text/javascript; charset=utf-8", sn],
  "/list.json": ["application/json", await readFile(join(root, "dist/lists/example.json"))],
};
const server = createServer((req, res) => {
  const f = files[new URL(req.url || "/", "http://x").pathname];
  if (!f) { res.writeHead(404, { "content-security-policy": CSP }).end(); return; }
  res.writeHead(200, { "content-type": f[0], "content-security-policy": CSP }).end(f[1]);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(null)));
const addr = server.address();
const base = `http://localhost:${addr && typeof addr === "object" ? addr.port : 0}`; // localhost: a secure context

await mkdir(out, { recursive: true });
const exe = opt("--executable");
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  /** @type {string[]} */ const violations = [];
  /** @type {string[]} */ const errors = [];
  /** @type {string[]} */ const hosts = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => { const h = new URL(r.url()).host; if (!hosts.includes(h)) hosts.push(h); });
  await page.exposeFunction("__violation", (/** @type {string} */ v) => violations.push(v));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => /** @type {any} */ (window).__violation(e.violatedDirective + " " + e.blockedURI)));
  const resp = await page.goto(base + "/");
  expect((resp?.headers()["content-security-policy"] || "") === CSP, "the page is served with " + CSP);
  const loaded = await page.evaluate(() => ({ hidelists: typeof (/** @type {any} */ (window).hidelists?.check), sidenotes: typeof (/** @type {any} */ (window).Sidenotes) }));
  expect(loaded.hidelists === "function", "./hidelists.js ran (window.hidelists.check)");
  expect(loaded.sidenotes === "object", "./sidenotes.js ran (window.Sidenotes)");
  const line = page.locator("#thread .hl-line p").first();
  let text = "";
  try {
    await page.waitForFunction(() => /note hidden|notes hidden/.test(document.querySelector("#thread .hl-line p")?.textContent || ""), null, { timeout: 60000 });
    text = (await line.textContent()) || "";
  } catch { text = (await line.textContent().catch(() => "")) || ""; }
  expect(text.includes("1 note hidden: spam"), `the thread says "1 note hidden: spam" (it says "${text}")`);
  const hidden = JSON.parse(String(files["/list.json"][1])).entries[0].ref.split("/")[1];
  /** @type {{id: string, text: string}[]} */
  const read = await page.evaluate(() => {
    const t = /** @type {any} */ (document.getElementById("thread")).__sidenotes;
    return t && Array.isArray(t.notes) ? t.notes.filter((/** @type {any} */ n) => n.kind === 0).map((/** @type {any} */ n) => ({ id: String(n.id).toLowerCase(), text: String(n.text || "") })) : [];
  });
  const listed = read.find((n) => n.id === hidden);
  const shown = read.filter((n) => n.id !== hidden);
  const body = await page.locator("#thread").innerText();
  expect(!!listed, `the listed note ${hidden.slice(0, 10)}… is in the thread sidenotes.js read (${read.length} notes)`);
  // sidenotes.js 2.0 draws the newest few and a "more" button, so not every other note is drawn at once.
  const drawnOthers = shown.filter((n) => n.text.trim() && body.includes(n.text.trim().slice(0, 40)));
  expect(drawnOthers.length > 0, `other notes are drawn (${drawnOthers.length} of ${shown.length} on the first screen of the thread)`);
  expect(!!listed && listed.text.trim() !== "" && !body.includes(listed.text.trim()), "the listed note's text is nowhere on the page");
  expect(violations.length === 0, "no content-security-policy violations" + (violations.length ? ": " + violations.join("; ") : ""));
  expect(errors.length === 0, "no console errors" + (errors.length ? ": " + errors.join("; ") : ""));
  expect(hosts.every((h) => h.startsWith("localhost") || /^(rpc\.mevblocker\.io|rpc\.flashbots\.net|ethereum-rpc\.publicnode\.com|eth\.drpc\.org)$/.test(h)),
    "requests only to its own files and public Ethereum nodes: " + hosts.join(", "));
  await page.screenshot({ path: join(out, "csp-390.png"), fullPage: true });

  // control: the script from another site never runs under this policy
  const ctl = await browser.newPage();
  /** @type {string[]} */ const blocked = [];
  await ctl.exposeFunction("__violation", (/** @type {string} */ v) => blocked.push(v));
  await ctl.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => /** @type {any} */ (window).__violation(e.violatedDirective + " " + e.blockedURI)));
  await ctl.goto(base + "/remote.html");
  await ctl.waitForTimeout(500);
  const ran = await ctl.evaluate(() => typeof (/** @type {any} */ (window).hidelists));
  expect(ran === "undefined" && blocked.some((b) => b.includes("hidelists.imd.site")), "control: <script src=\"https://hidelists.imd.site/hidelists.js\"> is refused (" + blocked.join("; ") + ")");
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
