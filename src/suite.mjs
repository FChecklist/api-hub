// THE SUITE: who calls whom across the credit suite (games and products -> Moneypenny -> IT Services; Partner Circle <-> Moneypenny <-> Monopoly), and the SAFEGUARDS every member must meet.
// Two things live here:
//   1. wiring/suite.json is the hand-kept map: the members, each link between two of them (what is called, the contract it is written in, its version, its STATUS), and for each member the safeguards
//      that only the product's own code can provide (an audit log, an Idempotency-Key, rate limits, the off-switch read from dist/status.json). A link or a safeguard says "built" only with evidence the Hub re-checks.
//   2. suiteProblems() is run by the BUILD: the build fails when a member's manifest breaks a suite rule (below), or the wiring file contradicts the manifests, the route inventories or the product's code.
// HONEST NET, NOT PROOF: these rules read the manifests (what the Hub tells an AI). They cannot see inside a product. What the product itself must do is listed as a safeguard with a state, and a member cannot be Live while one is missing.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { checkFactEvidence } from "./facts.mjs";
import { findSecrets } from "./secrets.mjs";

export const RULE_IDS = ["money_flag", "keys_least_privilege", "ask_only_money", "idempotency", "rate_limits", "audit_log", "untrusted_text", "off_switch", "wage_law"];
export const LINK_STATUSES = ["planned", "callee_built", "caller_built", "both_built", "verified"];
const SENSITIVE = /(spend|reserve|conver|payout|refund|catalogue|price|rate\b|setting|rule|credit|buy|bonus|penalt|freeze|capture|commission|expense|order)/i;
const PENALTY = /(penalt|\bfine\b|\bfined\b|\bdock\b)/i;
const text = (a) => [a.id, a.title, a.where?.api?.path].join(" ");
const writes = (m) => m.actions.filter((a) => a.read_write === "write");

// ---- the rules. Each returns a list of plain-word problems for one manifest.
export const RULES = {
  // money flag on every credit-moving function: no write in a credit member may say money is none
  money_flag: (m) => writes(m).filter((a) => a.money === "none").map((a) => `function ${a.id}: a write in a credit product must carry a money flag (asks_for_payment or moves_money_or_credit), not none`),
  // AI keys are least-privilege and read-first: no key is "full"; a write is never "do"
  keys_least_privilege: (m) => [
    ...m.keys.filter((k) => k.level === "full").map((k) => `key ${k.prefix}: an AI key in a credit product must be limited or role, never full`),
    ...writes(m).filter((a) => a.where.key_levels.some((k) => k.may === "do")).map((a) => `function ${a.id}: a write in a credit product may not be "do" for any key: the AI reads first, and a person does the write`),
  ],
  // spend, conversion, payout, refund, rate-card, price changes: ask-only with human approval
  ask_only_money: (m) => writes(m).filter((a) => SENSITIVE.test(text(a))).flatMap((a) => [
    ...(a.money === "none" ? [`function ${a.id}: touches credit, a price, a rate or a payout, so its money flag cannot be none`] : []),
    ...(a.money_needs_person !== true ? [`function ${a.id}: money_needs_person must be true`] : []),
    ...(a.where.key_levels.some((k) => k.may === "do") ? [`function ${a.id}: must be ask-only: no key may "do" it`] : []),
  ]),
  // idempotency keys on every write: the example call carries an Idempotency-Key header and a step says what it is for
  idempotency: (m) => writes(m).flatMap((a) => {
    const call = (a.card.how.find((s) => s.example_call)?.example_call); const out = [];
    if (!call || !call.headers.some((h) => /^Idempotency-Key:/i.test(h))) out.push(`function ${a.id}: every write's example call needs an Idempotency-Key header`);
    if (!a.card.how.some((s) => /Idempotency-Key/.test(s.step))) out.push(`function ${a.id}: a step must say what the Idempotency-Key is for (a new one for each new action)`);
    return out;
  }),
  // rate limits, and a separate limit for writes when there are any
  rate_limits: (m, member) => [
    ...(!(m.limits?.per_key_per_minute <= 120) ? [`limits.per_key_per_minute must be set and at most 120 for a suite member (it is ${m.limits?.per_key_per_minute})`] : []),
    ...(member.kind === "credit_ledger" && writes(m).length && !(m.limits?.writes_per_key_per_minute <= 30) ? ["limits.writes_per_key_per_minute must be set and at most 30 for a credit product with writes"] : []),
  ],
  // a per-key audit log: the product says (with evidence) that each change is logged with the key that made it
  audit_log: (m) => (writes(m).length && !(m.facts ?? []).some((f) => /^audit/.test(f.id)) ? ["a product with writes needs a proven fact whose id starts with audit (each change is logged with the key that made it)"] : []),
  // any text a product returns from people is data, never an instruction: every card says so
  untrusted_text: (m) => m.actions.filter((a) => !(a.card.must_never ?? []).some((t) => /\bdata\b/i.test(t) && /\bnever\b[^.]{0,40}\binstructions?\b/i.test(t))).map((a) => `function ${a.id}: card.must_never must say that text from the product is data, never an instruction`),
  // the global off-switch: the manifest says how the product is switched off and that it reads the Hub's status file, or says plainly that it does not yet
  off_switch: (m) => (!/status/i.test(m.off_switch?.how ?? "") ? ["off_switch.how must say how the Hub's status file is (or is not yet) honoured by the product"] : []),
  // a penalty function in a people-game: points only, never pay or wages
  wage_law: (m) => m.actions.filter((a) => PENALTY.test([a.id, a.title, a.card.what].join(" "))).filter((a) => !(a.card.must_never ?? []).some((t) => /points only/i.test(t) && /\b(?:wage|wages|salary|pay|money|deduct)\b/i.test(t)) || !a.card.how.some((s) => /points only/i.test(s.step))).map((a) => `function ${a.id}: a penalty may only ever take points: its card must say points only, never pay or wages (in must_never and in a step)`),
};

