// @ts-check
// The goal's final report fixes these four files byte for byte, with the sha-256 written beside each.
// site/ holds them unchanged and the build refuses any other bytes. A republished list needs its pin updated.
export const PIN_SOURCE = "https://raw.githubusercontent.com/Identity-md/research/main/jobs/0028e655-59ba-4a4a-a3e8-84d6bbc94ee5/files/artifacts/goal/writeup/report.md";

/** @type {Record<string, string>} */
export const PINNED = {
  "index.html": "5b901a14451e99132fc3b6747d52892fd0284a86891680a11f5ce26a9b120c18",
  "hidelists.js": "e1f163c126267dd255ce6559cd978ecbf47d4f361866228952df0aa92808e310",
  "lists/example.json": "67d6a61a2b1d24125e6c9d07f1a921da911d439b59fe2e459ed9c4ad84032d76",
  "policy/general.txt": "58ebab2ed60d56ce2a4a81904562c38ec7d126e4a8c299fb74039a217b3fa4f3",
};

export const CONTRACT = "0x6225e2eacdf209fa4c28c14e645135176b805898";
export const REASONS = ["threat", "doxxing", "scam", "illegal", "spam"];
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REF = /^eip155:(?:1:0x[0-9a-f]{40}\/0x[0-9a-f]{64}|\d+:tx:0x[0-9a-f]{64}#\d+)$/;

/**
 * Checks a list against format version 1. Returns a list of problems; empty when valid.
 * @param {any} j
 * @returns {string[]}
 */
export function listProblems(j) {
  const p = [];
  if (!j || typeof j !== "object") return ["not an object"];
  const allowed = ["hidelists", "name", "policy", "made", "schedule", "sources", "entries"];
  for (const k of Object.keys(j)) if (!allowed.includes(k)) p.push(`unexpected key ${k}`);
  if (j.hidelists !== 1) p.push("hidelists must be 1");
  if (typeof j.name !== "string" || !j.name) p.push("name missing");
  if (typeof j.policy !== "string" || !/^https:\/\//.test(j.policy)) p.push("policy must be an https URL");
  if (typeof j.made !== "string" || Number.isNaN(Date.parse(j.made)) || new Date(j.made).toISOString() !== j.made) p.push("made must be an ISO time");
  if (!(j.schedule === null || (typeof j.schedule === "string" && UUID.test(j.schedule)))) p.push("schedule must be null or an IMD schedule ID");
  if (!Array.isArray(j.sources) || !j.sources.length) p.push("sources missing");
  for (const s of j.sources || []) {
    if (Object.keys(s).join() !== "kind,chain,contract,checked") p.push("source keys must be kind, chain, contract, checked");
    if (typeof s.kind !== "string" || !Number.isInteger(s.chain) || !/^0x[0-9a-f]{40}$/.test(s.contract) || !Number.isInteger(s.checked)) p.push("bad source");
  }
  if (!Array.isArray(j.entries)) p.push("entries missing");
  for (const e of j.entries || []) {
    if (Object.keys(e).join() !== "ref,action,reason,run") p.push("entry keys must be ref, action, reason, run (no message text)");
    if (!REF.test(e.ref)) p.push(`bad ref ${e.ref}`);
    if (e.action !== "hide") p.push("action must be hide");
    if (!REASONS.includes(e.reason)) p.push(`bad reason ${e.reason}`);
    if (!(e.run === null || (typeof e.run === "string" && UUID.test(e.run)))) p.push("run must be null or a job ID");
  }
  return p;
}
