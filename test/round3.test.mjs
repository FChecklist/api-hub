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
