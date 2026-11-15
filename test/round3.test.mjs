// Tests for the fixes after the third independent audit (15 Nov 2026): R1 (irreversible and destructiveHint), R2 (the committed direct list), R3 (the owner-decision warning),
// R4 (the Level 0 wording), R6 (the cited commit) and R7 (small wording). R5 (the card test of the other 8 PROJEXA functions) is in projexa-cards.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest, noUndoText } from "../src/validate.mjs";
import { isDestructive } from "../src/render.mjs";
import { buildHub } from "../src/build.mjs";
import { workspace, ROOT } from "./helpers.mjs";

const load = (code) => JSON.parse(readFileSync(resolve(ROOT, `manifests/${code}.json`), "utf8"));
const CODES = ["tambola", "dpdp", "projexa"];
const clone = (x) => JSON.parse(JSON.stringify(x));
const problems = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);
const hubJson = (() => { let c; return () => (c ??= (() => { const ws = workspace(Object.fromEntries(CODES.map((k) => [k, load(k)])), { hub_mode: "on" }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir }); return { mcp: JSON.parse(readFileSync(resolve(ws.outDir, "mcp-tools.json"), "utf8")), api: JSON.parse(readFileSync(resolve(ws.outDir, "openapi.json"), "utf8")) }; })()); })();

test("R1: every write says true or false for irreversible, no read has the field, and the four steps the audit named are true", () => {
  for (const code of CODES) for (const a of load(code).actions) {
    if (a.read_write === "write") assert.equal(typeof a.irreversible, "boolean", `${code}.${a.id} needs irreversible`);
    else assert.equal(a.irreversible, undefined, `${code}.${a.id} is a read and must not have irreversible`);
  }
  for (const [code, id] of [["projexa", "make_change"], ["tambola", "erase_guest_data"], ["tambola", "cancel_game"], ["tambola", "reopen_game"]]) assert.equal(load(code).actions.find((a) => a.id === id).irreversible, true, `${code}.${id}`);
  assert.equal(load("dpdp").actions.find((a) => a.id === "edit_control").irreversible, false, "a DPDP small edit can be undone for 24 hours");
});

test("R1: destructiveHint in mcp-tools.json is true when the step moves money OR is irreversible, and false otherwise; openapi carries x-irreversible", () => {
  const { mcp, api } = hubJson(); const all = CODES.flatMap((c) => load(c).actions.map((a) => ({ ...a, code: c })));
  assert.equal(mcp.tools.length, all.length);
  for (const t of mcp.tools) {
    const a = all.find((x) => x.code === t["x-hub"].product && x.id === t["x-hub"].action);
    const want = a.money === "moves_money_or_credit" || a.irreversible === true;
    assert.equal(t.annotations.destructiveHint, want, `${t.name}`); assert.equal(isDestructive(a), want);
    if (a.read_write === "read") assert.equal(t.annotations.destructiveHint, false, `${t.name}: a read is never destructive`);
  }
  for (const n of ["projexa_make_change", "tambola_erase_guest_data", "tambola_cancel_game", "tambola_reopen_game"]) assert.equal(mcp.tools.find((t) => t.name === n).annotations.destructiveHint, true, n);
  const ops = Object.values(api.paths).flatMap((p) => Object.values(p)).filter((o) => o && o.operationId);
  assert.ok(ops.some((o) => o["x-irreversible"] === true) && ops.every((o) => typeof o["x-irreversible"] === "boolean"));
});

test("R1: THE GUARD. A card that says there is no undo while the hint is false fails the build; so does a missing flag, and a flag the card does not explain", () => {
  for (const code of CODES) for (const a of load(code).actions.filter((x) => x.read_write === "write")) {
    const says = Boolean(noUndoText(a));
    assert.equal(a.irreversible === true, says, `${code}.${a.id}: the card ${says ? "says" : "does not say"} that nothing can be undone, so irreversible must be ${says}`);
    assert.equal(isDestructive(a) === true, a.irreversible === true || a.money === "moves_money_or_credit");
  }
  const m = clone(load("projexa")); const mk = m.actions.find((a) => a.id === "make_change");
  mk.irreversible = false;
  assert.ok(problems(m).some((p) => /make_change: the card says the step has no undo .* irreversible is not true/.test(p)), "make_change with irreversible false must fail");
  delete mk.irreversible; assert.ok(problems(m).some((p) => /make_change: irreversible must be true or false/.test(p)), "a missing flag must fail");
  const t = clone(load("tambola")); const e = t.actions.find((a) => a.id === "erase_guest_data"); e.irreversible = false;
  assert.ok(problems(t).some((p) => /erase_guest_data: the card says the step has no undo/.test(p)));
  const d = clone(load("dpdp")); const ec = d.actions.find((a) => a.id === "edit_control"); ec.irreversible = true;
  assert.ok(problems(d).some((p) => /edit_control: irreversible is true, so the card must say so/.test(p)), "a true flag with no words in the card must fail");
  const r = clone(load("projexa")); r.actions.find((a) => a.id === "get_context").irreversible = false;
  assert.ok(problems(r).some((p) => /get_context: irreversible belongs to write steps only/.test(p)));
});

