// THE DIRECT LIST OF THE PROJEXA LINK, enforced by the build itself (round-3 audit, R2).
// PROJEXA's own service would let a Level 1 link apply ANY of its 119 change functions at once (deletes, claims, change orders, timesheets), with no confirmation and no undo.
// The Hub's make_change card therefore offers only a short list the Hub's author has read. That list is held in THREE places, and the build compares them on every run, without bun and without the product folder:
//   1. tools/projexa-direct-allowed.json   the committed list of allowed direct functions (written by a person; the converter never edits it);
//   2. tools/projexa-registry.snapshot.json  a copy of the product's registry (id, kind, level, money flag, area, parameter names), refreshed by `npm run convert:projexa`;
//   3. the manifest: make_change's card sentence and its `function` choice list.
// They must be equal, and nothing on the list may match FORBIDDEN_DIRECT (progress claims, deletes, money, time and pay entries), whatever the other two files say.
// This is a check on the Hub's own instruction to an AI. It is not a lock in the product: the product still lets a Level 1 link do more (see docs/HUB-DESIGN.md, "owner decision").
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SNAPSHOT_FILE = "tools/projexa-registry.snapshot.json";
export const ALLOWED_FILE = "tools/projexa-direct-allowed.json";

// ---- the rule (HAND-WRITTEN POLICY, flagged in the manifest): which changes the Hub's cards let an AI make at once ----
/** Modules the Hub's author read and judged to hold ordinary working records (meetings, RFIs, notes, plans). Anything in another module is ask-only. */
export const DIRECT_MODULES = new Set(["meetings", "interior", "schedule", "rfis", "work_progress", "documents", "drawings", "milestones", "permits", "punch_list", "site_diary", "submittals", "wiki"]);
/** A function id that is about people's attendance, time, pay or personal records is ask-only. */
export const PERSONAL_RE = /attendance|timesheet|time_entry|roster|payroll|salary|wage|employee|leave|hr_/i;
/** A parameter name that is a sum of money: the function is ask-only. (A quantity is not money.) */
export const MONEYISH_PARAM = /amount|rate|cost|price|total|budget|salary|wage|paid|payment|fee|tax|gst|currency|exchange|value/i;
/** THE HARD FLOOR. A function whose id has one of these words as a whole word may NEVER be on the direct list, whatever any file says:
 *  a delete or removal, a claim, a change order, an invoice or payment, a budget or rate, a vendor, an approval, and any time, attendance or pay entry. */
export const FORBIDDEN_DIRECT = /(?:^|_)(?:delete|remove|void|archive|cancel|retire|reject|approve|approval|certify|submit_claim|claim|claims|change_order|variation|invoice|billing|bill|payment|payments|pay|payout|refund|retention|budget|vendor|rate|rates|cost|price|amount|tax|gst|salary|payroll|wage|wages|timesheet|timesheets|attendance|time|hours|roster|leave|hr|employee)(?:_|$)/i;

/** The computed split of the product's write functions. x holds `functions` (id, kind, link_level, money_sensitive, module, declared_params) and `delete_id_re` (a snapshot or a fresh extract). */
export function directSplit(x) {
  const del = new RegExp(x.delete_id_re); const direct = []; const ask = [];
  for (const f of x.functions.filter((g) => g.kind === "write")) {
    const why = [];
    if (f.link_level !== 1) why.push("level 2 in the product");
    if (f.money_sensitive) why.push("marked money-sensitive by the product");
    if (del.test(f.id)) why.push("deletes, cancels, removes or rejects");
    if (PERSONAL_RE.test(f.id)) why.push("attendance, time or pay");
    if (FORBIDDEN_DIRECT.test(f.id)) why.push("a claim, change order, money, approval or time/pay word is in its name");
    if (!DIRECT_MODULES.has(f.module)) why.push(`the ${f.module} area is not on the direct list`);
    if ((f.declared_params ?? []).some((p) => MONEYISH_PARAM.test(p))) why.push("takes an amount, rate, cost or price");
    (why.length ? ask : direct).push({ id: f.id, label: f.label ?? f.id, module: f.module, level: f.link_level, money: f.money_sensitive, why });
  }
  return { direct, ask };
}

