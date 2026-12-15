// @ts-check
// Rechecks lists/example.json against Ethereum: reads the Sidenotes contract's own thread and finds
// the newest kind 0 note starting "test note for hidelists" at or before the list's checked block.
// node scripts/verify-list.mjs [--rpc https://ethereum-rpc.publicnode.com]
import { readFile } from "node:fs/promises";
import { CONTRACT, listProblems } from "./pinned.mjs";

const args = process.argv.slice(2);
const RPC = args.includes("--rpc") ? args[args.indexOf("--rpc") + 1] : "https://ethereum-rpc.publicnode.com";
// keccak256("eip155:1:" + contract) and the Note event topic, as in site/index.html.
const HASH = "0x1f8585e42b6b597b0c8ebe77dd71e5418e69d35d16656f7983947ff241a84001";
const TOPIC = "0x94d608d7839641065dab138f6f1de153b120f8e2ab086f1b58f7a91c50e0197c";
const PREFIX = "test note for hidelists";

/** @param {string} method @param {unknown[]} params @returns {Promise<any>} */
async function rpc(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
  return j.result;
}
/** @param {any} log */
function decode(log) {
  const data = log.data.slice(2);
  const n = (/** @type {number} */ o) => parseInt(data.slice(o, o + 64), 16);
  const off = n(7 * 64) * 2;
  const hex = data.slice(off + 64, off + 64 + n(off) * 2);
  const bytes = Uint8Array.from(hex.match(/../g) || [], (/** @type {string} */ p) => parseInt(p, 16));
  return { id: log.topics[1], author: "0x" + log.topics[2].slice(-40), parent: "0x" + data.slice(0, 64), kind: n(64), previous: n(128), block: Number(log.blockNumber), logIndex: Number(log.logIndex), text: new TextDecoder().decode(bytes) };
}

const list = JSON.parse(await readFile(new URL("../site/lists/example.json", import.meta.url), "utf8"));
const problems = listProblems(list);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
const checked = list.sources[0].checked;
const head = parseInt(await rpc("eth_blockNumber", []), 16);
if (head < checked) { console.error(`RPC head ${head} is behind checked ${checked}`); process.exit(1); }
const res = await rpc("eth_call", [{ to: CONTRACT, data: "0x90c9d877" + HASH.slice(2) }, "latest"]);
let block = Number("0x" + res.slice(66, 130));
/** @type {ReturnType<typeof decode>[]} */
const events = [];
while (block) {
  const h = "0x" + block.toString(16);
  const logs = await rpc("eth_getLogs", [{ address: CONTRACT, fromBlock: h, toBlock: h, topics: [TOPIC, null, null, HASH] }]);
  logs.sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.logIndex) - Number(a.logIndex));
  events.push(...logs.map(decode));
  const prev = events.at(-1)?.previous;
  if (!logs.length || prev === undefined || !(prev < block)) throw new Error("incomplete thread");
  block = prev;
}
const matches = events.filter((e) => e.kind === 0 && e.block <= checked && e.text.startsWith(PREFIX))
  .sort((a, b) => b.block - a.block || b.logIndex - a.logIndex);
const want = matches[0] ? `eip155:1:${CONTRACT}/${matches[0].id}` : null;
const have = list.entries.map((/** @type {any} */ e) => e.ref);
console.log(`head ${head}, checked ${checked}, thread events ${events.length}, kind 0 notes ${events.filter((e) => e.kind === 0).length}`);
console.log(`newest matching note: ${want ? `${matches[0].id} (block ${matches[0].block})` : "none"}`);
const ok = want ? have.length === 1 && have[0] === want && list.entries[0].reason === "spam" : have.length === 0;
console.log(ok ? "list matches the chain" : `list does not match: has ${JSON.stringify(have)}`);
process.exit(ok ? 0 : 1);
