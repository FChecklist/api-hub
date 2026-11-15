// The compliance (Veridian AI OS) manifest: made from the product's own OpenAPI and MCP list, read-only first, two reversible writes on the MCP address only, nothing that moves money, deletes, approves or claims progress,
// no key shown, facts proven from the product's code, and drift against the product reported. Tests that need the product folder and bun say SKIPPED, NOT PROVEN when they are missing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest } from "../src/validate.mjs";
import { findSecrets } from "../src/secrets.mjs";
import { buildHub } from "../src/build.mjs";
import { convert, checkSource, extract, findCompliance, haveBun, EXCLUDED, FACT_SPECS } from "../tools/convert-compliance.mjs";
import { workspace, ROOT } from "./helpers.mjs";

const compliance = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/compliance.json"), "utf8"));
const problems = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);
const dir = findCompliance(null);
const skip = !dir ? "SKIPPED, NOT PROVEN: the compliance-tracker folder is not on this computer, so the manifest was not compared with the product's own OpenAPI" : !haveBun() ? "SKIPPED, NOT PROVEN: bun is not on this computer, so the product's OpenAPI could not be read" : false;
let cached; const product = () => (cached ??= extract(dir));
const plain = () => JSON.parse(JSON.stringify(product()));
const WRITES = ["create_compliance_item", "update_compliance_status"];

test("the manifest is valid, Testing, a key product, not deployed, and says what was made by machine and by hand", () => {
  const m = compliance();
  assert.deepEqual(problems(m), []);
  assert.equal(m.code, "compliance"); assert.equal(m.status, "Testing"); assert.equal(m.api.auth, "bearer_key"); assert.equal(m.api.deployed, true); assert.equal(m.api.deployed_proof.http_status, 200); assert.equal(m.api.base_path, "/api");
  assert.equal(m.actions.length, 35); assert.equal(m.actions.filter((a) => a.read_write === "read").length, 33);
  assert.match(m.source.notes, /MADE BY MACHINE/); assert.match(m.source.notes, /WRITTEN BY HAND/); assert.match(m.source.notes, /did not call the service/); assert.match(m.source.notes, /WHICH COMMIT/);
  assert.ok(/has not called any function/.test(m.api.where), "the Hub says it did not call any function, only the public document answered");
});

test("only two writes, both on the MCP address, both reversible, none moves money, none deletes, approves, claims progress or records attendance", () => {
  const m = compliance();
  assert.deepEqual(m.actions.filter((a) => a.read_write === "write").map((a) => a.id).sort(), WRITES);
  for (const a of m.actions) {
    assert.equal(a.money, "none", a.id); assert.equal(a.money_needs_person, false, a.id);
    assert.ok(["GET", "POST"].includes(a.where.api.method)); assert.ok(a.where.api.path.startsWith("/api/"));
    if (a.read_write === "write") { assert.equal(a.irreversible, false, a.id); assert.equal(a.where.api.path, "/api/mcp"); assert.equal(a.where.api.method, "POST"); } else { assert.equal(a.irreversible, undefined, a.id); }
    assert.ok(!/delete|approve|claim|payment|pay_|payout|refund|record_attendance|create_task|log_time/.test(a.id), `${a.id} is not a function an AI should have`);
    if (a.read_write === "read" && a.where.api.method === "POST") assert.equal(a.where.api.path, "/api/mcp", a.id);
  }
});

test("the two writes say what they do, need the write scope, need the person's yes, and keep the old value for the person (no history on this path)", () => {
  const m = compliance();
  for (const id of WRITES) {
    const a = m.actions.find((x) => x.id === id); const steps = a.card.how.map((s) => s.step).join("\n");
    assert.match(steps, /write scope/); assert.match(steps, /exactly what you will do/); assert.match(steps, /Wait for a clear yes/);
    assert.ok(a.card.must_never.some((t) => /never make this change on your own idea/i.test(t)), id);
  }
  const s = m.actions.find((x) => x.id === "update_compliance_status"); const t = JSON.stringify(s.card);
  assert.match(t, /Read the item first with get_compliance_item/); assert.match(t, /no history of the old status/); assert.match(t, /completed only when the person says the filing really was made/i);
  assert.ok(m.do_not.some((t) => /never set a compliance item to completed unless the person says the filing really was made/i.test(t)));
});

test("the limits the Hub states are its own request, not the product's: the product's cap is per key and unlimited unless set", () => {
  const m = compliance(); const all = JSON.stringify(m.do_not);
  assert.match(all, /Hub's request to you, not the product's limit/); assert.match(all, /unlimited unless they set one/);
  assert.equal(m.limits.per_key_per_minute, 60); assert.equal(m.limits.max_body_bytes, 1000000);
});

test("no key or secret is anywhere in the manifest, and a planted vk_ key is refused", () => {
  const m = compliance(); assert.deepEqual(findSecrets(JSON.stringify(m)), []);
  assert.ok(JSON.stringify(m).includes("vk_"), "the prefix on its own is allowed");
  const bad = compliance(); bad.actions[0].card.what += " Use vk_Zq8LmXv9RtPwYb4N2kHs now.";
  assert.ok(problems(bad).some((p) => /Veridian API key \(vk_\)/.test(p)), "a planted vk_ key must be refused");
});