/** The part of the product's extract that the rule needs, in the shape that is committed. */
export function snapshotOf(x, source = null) {
  return {
    note: "A COPY of the product's own function registry, made by `npm run convert:projexa` (tools/convert-projexa.mjs) so the build can check the direct list without bun or the product folder. Do not edit by hand: a hand edit is not the product.",
    source, delete_id_re: x.delete_id_re, tools: x.tools.map((t) => t.name),
    functions: x.functions.map((f) => ({ id: f.id, kind: f.kind, link_level: f.link_level, money_sensitive: f.money_sensitive, module: f.module, declared_params: f.declared_params ?? [] })),
  };
}

const readJson = (rel) => { const p = resolve(ROOT, rel); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
export const loadDirectFiles = () => ({ snapshot: readJson(SNAPSHOT_FILE), allowed: readJson(ALLOWED_FILE) });

export const DIRECT_LIST_RE = /THE DIRECT LIST \([^)]*\): ([a-z_, ]+)\./;
/** The direct list a make_change function states in its card and offers as its `function` choice. */
export function listedDirect(mc) {
  const text = (mc.card?.how ?? []).map((s) => s.step ?? "").join("\n"); const m = DIRECT_LIST_RE.exec(text);
  return { card: m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : null, choice: mc.inputs?.properties?.function?.enum ?? null };
}

/** All the problems with the direct list of a PROJEXA manifest, in plain words. [] means the three copies agree and nothing forbidden is on it. */
export function checkDirectList(m, files = loadDirectFiles()) {
  const problems = []; const { snapshot, allowed } = files;
  const mc = (m.actions ?? []).find((a) => a.id === "make_change"); if (!mc) return ["the PROJEXA manifest has no make_change function"];
  if (!allowed || !Array.isArray(allowed.allowed)) return [`${ALLOWED_FILE} is missing or has no "allowed" list: the build cannot tell which changes an AI may make directly`];
  if (!snapshot || !Array.isArray(snapshot.functions)) return [`${SNAPSHOT_FILE} is missing: run npm run convert:projexa with the product folder to make it, then commit it`];
  const al = allowed.allowed; const { card, choice } = listedDirect(mc);
  const bad = (ids, label) => { for (const id of ids) if (FORBIDDEN_DIRECT.test(id) || PERSONAL_RE.test(id)) problems.push(`${label}: ${id} is a claim, delete, money, approval or time/pay step and may never be on the direct list`); };
  bad(al, `${ALLOWED_FILE}`); if (card) bad(card, "make_change's card"); if (choice) bad(choice, "make_change's function choice");
  if (!card) problems.push("make_change's card has no direct list sentence (THE DIRECT LIST (...): a, b.)");
  if (!choice) problems.push("make_change has no function choice list");
  const same = (a, b) => a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");
  const diff = (a, b) => a.filter((x) => !b.includes(x));
  if (card && !same(card, al)) problems.push(`make_change's card list differs from ${ALLOWED_FILE}: ${[...diff(card, al).map((x) => `${x} is only on the card`), ...diff(al, card).map((x) => `${x} is only in the allowed file`)].join("; ")}`);
  if (choice && !same(choice, al)) problems.push(`make_change's function choice differs from ${ALLOWED_FILE}: ${[...diff(choice, al).map((x) => `${x} is only offered in the choice`), ...diff(al, choice).map((x) => `${x} is only in the allowed file`)].join("; ")}`);
  const computed = directSplit(snapshot).direct.map((d) => d.id);
  if (!same(computed, al)) problems.push(`the product's registry (${SNAPSHOT_FILE}) makes ${computed.length} changes eligible for direct use but ${ALLOWED_FILE} holds ${al.length}: ${[...diff(computed, al).map((x) => `${x} is new and has not been read by a person`), ...diff(al, computed).map((x) => `${x} is no longer eligible`)].join("; ")}. A person must read the difference, then edit ${ALLOWED_FILE}`);
  const writes = new Set(snapshot.functions.filter((f) => f.kind === "write").map((f) => f.id));
  for (const id of new Set([...al, ...(card ?? []), ...(choice ?? [])])) if (!writes.has(id)) problems.push(`${id} is not a change function in the product's registry`);
  return problems;
}