// ---------------------------------------------------------------- R2: the direct list is enforced by the build itself (no bun, no product folder)
import { checkDirectList, loadDirectFiles, directSplit, FORBIDDEN_DIRECT, listedDirect, DIRECT_LIST_RE } from "../src/projexa-direct.mjs";
import { BuildError } from "../src/build.mjs";

const plantDirect = (m, ids) => { // what the audit did by hand: put more functions in the choice list AND in the card sentence
  const mc = m.actions.find((a) => a.id === "make_change"); mc.inputs.properties.function.enum.push(...ids);
  for (const h of mc.card.how) if (DIRECT_LIST_RE.test(h.step)) h.step = h.step.replace(/(THE DIRECT LIST \([^)]*\): [a-z_, ]+)\./, (_, x) => `${x}, ${ids.join(", ")}.`);
  return m;
};

test("R2: the committed direct list, the committed copy of the product registry and the manifest agree (every build, no product folder needed)", () => {
  const files = loadDirectFiles(); assert.ok(files.snapshot && files.allowed, "both committed files exist");
  assert.equal(files.snapshot.functions.length, 144); assert.equal(files.snapshot.functions.filter((f) => f.kind === "write").length, 119); assert.equal(files.allowed.allowed.length, 40);
  assert.deepEqual(checkDirectList(load("projexa")), []);
  const { direct, ask } = directSplit(files.snapshot); assert.equal(direct.length, 40); assert.equal(ask.length, 79);
  const { card, choice } = listedDirect(load("projexa").actions.find((a) => a.id === "make_change"));
  assert.deepEqual([...card].sort(), [...files.allowed.allowed].sort()); assert.deepEqual([...choice].sort(), [...files.allowed.allowed].sort());
});

test("R2: THE AUDIT'S PLANT. Adding a progress claim and a delete to the card and the choice list is refused by the validator and by the build", () => {
  const ids = ["submit_progress_claim", "delete_meeting"]; const snap = loadDirectFiles().snapshot.functions.map((f) => f.id);
  for (const id of ids) assert.ok(snap.includes(id), `${id} is a real product function`);
  const m = plantDirect(clone(load("projexa")), ids);
  const p = problems(m); assert.ok(p.some((x) => /submit_progress_claim .*may never be on the direct list/.test(x)), p.join("\n")); assert.ok(p.some((x) => /delete_meeting .*may never be on the direct list/.test(x)));
  assert.ok(p.some((x) => /differs from tools\/projexa-direct-allowed\.json/.test(x)));
  const ws = workspace({ projexa: m }, { hub_mode: "on" });
  assert.throws(() => buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir }), (e) => e instanceof BuildError || /direct list/.test(String(e.message)));
});

test("R2: the same plant fails even when the allowed file is edited too (the hard floor and the registry copy still say no), and so does every kind of step the audit named", () => {
  const files = loadDirectFiles(); const snap = files.snapshot.functions.filter((f) => f.kind === "write").map((f) => f.id);
  const named = snap.filter((id) => /claim|change_order|timesheet|attendance|budget|vendor|^delete_|payment|invoice|payroll/.test(id)); assert.ok(named.length >= 15, `found ${named.length} such functions in the product`);
  for (const id of named) {
    const m = plantDirect(clone(load("projexa")), [id]); const edited = { snapshot: files.snapshot, allowed: { ...files.allowed, allowed: [...files.allowed.allowed, id] } };
    const p = checkDirectList(m, edited);
    assert.ok(p.some((x) => x.includes(id) && /may never be on the direct list|has not been read|no longer|not eligible|new and has not/.test(x)), `${id} must be refused even when the allowed file is edited: ${p.join(" | ")}`);
  }
  for (const id of named) assert.ok(!files.allowed.allowed.includes(id), `${id} is not on the committed list`);
  assert.ok(FORBIDDEN_DIRECT.test("submit_progress_claim") && FORBIDDEN_DIRECT.test("create_change_order") && FORBIDDEN_DIRECT.test("approve_timesheet") && FORBIDDEN_DIRECT.test("delete_meeting"));
  assert.ok(!files.allowed.allowed.some((id) => FORBIDDEN_DIRECT.test(id)));
});