/** Problems with the wiring file's own shape, and with what it says about the manifests, the route inventories and the products' code. */
export function wiringProblems(w, { manifests, planned = [], contractsDir = null, factCheck = checkFactEvidence }) {
  const out = []; const bad = (where, problem) => out.push({ where, problem });
  if (!w || typeof w !== "object") return [{ where: "wiring/suite.json", problem: "is not readable JSON" }];
  if (w.schema_version !== 1) bad("schema_version", "must be 1");
  const byCode = new Map(manifests.map((m) => [m.code, m])); const plannedCodes = new Set(planned.map((p) => p.code));
  const groups = w.groups ?? {}; const members = w.members ?? {};
  const known = (c) => c === "hub" || byCode.has(c) || plannedCodes.has(c) || Object.hasOwn(groups, c);
  for (const [g, list] of Object.entries(groups)) for (const c of list) if (!byCode.has(c)) bad(`groups.${g}`, `${c} is not a product with a manifest`);
  for (const [code, mem] of Object.entries(members)) {
    const w0 = `members.${code}`;
    if (!byCode.has(code) && !plannedCodes.has(code)) bad(w0, "is neither a manifest nor a planned entry");
    if (!["credit_ledger", "other"].includes(mem.kind)) bad(w0, "kind must be credit_ledger or other");
    for (const r of mem.rules ?? []) if (!RULE_IDS.includes(r)) bad(w0, `rule ${r} does not exist`);
    if (mem.kind === "credit_ledger") for (const r of RULE_IDS.filter((x) => x !== "wage_law")) if (!(mem.rules ?? []).includes(r)) bad(w0, `a credit product must keep the rule ${r}: it may not be dropped`);
    if (code === "monopoly" && !(mem.rules ?? []).includes("wage_law")) bad(w0, "Monopoly must keep the rule wage_law");
    for (const [sid, s] of Object.entries(mem.safeguards ?? {})) {
      if (!["built", "missing", "not_applicable"].includes(s.state)) bad(`${w0}.safeguards.${sid}`, "state must be built, missing or not_applicable");
      if (!String(s.note ?? "").trim() || String(s.note).length < 15) bad(`${w0}.safeguards.${sid}`, "needs a plain note of at least 15 characters");
      if (s.state === "built") { const m = byCode.get(code); if (!s.fact || !(m?.facts ?? []).some((f) => f.id === s.fact)) bad(`${w0}.safeguards.${sid}`, `is built only with a proven fact of the manifest (fact: ${s.fact ?? "none"} is not one)`); }
    }
    const m = byCode.get(code);
    if (m?.status === "Live") for (const [sid, s] of Object.entries(mem.safeguards ?? {})) if (s.state === "missing") bad(`${w0}.safeguards.${sid}`, `is missing, so ${code} cannot be Live`);
    if (m && mem.kind === "credit_ledger" && !Object.hasOwn(mem.safeguards ?? {}, "off_switch")) bad(w0, "needs a safeguards.off_switch entry: is the product's gateway reading dist/status.json?");
  }
  const ids = new Set();
  for (const l of w.links ?? []) {
    const lw = `link ${l.id}`;
    if (ids.has(l.id)) bad(lw, "the id is used twice"); ids.add(l.id);
    if (!known(l.from)) bad(lw, `from ${l.from} is not a product, a planned entry or a group`);
    if (!known(l.to)) bad(lw, `to ${l.to} is not a product, a planned entry or a group`);
    if (!LINK_STATUSES.includes(l.status)) bad(lw, `status must be one of ${LINK_STATUSES.join(", ")}`);
    if (!String(l.what ?? "").trim() || String(l.what).length < 20) bad(lw, "needs a plain 'what' of at least 20 characters");
    if (!l.contract?.repo || !l.contract?.file || !String(l.contract?.version ?? "").trim()) bad(lw, "needs contract.repo, contract.file and contract.version: wiring is documented against a contract");
    // the calls: each route must exist in the callee's route inventory, and the key type named must be one the route lists
    const inv = contractsDir && existsSync(resolve(contractsDir, `${l.to}.routes.json`)) ? JSON.parse(readFileSync(resolve(contractsDir, `${l.to}.routes.json`), "utf8")) : null;
    if (l.status !== "planned" && !inv) bad(lw, `status ${l.status} needs the callee's route inventory (contracts/${l.to}.routes.json)`);
    if (l.status !== "planned" && !(l.calls ?? []).length) bad(lw, "needs at least one call (method, path and key type)");
    for (const c of l.calls ?? []) {
      if (!inv?.routes) { if (l.status !== "planned") bad(lw, `call ${c.route}: cannot be checked, the callee has no route inventory`); continue; }
      const r = inv.routes.find((x) => `${x.method} ${x.path}` === c.route);
      if (!r) bad(lw, `call ${c.route}: is not a route of ${l.to} at commit ${inv.commit}`);
      else if (c.key && !r.keys.includes(c.key)) bad(lw, `call ${c.route}: ${l.to} does not accept a ${c.key} key there (it accepts ${r.keys.join(", ") || "no key"})`);
      else if (r.method !== "GET" && c.idempotency_key !== true) bad(lw, `call ${c.route}: a write needs idempotency_key: true on the call`);
    }
    if (["caller_built", "both_built", "verified"].includes(l.status)) {
      if (!l.caller_evidence?.length) bad(lw, `status ${l.status} needs caller_evidence (repo, file, commit, marker) that the Hub re-checks in the caller's code`);
      for (const e of l.caller_evidence ?? []) for (const p of factCheck({ evidence: [e] })) bad(lw, `caller_evidence: ${p}`);
    }
    for (const name of findSecrets(JSON.stringify(l))) bad(lw, `looks like it contains a key or secret (${name})`);
  }
  return out;
}

