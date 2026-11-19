// PLANNED ENTRIES: a product that has NO API for an AI yet gets a short, honest entry here instead of a manifest. It has no functions, no key, no address and no limits: there is nothing to call, and the Hub shows exactly that.
// A planned entry is NOT a manifest: it is never in openapi.json or mcp-tools.json, it is not in status.json's products (so a gateway that asks about it is told "not registered" and refuses), and the validator REFUSES one that carries functions, keys or an API address.
// When the product really gets an API, its entry here is deleted and a real manifest takes its place (made through the checklist in docs/HUB-DESIGN.md).
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./validate.mjs";
import { findSecrets } from "./secrets.mjs";
import { checkFactEvidence } from "./facts.mjs";

export const PLANNED_STATUSES = ["Planned", "Off"];
const FORBIDDEN = ["actions", "api", "keys", "limits", "off_switch", "do_not"];
const str = (v, min = 1, max = 2000) => typeof v === "string" && v.trim().length >= min && v.length <= max;

/** The problems (plain words) with one planned entry. An empty list means it is fine. */
export function validatePlanned(e, { manifestCodes = [] } = {}) {
  const out = []; const bad = (where, problem) => out.push({ where, problem });
  if (!e || typeof e !== "object" || Array.isArray(e)) return [{ where: "(file)", problem: "must be a JSON object" }];
  if (e.schema_version !== 1) bad("schema_version", "must be 1");
  if (typeof e.code !== "string" || !/^[a-z][a-z0-9]{2,19}$/.test(e.code)) bad("code", "must be 3 to 20 lowercase letters or digits, starting with a letter");
  else if (manifestCodes.includes(e.code)) bad("code", `${e.code} is already a real product with a manifest: delete the planned entry`);
  if (!str(e.name, 3, 120)) bad("name", "is required");
  if (!PLANNED_STATUSES.includes(e.status)) bad("status", `must be one of ${PLANNED_STATUSES.join(", ")}: a product with no API is never Live or Testing`);
  if (!str(e.summary, 20, 400)) bad("summary", "is required (20 to 400 characters)");
  if (!str(e.what_exists, 30)) bad("what_exists", "must say in plain words what the product is today");
  if (!str(e.no_api_because, 30)) bad("no_api_because", "must say in plain words why an AI has nothing to call");
  if (!Array.isArray(e.before_it_can_have_functions) || e.before_it_can_have_functions.length < 1 || e.before_it_can_have_functions.some((x) => !str(x, 15))) bad("before_it_can_have_functions", "must list what has to be true before functions can be offered (at least one plain sentence)");
  if (e.nothing_to_call !== true) bad("nothing_to_call", "must be true: a planned entry has nothing to call");
  for (const k of FORBIDDEN) if (k in e) bad(k, "a planned entry has no functions, key, address or limits: it must not carry this. When the product really has an API, write a real manifest instead");
  const c = e.checked;
  if (!c || typeof c !== "object" || !str(c.repo, 2) || !(/^[0-9a-f]{7,40}$/.test(c.commit ?? "") || (c.commit === null && c.uncommitted === true)) || !/^\d{4}-\d{2}-\d{2}$/.test(c.on ?? "") || !str(c.what, 20)) bad("checked", "must say which repo and commit the Hub read, on what date, and what it looked for");
  for (const [i, f] of (e.facts ?? []).entries()) {
    if (!str(f?.id, 3) || !str(f?.line, 20) || !str(f?.limits, 20) || !Array.isArray(f?.evidence) || !f.evidence.length) { bad(`facts[${i}]`, "needs id, line, limits and at least one piece of evidence"); continue; }
    for (const p of checkFactEvidence(f)) bad(`facts[${i}]`, p);
  }
  for (const name of findSecrets(JSON.stringify(e))) bad("(file)", `looks like it contains a key or secret (${name})`);
  return out;
}

/** Reads every planned/*.json. Returns [{ file, entry, ok, problems }]; a missing folder means there are none. */
export function validatePlannedAll(dir = resolve(ROOT, "planned"), manifestCodes = []) {
  if (!existsSync(dir)) return [];
  const results = []; const codes = new Set();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    let e; try { e = JSON.parse(readFileSync(resolve(dir, f), "utf8")); } catch (err) { results.push({ file: f, entry: null, ok: false, problems: [{ where: "(file)", problem: `is not readable JSON (${String(err.message).slice(0, 60)})` }] }); continue; }
    const problems = validatePlanned(e, { manifestCodes });
    if (e?.code && f !== `${e.code}.json`) problems.push({ where: "code", problem: `the file must be named ${e.code}.json` });
    if (e?.code) { if (codes.has(e.code)) problems.push({ where: "code", problem: `the code ${e.code} is used twice` }); codes.add(e.code); }
    results.push({ file: f, entry: e, ok: problems.length === 0, problems });
  }
  return results;
}

/** What status.json says about planned entries: for people and AIs to read. They are NOT in `products`, so no gateway ever treats them as callable. */
export const plannedStatus = (entries) => Object.fromEntries(entries.map((e) => [e.code, { name: e.name, status: e.status, reads_allowed: false, writes_allowed: false, reason: "There is no API for an AI yet. Nothing can be called." }]));