test("R2: a change in the product's registry copy is reported until a person edits the allowed list (a new ordinary function, a function that became money-sensitive)", () => {
  const files = loadDirectFiles(); const snap = clone(files.snapshot);
  snap.functions.push({ id: "create_wiki_widget", kind: "write", link_level: 1, money_sensitive: false, module: "wiki", declared_params: ["title"] });
  let p = checkDirectList(load("projexa"), { snapshot: snap, allowed: files.allowed }); assert.ok(p.some((x) => /create_wiki_widget is new and has not been read by a person/.test(x)), p.join(" | "));
  const snap2 = clone(files.snapshot); snap2.functions.find((f) => f.id === "create_rfi").money_sensitive = true;
  p = checkDirectList(load("projexa"), { snapshot: snap2, allowed: files.allowed }); assert.ok(p.some((x) => /create_rfi is no longer eligible/.test(x)), p.join(" | "));
  assert.ok(checkDirectList(load("projexa"), { snapshot: null, allowed: files.allowed })[0].includes("projexa-registry.snapshot.json is missing"), "fails closed without the copy");
  assert.ok(checkDirectList(load("projexa"), { snapshot: files.snapshot, allowed: null })[0].includes("projexa-direct-allowed.json is missing"), "fails closed without the list");
});

test("R2: a planted edit gets through when the check is taken away (so the test above proves the check, not the data)", () => {
  const m = plantDirect(clone(load("projexa")), ["submit_progress_claim", "delete_meeting"]);
  // the old rules (schema + words) alone: nothing but the direct-list check complains
  const rest = problems(m).filter((x) => !/direct list|allowed|registry|projexa-direct|eligible/.test(x)); assert.deepEqual(rest, [], "only the direct-list check sees the plant");
});