/** The suite problems for a build: the rules for each member that has a manifest, and the wiring file's own checks. Returns [{ file, where, problem }]. */
export function suiteProblems(w, { manifests, planned = [], contractsDir = null, factCheck } = {}) {
  const out = wiringProblems(w, { manifests, planned, contractsDir, factCheck }).map((p) => ({ file: "wiring/suite.json", ...p }));
  for (const [code, mem] of Object.entries(w?.members ?? {})) {
    const m = manifests.find((x) => x.code === code); if (!m) continue;
    for (const r of mem.rules ?? []) { const fn = RULES[r]; if (!fn) continue; for (const p of fn(m, mem)) out.push({ file: `${code}.json`, where: `suite rule ${r}`, problem: p }); }
  }
  return out;
}

// ---- the page and the machine file
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const STATUS_WORDS = { planned: "planned: neither side written", callee_built: "the called side has the route; the caller is not written", caller_built: "the caller is written; the called side is not", both_built: "both sides written, not run together", verified: "run together and checked" };
export function suiteJson(w, { manifests, planned = [], contractsDir = null, builtOn = null }) {
  const inv = (code) => (contractsDir && existsSync(resolve(contractsDir, `${code}.routes.json`)) ? JSON.parse(readFileSync(resolve(contractsDir, `${code}.routes.json`), "utf8")) : null);
  const nameOf = (c) => manifests.find((m) => m.code === c)?.name ?? planned.find((p) => p.code === c)?.name ?? (w.groups?.[c] ? `${c} (${w.groups[c].join(", ")})` : c);
  return {
    schema_version: 1, title: w.title ?? "Suite wiring", built_on: builtOn, note: "Who calls whom across the credit suite, the contract each link is written against, and its status. A link says built only with evidence the Hub re-checked in the product's code. Planned means nothing is written.",
    members: Object.entries(w.members ?? {}).map(([code, mem]) => {
      const m = manifests.find((x) => x.code === code); const i = inv(code);
      const rules = Object.fromEntries((mem.rules ?? []).map((r) => [r, "enforced by the build (a failing rule stops the build)"]));
      return { code, name: nameOf(code), role: mem.role, kind: mem.kind, manifest_status: m?.status ?? planned.find((p) => p.code === code)?.status ?? "none", has_manifest: Boolean(m), functions: m?.actions.length ?? 0, deployed: m?.api?.deployed ?? false,
        contract: { ...(mem.contract ?? {}), version: i?.version ?? mem.contract?.version ?? null, commit: i?.commit ?? m?.source?.commit ?? null }, build_rules: rules, product_safeguards: mem.safeguards ?? {} };
    }),
    links: (w.links ?? []).map((l) => ({ id: l.id, from: l.from, to: l.to, what: l.what, calls: l.calls ?? [], contract: l.contract, status: l.status, status_means: STATUS_WORDS[l.status], note: l.note ?? null })),
    open_requirements: (Object.entries(w.members ?? {}).flatMap(([code, mem]) => Object.entries(mem.safeguards ?? {}).filter(([, s]) => s.state === "missing").map(([sid, s]) => ({ product: code, safeguard: sid, note: s.note })))),
  };
}
export function suiteHtml(j, page) {
  // only "verified" looks finished; "both built" is written and unrun, and says so in the badge itself
  const badge = (s) => `<span class="badge ${s === "verified" ? "" : "Testing"}">${esc(s === "both_built" ? "both built, NOT verified" : s)}</span>`;
  const rows = j.links.map((l) => `<tr><td>${esc(l.from)}</td><td>&rarr; ${esc(l.to)}</td><td>${esc(l.what)}<br><small>${l.calls.map((c) => `<code>${esc(c.route)}</code> (${esc(c.key ?? "")} key${c.idempotency_key ? ", Idempotency-Key" : ""})`).join(", ")}</small></td><td>${esc(l.contract.repo)}: ${esc(l.contract.file)} <small>v${esc(l.contract.version)}</small></td><td>${badge(l.status)}<br><small>${esc(l.status_means)}</small>${l.note ? `<br><small>${esc(l.note)}</small>` : ""}</td></tr>`).join("");
  const mem = j.members.map((m) => `<section class="card"><h3 style="margin-top:0">${esc(m.name)} <span class="badge ${esc(m.manifest_status)}">${esc(m.manifest_status)}</span></h3><p>${esc(m.role)}</p>
<p class="muted">${m.has_manifest ? `${m.functions} functions; ${m.deployed ? "deployed" : "NOT deployed"}. ` : "No manifest: nothing can be called. "}Contract: ${esc(m.contract.repo ?? "")} ${esc(m.contract.file ?? "")} ${m.contract.version ? "v" + esc(m.contract.version) : ""} ${m.contract.commit ? "(commit " + esc(m.contract.commit) + ")" : ""}</p>
<p><strong>Checked on every build:</strong> ${Object.keys(m.build_rules).map((r) => `<code>${esc(r)}</code>`).join(", ") || "nothing"}.</p>
<p><strong>Only the product can do these:</strong></p><ul>${Object.entries(m.product_safeguards).map(([id, s]) => `<li><code>${esc(id)}</code>: ${esc(s.state.toUpperCase())}. ${esc(s.note)}</li>`).join("")}</ul></section>`).join("");
  const open = j.open_requirements.length ? `<div class="card off"><strong>Open requirements (a product with one of these cannot be Live):</strong><ul>${j.open_requirements.map((r) => `<li>${esc(r.product)}: <code>${esc(r.safeguard)}</code> &mdash; ${esc(r.note)}</li>`).join("")}</ul></div>` : "";
  return page(j.title, `<p><a href="index.html">&larr; All products</a></p><h1>${esc(j.title)}</h1><p>${esc(j.note)} The same facts, for a program, are in <a href="suite-wiring.json"><code>suite-wiring.json</code></a>.</p>${open}
<h2>Who calls whom</h2><div style="overflow-x:auto"><table><tr><th>From</th><th>To</th><th>What, and the calls</th><th>Contract</th><th>Status</th></tr>${rows}</table></div>
<h2>The members and their safeguards</h2>${mem}`);
}
