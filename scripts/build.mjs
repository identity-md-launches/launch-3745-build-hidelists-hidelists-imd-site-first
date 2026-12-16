// @ts-check
// Static export: checks the pinned list files and the list format, checks every page asset is
// referenced relatively and the builder files are in shape, then copies site/ to dist/ unchanged and
// writes dist/hidelists.js.sha256: the hex sha-256 of the served hidelists.js, one line.
import { createHash } from "node:crypto";
import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { PINNED, listProblems } from "./pinned.mjs";

const root = new URL("..", import.meta.url).pathname;
const site = join(root, "site"), dist = join(root, "dist");
const sha = (/** @type {Buffer} */ b) => createHash("sha256").update(b).digest("hex");

let failed = false;
for (const [file, want] of Object.entries(PINNED)) {
  const got = sha(await readFile(join(site, file)));
  if (got !== want) { console.error(`site/${file}: sha256 ${got}, pinned ${want}`); failed = true; }
}
const problems = listProblems(JSON.parse(await readFile(join(site, "lists/example.json"), "utf8")));
for (const p of problems) { console.error(`site/lists/example.json: ${p}`); failed = true; }
const html = await readFile(join(site, "index.html"), "utf8");
for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  const u = m[1];
  if (/^https:\/\//.test(u)) continue;
  if (u.startsWith("/")) { console.error(`index.html: ${u} is root-relative; use a relative URL`); failed = true; continue; }
  try { await readFile(join(site, u.replace(/^\.\//, ""))); } catch { console.error(`index.html: ${u} is missing from site/`); failed = true; }
}
const integrate = await readFile(join(site, "integrate.txt"), "utf8");
if (integrate.length >= 4000) { console.error(`site/integrate.txt: ${integrate.length} characters, must be under 4,000`); failed = true; }
const llms = (await readFile(join(site, "llms.txt"), "utf8")).replace(/\n$/, "").split("\n");
if (llms.length !== 3 || !llms[2].includes("/integrate.txt")) { console.error("site/llms.txt: must be three lines, the last pointing at /integrate.txt"); failed = true; }
try { await readFile(join(site, "hidelists.js.sha256")); console.error("site/hidelists.js.sha256: written at build into dist/ only; remove it from site/"); failed = true; } catch { /* as it should be */ }
if (failed) process.exit(1);

await rm(dist, { recursive: true, force: true });
await cp(site, dist, { recursive: true });
await writeFile(join(dist, "hidelists.js.sha256"), sha(await readFile(join(dist, "hidelists.js"))) + "\n");

/** @param {string} dir @returns {Promise<string[]>} */
async function walk(dir) {
  const out = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    out.push(...(d.isDirectory() ? await walk(p) : [p]));
  }
  return out.sort();
}
let total = 0;
for (const f of await walk(dist)) {
  const b = await readFile(f);
  total += b.length;
  console.log(`${sha(b)}  ${relative(root, f)}  ${b.length}`);
}
console.log(`dist/: ${total} bytes`);
