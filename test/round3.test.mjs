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