// ---------------------------------------------------------------- R3, R4, R7: the owner-decision warning, the Level 0 wording, the link shape and the hide_personal note
test("R3: the make_change card is the most prominent warning: it opens the card, the steps, the first never, the machine description and the page summary; the owner decision is on the key card and in do_not", () => {
  const m = load("projexa"); const mc = m.actions.find((a) => a.id === "make_change");
  assert.match(mc.card.what, /^WARNING: THIS CHANGES THE PERSON'S REAL RECORDS AT ONCE\. THE PRODUCT HAS NO CONFIRMATION STEP AND NO UNDO/);
  assert.match(mc.card.how[0].step, /^WARNING: this step changes the person's real records at once/); assert.match(mc.card.how[1].step, /^Make sure you have the person's link/);
  assert.match(mc.card.must_never[0], /^NEVER USE THIS STEP FOR ANYTHING BUT THE DIRECT LIST.*claims, change orders, budgets, timesheets and deletes at once, with no confirmation and no undo; this card forbids it/);
  assert.match(mc.card.why, /Claims, change orders and budgets can be changed by this product at once; this card forbids it\./);
  for (const a of m.actions) if (a.id !== "make_change") assert.doesNotMatch(a.card.what, /^WARNING/, `${a.id}: only make_change opens with a warning`);
  const t = hubJson().mcp.tools.find((x) => x.name === "projexa_make_change"); assert.match(t.description.replace(/^NOT DEPLOYED. /, "").slice(0, 80), /^WARNING: THIS CHANGES THE PERSON'S REAL RECORDS AT ONCE/); assert.equal(t.annotations.destructiveHint, true);
  assert.match(m.summary, /^WARNING: the product itself lets a Level 1 link change anything at once, with no undo; this Hub can only advise\./);
  const l1 = m.keys.find((k) => k.prefix === "level1"); assert.match(l1.who, /WARNING FOR THE PERSON WHO MAKES THE LINK: PROJEXA itself lets a Level 1 link \(the kind a connector gets by default\) apply ANY change at once/);
  assert.match(l1.who, /choose only the functions you want the AI to use/);
  assert.ok(m.do_not.some((d) => /choose only the functions they want you to use: a link with every function lets an AI change claims, change orders, timesheets and deletes at once/.test(d)));
  assert.ok(m.do_not.some((d) => /WARNING FOR THE PERSON WHO MAKES THE LINK/.test(d)));
  assert.equal(mc.money, "none", "the product is not changed and the money flag stays as reviewed: the warning is in the words");
});

test("R4: make_change no longer says a Level 0 link is simply refused: the product records a draft and gives a confirm link, and the card says to hand it to the person and wait", () => {
  const mc = load("projexa").actions.find((a) => a.id === "make_change");
  const notTxt = mc.card.when_not[0]; assert.match(notTxt, /records a draft and gives a confirm link \(confirm_url\)/); assert.match(notTxt, /done only after they confirm/); assert.doesNotMatch(notTxt, /: it is refused\./);
  const w403 = mc.card.if_wrong.find((w) => w.code === "403").do; assert.match(w403, /LEVEL_NOT_ALLOWED or WRITES_NOT_ENABLED/); assert.match(w403, /records a draft and gives a confirm link \(confirm_url\)/); assert.match(w403, /done only after they confirm/);
});

test("R7: the link is described as pxa_ plus 64 hexadecimal characters; the read cards name hide_personal and money_visible; the stale key description is fixed", () => {
  const m = load("projexa");
  for (const a of m.actions) { const link = a.card.how.find((h) => /the person's link/.test(h.step)); assert.ok(link, a.id); assert.match(link.step, /pxa_ followed by 64 hexadecimal characters \(the letters a to f and the digits 0 to 9\)/); assert.doesNotMatch(link.step, /64 letters and digits/); }
  for (const id of ["get_context", "list_records", "get_record", "search", "fetch", "run_read_function"]) assert.ok(m.actions.find((a) => a.id === id).card.must_never.some((t) => /hide_personal/.test(t) && /money_visible/.test(t) && /other people's contact details/.test(t)), id);
  assert.match(hubJson().api.components.securitySchemes.bearer.description, /link products \(DPDP, PROJEXA\) use the person's own long link in the address/);
});

// ---------------------------------------------------------------- R6: the cited commit
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { checkFactEvidence } from "../src/facts.mjs";
test("R6: the fact line no longer says the direct path warns about deletes; its limits say the no-undo claim is a search, not a proof", () => {
  const m = load("projexa"); const f = m.facts.find((x) => x.id === "direct_changes_not_undone");
  assert.doesNotMatch(f.line, /its own screens say a delete cannot be undone from there/); assert.match(f.line, /the page where a person confirms a change warns that a delete cannot be undone\.$/);
  assert.match(f.limits, /second is the warning on the person's confirm page, not on the direct path/); assert.match(f.limits, /search of the code for undo, revert and rollback that found none/); assert.match(f.limits, /a search is not a proof/);
});
test("R6: the manifest says exactly which branch and commit it was read from, whether that is on main, and which commit the facts cite and why", () => {
  const m = load("projexa"); const n = m.source.notes;
  assert.match(m.source.branch, /\S/); assert.match(m.source.commit, /^[0-9a-f]{12}$/);
  assert.match(n, /WHICH COMMIT: the Hub read the product folder on branch \S+ at [0-9a-f]{12}, which is (on main|NOT on main \(that branch is not merged\))\./);
  assert.match(n, /The facts cite (the main commit [0-9a-f]{12}, because the files that carry their proof are identical there|the branch commit [0-9a-f]{12}, because the files that carry their proof differ on main or main was not found)\./);
  const cited = new Set(m.facts.flatMap((f) => f.evidence.map((e) => e.commit))); assert.equal(cited.size, 1, "one commit is cited");
  const [c] = [...cited]; assert.ok(n.includes(c), "the notes name the commit the facts cite");
  if (/main commit/.test(n)) assert.match(n, /On main \([0-9a-f]{12}, as last fetched on this computer\)/);
});
test("R6: a commit cited as 'on main' really is an ancestor of origin/main in the product repository (skipped loudly when the product folder is not on this computer)", { skip: existsSync("C:/ct/ct/.git") ? false : "SKIPPED, NOT PROVEN: the compliance-tracker folder is not on this computer" }, () => {
  const m = load("projexa"); const [c] = new Set(m.facts.flatMap((f) => f.evidence.map((e) => e.commit)));
  if (!/the main commit/.test(m.source.notes)) return; // the notes say the branch commit is cited: nothing to prove here
  execFileSync("git", ["-C", "C:/ct/ct", "merge-base", "--is-ancestor", c, "origin/main"]); // throws when the commit is not on main
  for (const f of m.facts) assert.deepEqual(checkFactEvidence(f), [], f.id);
});
