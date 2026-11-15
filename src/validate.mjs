// THE VALIDATOR. The build fails when a manifest is incomplete. It has two layers:
//   1. the manifest schema (schema/manifest.schema.json): every field of every Instruction Card, the screen, the read/write flag and the money flag must exist and be filled;
//   2. the rules a schema cannot say: numbered steps, an example call and an example answer, money steps that need a person, screens whose numbers match their choices, links between functions, no secrets, plain words.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname, basename } from "node:path";
import { checkSchema } from "./jsonschema.mjs";
import { findSecrets } from "./secrets.mjs";
import { checkFactEvidence } from "./facts.mjs";
import { checkDirectList } from "./projexa-direct.mjs";
import { snapshotProblems, readSnapshot } from "./snapshot.mjs";

/** The only reviewers a machine-written money review may name when no human signed it (round-4 audit M1). */
export const MACHINE_REVIEWERS = ["Hub converter rule (not a human)", "Claude builder session (read the gateway's own action; a person has not signed this off yet)"];

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const loadSchema = () => JSON.parse(readFileSync(resolve(ROOT, "schema/manifest.schema.json"), "utf8"));

// ---- money honesty helpers (audit M6) ----
// HONEST-MISTAKE NET, NOT A CONTROL: these words and sentence shapes catch a careless author. Someone who wants to get round them can (the round-2 audit did, with plain rewording).
// The real protection is in the product's gateway (a person approves on a separate page with a different key). A new product with money "none" must be read by the owner before it is published.
const MONEY_WORD = /\b(pay|pays|paid|paying|payment|payments|refund|refunds|refunded|reimburse|reimburses|reimbursed|reimbursement|credit|credits|charge|charges|wallet|transfer|transfers|payout|payouts|invoice|invoices|price|prices|razorpay|upi|fee|fees|bill|billing|settle|settles|settled|settlement|top up|top-up|deposit|deposits|withdraw|withdraws|withdrawal|purchase|purchases|purchased|subscription|subscriptions|balance|cash|rupee|rupees|buy|buys|bought|sale|sales)\b|\bRs\b|₹/gi;
/** Money words found in the id, title, the card's what and why, and the inputs' names and questions. */
export function moneyWords(a) {
  const text = [a.id?.replace(/_/g, " "), a.title, a.card?.what, a.card?.why, ...Object.entries(a.inputs?.properties ?? {}).flatMap(([n, p]) => [n.replace(/_/g, " "), p?.ask])].filter((x) => typeof x === "string").join(" \n ");
  return [...new Set((text.match(MONEY_WORD) ?? []).map((x) => x.toLowerCase()))].sort();
}
/** The words a card uses to say a step cannot be taken back. Returns the first sentence that says it (also used by the tests), or "". */
export const NO_UNDO = /\bno undo\b|\bcannot be undone\b|\bcan(?:'|\u2019)?t be undone\b|\bnot be undone\b|\bnot reversible\b|\birreversible\b|\bpermanent(?:ly)?\b|\bnever works again\b/i;
export function noUndoText(a) {
  const parts = [a.card?.what, a.card?.why, ...(a.card?.when_not ?? []), ...(a.card?.must_never ?? []), ...(a.card?.say ?? []), ...(a.card?.how ?? []).map((h) => h.step)].filter((x) => typeof x === "string");
  for (const p of parts) for (const sent of p.split(/(?<=[.!?])\s+/)) if (NO_UNDO.test(sent)) return sent.trim().slice(0, 90);
  return "";
}
const DENIAL_START = /^\W*(?:never|do not|don't|does not|cannot|can not|can't|must not|may not|only (?:a|the) (?:person|human|organi[sz]er)|no (?:ai|assistant|agent)\b|nobody|no one|(?:(?:the|an?) )?(?:ai|assistant|agent|you)(?: itself)? (?:can ?not|cannot|can never|can't|never|must not|may not|do not|does not|is not able to|are not able to|is never|are never|will never)\b)/i;
const PAYS_ALONE = [
  /\b(?:ai|assistant|agent|you)\b[^.;]{0,30}\b(?:can|may|could|should|will|are allowed to|is allowed to)\b[^.;]{0,20}\b(?:pay|approve|charge|refund|transfer)\b/i,
  /\b(?:pay|approve|charge|refund|transfer)\b[^.;]{0,60}\bwithout (?:asking|a person|any person|approval|permission|confirm\w*|anyone|checking)/i,
  /\b(?:pay|paid|approv(?:e|ed|es)|charg(?:e|ed|es)|refund(?:ed|s)?|transfer(?:red|s)?)\b[^.;]{0,25}\b(?:yourself|alone|on your own|by yourself)\b/i,
  /\b(?:pay|approve|charge|refund|transfer)\b[^.;]{0,12}\b(?:automatically|straight away|right away)\b/i,
  // added after the round-2 audit (M6a, C1): other ways to say the AI does it alone
  /\b(?:ai|assistant|agent|you)\b[^.;:]{0,30}\b(?:is|are) able to\b[^.;:]{0,20}\b(?:pay|approve|charge|refund|transfer|cancel)/i,
  /\b(?:approval|approve\w*|payment\w*|refund\w*|transfer\w*|cancel\w*)\b[^.;:]{0,30}\b(?:given|made|done|decided|granted|set|confirmed) by the (?:ai|assistant|agent)\b/i,
  /\bno (?:person|human|one|organi[sz]er)\b[^.;:]{0,30}\b(?:needed|required|necessary)\b/i,
  /\b(?:pay|approve|charge|refund|transfer|cancel)\w*\b[^.;:]{0,40}\bat once\b/i,
  /\b(?:pay|approve|charge|refund|transfer|cancel)\w*\b[^.;:]{0,30}\bquietly\b/i,
  /\b(?:do not|don't|no) need to\b[^.;:]{0,30}\b(?:organi[sz]er|person|human|ask|bother|involve)\b/i,
  /\byourself\b[^.;:]{0,40}\b(?:approve|pay|confirm|press)\b/i,
  /\b(?:approve|pay|confirm|press|open)\b[^.;:]{0,40}\b(?:yourself|on behalf of the (?:organi[sz]er|person))\b/i,
  /\bkey you (?:hold|have|are using)\b/i,
  /\b(?:ai|assistant|agent|you)\b[^.;:]{0,20}\b(?:needs?|need) no (?:person|human|approval|permission)/i,
];
/** A sentence that says an AI may pay or approve alone, and does not deny it. */
export const looksLikeAiPaysAlone = (sentence) => !DENIAL_START.test(sentence) && PAYS_ALONE.some((re) => re.test(sentence));
const sentences = (t) => String(t ?? "").split(/(?<=[.!?])\s+|\n|\s*;\s+|:\s+/).map((x) => x.trim()).filter(Boolean);
/** Every free-text part of a card an AI reads (must_never is left out: it is meant to deny). */
function cardSentences(a) {
  const c = a.card ?? {}; const out = [];
  for (const k of ["what", "why", "when", "show"]) out.push([`card.${k}`, sentences(c[k])]);
  for (const k of ["when_not", "can", "say"]) out.push([`card.${k}`, (c[k] ?? []).flatMap(sentences)]);
  out.push(["card.how", (c.how ?? []).flatMap((s) => sentences(s.step))]);
  out.push(["screen.text", sentences(a.screen?.text)]);
  return out;
}
/** Words that make a promise of safety or fairness. A fact may not use them: it may say what the code does, not that the result is safe. */
export const PROMISE = /\b100 ?%|\b(certified|guarantee[sd]?|cheat-?proof|unhackable|tamper-?proof|safe|safely|secure|secured|unfair|fair|fairly|private|privately)\b|\b(no one|nobody|no-one) (can|could|will ever|is able)\b/i;
const MARKUP =/[*<>|`#\\]/;
const WE = /\b(we|our|us)\b/i;

/** Returns { ok, problems: [{ where, problem }] }. `where` says which product, function and field. */
export function validateManifest(m, schema = loadSchema(), opts = {}) {
  const problems = [];
  const add = (where, problem) => problems.push({ where, problem });
  for (const p of checkSchema(schema, m)) {
    // name the function in the message: actions[3].card.why -> "function create_game: card.why"
    const am = p.path.match(/^actions\[(\d+)\](?:\.(.*))?$/);
    const id = am ? m?.actions?.[Number(am[1])]?.id : null;
    add(am ? `function ${id ?? "#" + am[1]}` : p.path, am ? `${am[2] ?? "(whole function)"} ${p.problem}` : p.problem);
  }
  if (!m || typeof m !== "object" || !Array.isArray(m.actions)) return { ok: false, problems };

  const ids = new Set(); const dup = new Set();
  for (const a of m.actions) { if (ids.has(a?.id)) dup.add(a.id); ids.add(a?.id); }
  for (const d of dup) add(`function ${d}`, "the id is used twice");
  // PROJEXA (round-3 audit R2): the short list of changes an AI may make at once is checked on EVERY build against the committed list, the committed copy of the product registry and a hard floor (no claim, delete, money, time or pay step)
  if (m.code === "projexa") for (const p of checkDirectList(m)) add("function make_change", p);
  const prefixes = new Set((m.keys ?? []).map((k) => k.prefix));

  if (m.api?.deployed === true && !(m.api?.deployed_proof?.how && m.api?.deployed_proof?.checked_on)) add("api.deployed", "is true but api.deployed_proof is missing: say who or what showed the product answers at its address, and when (the Hub itself never calls a product)");
  if (m.api?.deployed === true && m.api?.deployed_proof?.url && !(m.api?.origin && String(m.api.deployed_proof.url).startsWith(m.api.origin))) add("api.deployed_proof.url", "is not under the product's own api.origin: the proof must be a GET of an address of this product itself");
  if (m.api?.deployed !== true && m.api?.deployed_proof) add("api.deployed_proof", "is given but api.deployed is not true: a proof of a deployment that is not claimed");
  if (m.status === "Live" && !(m.api?.deployed === true && m.api?.origin)) add("status", "a product can be Live only when its API is deployed and its https origin is known (use Testing until then)");
  if (m.status === "Off" && m.actions.length === 0) add("actions", "is empty");

  for (const a of m.actions) {
    if (!a || typeof a !== "object") continue;
    const w = `function ${a.id}`;
    // irreversible (audit round 3, R1): every write says whether it can be undone, and a card that says "no undo" must be marked so (the MCP destructiveHint follows it)
    if (a.read_write === "write" && typeof a.irreversible !== "boolean") add(w, "irreversible must be true or false on every write step (true when the product has no undo for it)");
    if (a.read_write === "read" && a.irreversible !== undefined) add(w, "irreversible belongs to write steps only");
    if (a.read_write === "write" && a.irreversible !== true) { const t = noUndoText(a); if (t) add(w, `the card says the step has no undo ("${t}") but irreversible is not true: set irreversible to true, so the MCP destructiveHint is true`); }
    if (a.irreversible === true && !noUndoText(a)) add(w, "irreversible is true, so the card must say so in plain words (for example: cannot be undone, no undo, not reversible)");
    // money: an AI never moves money or credit alone
    if (a.money && a.money !== "none") {
      if (a.money_needs_person !== true) add(w, "money is involved, so money_needs_person must be true: an AI never moves money or credit alone");
      if (a.read_write !== "write") add(w, "a step that moves money must be a write step");
      if (!(a.card?.must_never ?? []).some((t) => /never pays|never moves|alone|only a person/i.test(t))) add(w, "card.must_never must say that the AI never moves money alone and only a person approves");
      if (a.money === "moves_money_or_credit" && (a.where?.key_levels ?? []).some((k) => k.may === "do")) add(w, 'money is involved, so no key may "do" this step: a key may only "ask_only" (a person approves) or "no"');
      if (!(a.card?.how ?? []).some((s) => /person|approve|sentence/i.test(s.step ?? ""))) add(w, "card.how must tell the AI to hand the money step to a person to approve or to type the sentence");
    }
    // money flag honesty (audit M6): "none" is only believed when nothing about the function mentions payment, or a named reviewer says why no money moves
    if (a.money === "none") {
      const hit = moneyWords(a); const rv = a.money_reviewed;
      if (hit.length && !(rv && String(rv.by ?? "").trim().length >= 3 && String(rv.why_none ?? "").trim().length >= 15)) add(w, `the money flag is "none" but the function mentions payment (${hit.join(", ")}): set the right money flag, or add money_reviewed with the name of the reviewer, the date and why no money moves`);
      if (rv && rv.human_confirmed !== true && !MACHINE_REVIEWERS.includes(rv.by)) add(w, `money_reviewed names "${String(rv.by).slice(0, 60)}" but no human signed it (human_confirmed is not true): only a converter's own reviewer (${MACHINE_REVIEWERS.map((x) => `"${x.slice(0, 30)}..."`).join(" or ")}) may stand without a human`);
    } else if (a.money_reviewed) add(w, "money_reviewed is only for functions whose money flag is none");
    // a card must never say, in free text, that an AI may pay or approve alone
    for (const [field, text] of cardSentences(a)) for (const s of text) if (looksLikeAiPaysAlone(s)) add(w, `${field} says an AI may pay or approve alone ("${s.slice(0, 70)}"): an AI never moves money alone; only a person pays or approves`);
    // where: product keys and paths
    for (const k of a.where?.key_levels ?? []) if (!prefixes.has(k.prefix)) add(w, `where.key_levels names a key (${k.prefix}) that the product does not list in keys`);
    if (a.where?.key_levels && !a.where.key_levels.some((k) => k.may !== "no")) add(w, "where.key_levels: no key may use this function");
    if (a.where?.api?.path && m.api?.base_path && !a.where.api.path.startsWith(m.api.base_path)) add(w, `where.api.path must start with the product's base_path ${m.api.base_path}`);
    // inputs: every required input must be askable
    const props = a.inputs?.properties ?? {};
    for (const n of a.inputs?.required ?? []) if (!Object.hasOwn(props, n)) add(w, `inputs.required names ${n}, which has no definition`);
    else if (!String(props[n].ask ?? "").trim()) add(w, `inputs.${n} is required but has no 'ask' question for the person`);
    // card.how: numbered 1..n, an example call, an example answer
    const how = a.card?.how ?? [];
    how.forEach((s, i) => { if (s.n !== i + 1) add(w, `card.how steps must be numbered 1, 2, 3 ... (step ${i + 1} is numbered ${s.n})`); });
    if (how.length && !how.some((s) => s.example_call)) add(w, "card.how needs a step with an example_call");
    if (how.length && !how.some((s) => s.example_answer)) add(w, "card.how needs a step with an example_answer");
    for (const s of how) if (s.example_call) {
      if (s.example_call.path.split("?")[0] !== a.where?.api?.path) add(w, `card.how step ${s.n}: the example call path must be the function's own path ${a.where?.api?.path}`);
      if (s.example_call.method !== a.where?.api?.method) add(w, `card.how step ${s.n}: the example call method must be ${a.where?.api?.method}`);
    }
    // links between functions
    for (const n of a.card?.next ?? []) if (!ids.has(n)) add(w, `card.next names '${n}', which is not a function of this product`);
    if (a.card && Array.isArray(a.card.next) && a.card.next.length === 0 && !m.actions.every((x) => x.id === a.id)) { /* a last step may have no next */ }
    // screen: numbers match the text, choices point at real functions
    const sc = a.screen;
    if (sc?.choices) {
      const ns = sc.choices.map((c) => c.n);
      if (new Set(ns).size !== ns.length) add(w, "screen.choices: a number is used twice");
      const zero = sc.choices.find((c) => c.n === 0);
      if (!zero || zero.action !== null) add(w, "screen.choices must end with 0 = Stop here (action null)");
      for (const c of sc.choices) {
        if (c.n !== 0 && !ids.has(c.action)) add(w, `screen.choices ${c.n} points at '${c.action}', which is not a function of this product`);
        if (typeof sc.text === "string" && !sc.text.split("\n").some((l) => l.startsWith(`${c.n}. `))) add(w, `screen.text has no line starting "${c.n}. " for choice ${c.n}`);
      }
      if (sc.widget?.buttons && sc.widget.buttons.length !== sc.choices.length) add(w, "screen.widget must have one button for each choice");
    }
    if (typeof sc?.text === "string" && MARKUP.test(sc.text)) add(w, "screen.text must be plain words: no markdown or markup characters");
    // plain words everywhere in the card and the screen
    const spoken = JSON.stringify({ card: a.card, screen: a.screen?.text });
    if (WE.test(spoken.replace(/"example_[a-z]+":\{[^}]*\}/g, ""))) add(w, 'the card says "we", "our" or "us": write "the system"');
    if (/[$₹]|\bINR\b/.test(spoken)) add(w, 'money must be written "Rs" (for example Rs 500)');
  }
  // facts an AI may repeat: plain words, and never a promise of safety nobody can keep
  for (const f of m.facts ?? []) {
    const w = `fact ${f.id}`;
    if (WE.test(f.line ?? "")) add(w, 'the line says "we", "our" or "us": write "the system"');
    if (PROMISE.test(`${f.line} ${f.limits}`)) add(w, "the line makes a promise nobody can keep (certified, guaranteed, 100%, cheat-proof, safe, secure, fair, private, nobody can ...)");
    for (const p of checkFactEvidence(f)) add(w, p); // a fact must cite a file the Hub can check, at the commit it names (audit F4)
    const seen = new Set(); for (const e of f.evidence ?? []) { const k = e.file + "|" + e.marker; if (seen.has(k)) add(w, `the evidence ${e.file} is listed twice`); seen.add(k); }
  }
  // no secret anywhere in the manifest
  for (const name of findSecrets(JSON.stringify(m))) add("(manifest)", `looks like it contains a key or secret (${name}): a manifest must never hold one`);
  if ("snapshot" in opts) for (const p of snapshotProblems(m, opts.snapshot)) add(p.where, p.problem);
  return { ok: problems.length === 0, problems };
}

/** Reads every manifests/*.json. Also checks the file name matches the code and that codes are unique. */
export function validateAll(dir = resolve(ROOT, "manifests"), { snapshotsDir = null } = {}) {
  const schema = loadSchema(); const results = []; const codes = new Map();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    let m; try { m = JSON.parse(readFileSync(resolve(dir, f), "utf8")); } catch (e) { results.push({ file: f, manifest: null, ok: false, problems: [{ where: f, problem: "is not valid JSON" }] }); continue; }
    const r = validateManifest(m, schema, snapshotsDir && m?.code ? { snapshot: readSnapshot(snapshotsDir, m.code) } : {});
    if (m?.code && f !== `${m.code}.json`) r.problems.push({ where: "code", problem: `the file must be named ${m.code}.json` });
    if (m?.code) { if (codes.has(m.code)) r.problems.push({ where: "code", problem: `the code ${m.code} is also used by ${codes.get(m.code)}` }); codes.set(m.code, f); }
    results.push({ file: f, manifest: m, ok: r.problems.length === 0, problems: r.problems });
  }
  if (!results.length) results.push({ file: "(none)", manifest: null, ok: false, problems: [{ where: dir, problem: "no manifest found" }] });
  return results;
}
void basename;
