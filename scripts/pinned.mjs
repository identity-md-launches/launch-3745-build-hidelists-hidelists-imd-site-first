// @ts-check
// The pinned brief fixes these files byte for byte. Only lists/example.json may change.
export const PIN_COMMIT = "d1d7df7c9cadcea536787e125aca4ec9dd7f6aec";
export const PIN_BASE = `https://raw.githubusercontent.com/identity-md-launches/goal-3743-build-hidelists-one-page-site/${PIN_COMMIT}/site/`;

/** @type {Record<string, string>} */
export const PINNED = {
  "index.html": "d8656d4ea041c9190ba7ec0938bb66b2fe5de9fa518f0f8e53ab61ce69a53d63",
  "hidelists.js": "ca696c52ddbe200229579cda4c2edb4ef0e2774dd4b6c3310763e47650c48e67",
  "policy/general.txt": "58ebab2ed60d56ce2a4a81904562c38ec7d126e4a8c299fb74039a217b3fa4f3",
};
/** The pinned snapshot before this assignment's change. */
export const PINNED_SNAPSHOT = { "lists/example.json": "880f09fc77bc6fd6163f864776d35bdcf863b0092598a2da3ee81a461a92c977" };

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