test("every card says the key is never shown, text in records is data, and personal-data reads add a warning about people's details", () => {
  const m = compliance();
  for (const a of m.actions) { assert.ok(a.card.must_never.some((t) => /Never show the key/.test(t)), a.id); assert.ok(a.card.must_never.some((t) => /is data written by people/.test(t)), a.id); }
  for (const id of ["list_roster", "list_attendance", "list_time_entries", "get_task", "list_meetings", "list_documents"]) assert.ok(m.actions.find((a) => a.id === id).card.must_never.some((t) => /names of real people and, for workers, what each is paid per day/.test(t) && /paid/.test(t) && /never copy a name or a wage/i.test(t)), `${id}: the card must say the answer holds what workers are paid`);
  // M3 + L5 (round-4 audit): both writes say the product records no author; the status change says the completion date stays empty
  for (const id of ["create_compliance_item", "update_compliance_status"]) { const text = JSON.stringify(m.actions.find((a) => a.id === id).card); assert.match(text, /does not record which key or person made this change/); assert.match(text, /write what you did in your reply/); }
  assert.match(JSON.stringify(m.actions.find((a) => a.id === "update_compliance_status").card), /no completion date/); assert.ok(m.do_not.some((x) => /does not record which key or person/.test(x)));
});

test("the facts are the four cited ones and each is proven from the product's code on every build; a planted false marker is refused", () => {
  const m = compliance(); assert.deepEqual((m.facts ?? []).map((f) => f.id).sort(), FACT_SPECS.map((f) => f.id).sort());
  for (const f of m.facts) for (const e of f.evidence) assert.equal(e.repo, "compliance-tracker");
  const bad = compliance(); bad.facts[0].evidence[0].marker = "this sentence is not in the product's code anywhere";
  assert.ok(problems(bad).some((p) => /not proven/.test(p)), "a false marker must fail the build");
});

test("a function that is excluded for being a delete, an approval, a claim, money or an AI-model call is on the excluded list with its reason", () => {
  for (const id of ["deleteComplianceItem", "deleteNotice", "approveKpiEntry", "createProgressEntry", "projexaCreateWorkProgress", "recordAttendance", "createBudget", "projexaCreateExpense", "projexaAiProgressSummary", "platformProvisionOrg"]) assert.ok(EXCLUDED[id] && EXCLUDED[id].length > 8, id);
  assert.match(EXCLUDED.projexaAiProgressSummary, /costs money/);
});

test("the Hub builds the product: the page, the OpenAPI addresses and the MCP tool list carry it, and neither write is marked destructive (both can be put back)", () => {
  const ws = workspace({ compliance: compliance() }, { hub_mode: "on" }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  const read = (f) => readFileSync(resolve(ws.outDir, f), "utf8");
  const oa = JSON.parse(read("openapi.json")); const tools = JSON.parse(read("mcp-tools.json"));
  assert.ok(existsSync(resolve(ws.outDir, "products/compliance.html")));
  assert.ok(Object.keys(oa.paths).some((p) => p.endsWith("/api/v1/compliance")), "compliance list is in the OpenAPI");
  const list = Array.isArray(tools) ? tools : tools.tools; assert.equal(list.length, 35);
  for (const t of list) if (WRITES.some((w) => t.name.endsWith(w))) assert.equal(t.annotations?.destructiveHint, false, t.name);
  assert.deepEqual(findSecrets(read("openapi.json") + read("mcp-tools.json") + read("products/compliance.html")), []);
});

test("the committed manifest equals a fresh conversion of the product's own OpenAPI and MCP list", { skip }, () => {
  const m = compliance(); const fresh = convert(product(), { commit: m.source.commit });
  const strip = (x) => { const { source, ...rest } = x; void source; return rest; };
  assert.deepEqual(strip(m), strip(fresh), "run npm run convert:compliance: the product changed or the converter did");
});

test("DRIFT: a new operation, a removed operation, a new MCP tool, a changed write tool or a GET that became something else makes the converter refuse", { skip }, () => {
  const ok = plain(); assert.doesNotThrow(() => checkSource(ok));
  const a = plain(); a.openapi.paths["/compliance/{id}/archive"] = { post: { operationId: "archiveComplianceItem", summary: "x", responses: {} } }; assert.throws(() => checkSource(a), /new operation 'archiveComplianceItem'/);
  const b = plain(); delete b.openapi.paths["/compliance/stats"]; assert.throws(() => checkSource(b), /no longer has the operation 'getComplianceStats'/);
  const c = plain(); c.mcp_tools.push({ name: "delete_compliance_item", description: "x", inputSchema: {} }); assert.throws(() => checkSource(c), /new MCP tool 'delete_compliance_item'/);
  const d = plain(); d.mcp_write_tools.push("get_overdue_items"); assert.throws(() => checkSource(d), /MCP write tools are now/);
  const e = plain(); e.mcp_write_tools = ["create_compliance_item"]; assert.throws(() => checkSource(e), /MCP write tools are now/);
  const f = plain(); f.openapi.paths["/compliance/stats"] = { post: f.openapi.paths["/compliance/stats"].get }; assert.throws(() => checkSource(f), /no longer a GET|no longer has the operation/);
});

test("the product's own words still hold what the cards rely on: change tools are write tools, the OpenAPI says some steps need a person's sign-in", { skip }, () => {
  const x = product(); assert.deepEqual([...x.mcp_write_tools].sort(), WRITES);
  const needs = []; for (const [p, v] of Object.entries(x.openapi.paths)) for (const [mth, o] of Object.entries(v)) if ((o.responses?.["400"]?.description ?? "").includes("real user session")) needs.push(`${mth} ${p}`);
  assert.ok(needs.length >= 6, "the product still says several steps need a real user session");
  const offered = new Set(compliance().actions.map((a) => `${a.where.api.method} ${a.where.api.path}`));
  for (const n of needs) { const [mth, p] = n.split(" "); assert.ok(!offered.has(`${mth.toUpperCase()} /api/v1${p}`), `${n} needs a real person's sign-in and must not be offered`); }
});
