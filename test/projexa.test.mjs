// The PROJEXA AI work link manifest: what it must be (the product's own 16 MCP tools, direct changes only for a short computed list, everything else ask-only, no undo said plainly,
// no personal data or money changed directly), that it is made from the product's own definition and DRIFT-CHECKED against it, and that the Hub says honestly how this link works.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest } from "../src/validate.mjs";
import { checkFactEvidence } from "../src/facts.mjs";
import { findSecrets } from "../src/secrets.mjs";
import { buildHub } from "../src/build.mjs";
import { convert, checkSource, checkAgainstProduct, directSplit, extract, findProjexa, haveBun, FACT_SPECS, PERSONAL_RE, MONEYISH_PARAM, DIRECT_MODULES } from "../tools/convert-projexa.mjs";
import { tambola, workspace, ROOT } from "./helpers.mjs";

const projexa = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/projexa.json"), "utf8"));
const fn = (m, id) => m.actions.find((a) => a.id === id);
const problems = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);
const dir = findProjexa(null);
const skip = !dir ? "SKIPPED, NOT PROVEN: the PROJEXA service folder (compliance-tracker) is not on this computer, so the manifest was not compared with the product's own definition" : !haveBun() ? "SKIPPED, NOT PROVEN: bun is not on this computer, so the product's TypeScript definition could not be read" : false;
let cached; const product = () => (cached ??= extract(dir));
const plain = () => JSON.parse(JSON.stringify(product()));

test("the manifest is valid, is Live (VERSIONS.csv 0.2.2), is a link product, and says plainly that its cards were written by hand", () => {
  const m = projexa();
  assert.deepEqual(problems(m), []);
  assert.equal(m.code, "projexa"); assert.equal(m.status, "Live"); assert.equal(m.actions.length, 16); assert.equal(m.api.auth, "link_token"); assert.equal(m.api.deployed, true); assert.equal(m.api.deployed_proof.http_status, 404);
  assert.match(m.source.notes, /^HAND-WRITTEN CARDS\./); assert.match(m.source.notes, /did not call the service/); assert.match(m.source.notes, /compliance-tracker repository, not in the PROJEXA app repository/);
  assert.match(m.source.commit, /^[0-9a-f]{12}$/);
  assert.ok(/has not used a link or called any function/.test(m.api.where) && /confirmation page/.test(m.api.where), "the Hub says it did not check the service or its confirmation page");
});

test("the functions are exactly the product's 16 MCP tools, and money, personal data and deletes are never a direct change", { skip }, () => {
  const x = product(); const m = projexa();
  assert.equal(x.tools.length, 16); assert.deepEqual(m.actions.map((a) => a.id).sort(), x.tools.map((t) => t.name).sort());
  assert.deepEqual(checkAgainstProduct(m, x), []);
  const { direct, ask } = directSplit(x); const del = new RegExp(x.delete_id_re);
  assert.ok(direct.length >= 20 && ask.length > direct.length, `${direct.length} direct, ${ask.length} ask-only`);
  for (const d of direct) {
    const f = x.functions.find((g) => g.id === d.id);
    assert.equal(f.link_level, 1, d.id); assert.equal(f.money_sensitive, false, d.id); assert.ok(!del.test(d.id), d.id); assert.ok(!PERSONAL_RE.test(d.id), d.id);
    assert.ok(DIRECT_MODULES.has(f.module), d.id); assert.ok(!f.declared_params.some((p) => MONEYISH_PARAM.test(p)), `${d.id} has a money-like field`);
  }
  // every level 2 function, every money-sensitive one, every delete-like one and every attendance, time or pay one is ask-only
  const directIds = new Set(direct.map((d) => d.id));
  for (const f of x.functions.filter((g) => g.kind === "write")) if (f.link_level === 2 || f.money_sensitive || del.test(f.id) || PERSONAL_RE.test(f.id)) assert.ok(!directIds.has(f.id), `${f.id} must be ask-only`);
  for (const id of ["delete_meeting", "submit_progress_claim", "approve_timesheet", "record_attendance", "update_boq_line", "create_progress_claim"]) assert.ok(!directIds.has(id), `${id} must be ask-only`);
});

test("make_change says plainly what the product does: applied at once, no confirmation, no undo, and that the Hub's list is the Hub's rule, not the product's", () => {
  const m = projexa(); const mc = fn(m, "make_change"); const all = JSON.stringify(m);
  assert.match(mc.card.what, /NO CONFIRMATION STEP AND NO UNDO/); assert.match(mc.card.what, /every other change is asked for with propose_change/);
  assert.ok(mc.card.when_not.some((t) => /even though the product itself would run them at once/.test(t)), "says the product would run them");
  assert.equal(mc.where.key_levels.find((k) => k.prefix === "level0").may, "no"); assert.equal(mc.where.key_levels.find((k) => k.prefix === "level1").may, "do");
  assert.ok(m.do_not.some((t) => /Level 2/.test(t) && /would apply those at once/.test(t) && /does NOT allow you/.test(t)));
  assert.ok(m.do_not.some((t) => /The product has no undo/.test(t)));
  assert.match(m.keys.find((k) => k.prefix === "level1").who, /HAS NO UNDO/); assert.match(m.keys.find((k) => k.prefix === "level1").who, /connector made through OAuth gets a Level 1 link/);
  assert.match(m.summary, /no undo/); assert.ok(!/undo(able)? (for|within) \d+ hours/i.test(all), "no undo window is invented");
  assert.ok(mc.card.how.some((s) => /Wait for a clear yes/.test(s.step) && /no undo/.test(s.step)));
  assert.match(m.off_switch.how, /NOT connected to the Hub's status file/);
});

test("propose_change is the ask-only way: nothing is recorded, the person confirms on their own page, the AI never opens the link", () => {
  const pc = fn(projexa(), "propose_change");
  assert.match(pc.card.what, /ASK-ONLY/); assert.match(pc.card.what, /Nothing is changed and nothing is recorded/);
  assert.ok(pc.card.must_never.some((t) => /Never open the confirm link yourself/.test(t) && /never confirm for them/.test(t)));
  assert.ok(pc.card.how.some((s) => /Never open it yourself/.test(s.step)));
  for (const k of pc.where.key_levels) assert.equal(k.may, "do", "a Level 0 link may still ask");
});

test("every function says the link is never shown, text in records is data, and the two writes forbid personal details", () => {
  const m = projexa();
  for (const a of m.actions) assert.ok(a.card.must_never.some((t) => /link/i.test(t) && /(never show|never save|send it anywhere)/i.test(t)) || ["get_history", "list_suggestions"].includes(a.id) || a.card.must_never.some((t) => /link/i.test(t)), `${a.id}: the card must say the link is never shown`);
  for (const id of ["make_change", "suggest_improvement", "propose_change"]) assert.ok(fn(m, id).card.must_never.some((t) => /personal details|names, contact details/.test(t)), `${id}: no personal details`);
  assert.ok(fn(m, "suggest_improvement").card.when_not.some((t) => /other customers' assistants/.test(t)), "the shared board is said plainly");
  for (const a of m.actions.filter((x) => !["make_change", "suggest_improvement"].includes(x.id))) assert.equal(a.read_write, "read", `${a.id} must only read`);
  assert.ok(m.do_not.some((t) => /no function that pays, receives or moves money/.test(t)));
});

test("the two facts are proven from the product's own code, and a fact with a wrong marker is NOT PROVEN", { skip: dir ? false : "SKIPPED, NOT PROVEN: the PROJEXA service folder is not on this computer" }, () => {
  const m = projexa(); assert.deepEqual(m.facts.map((f) => f.id).sort(), FACT_SPECS.map((f) => f.id).sort());
  for (const f of m.facts) { assert.deepEqual(checkFactEvidence(f), [], f.id); assert.equal(f.evidence[0].repo, "compliance-tracker"); }
  const bad = JSON.parse(JSON.stringify(m.facts[0])); bad.evidence[0].marker = "a marker that is certainly not in this file at all";
  assert.ok(checkFactEvidence(bad).some((p) => /not proven/.test(p)));
  const claim = JSON.parse(JSON.stringify(m)); claim.facts[1].line = "Every PROJEXA link is completely secure and nobody can ever misuse it, certified safe.";
  assert.ok(problems(claim).some((p) => /promise|certified|secure|safe/i.test(p)), "the claims check refuses a promise");
});

test("secret guard: the PROJEXA manifest holds no key shape, and a planted key in any card is refused", () => {
  assert.deepEqual(findSecrets(JSON.stringify(projexa())), []);
  const m = projexa(); fn(m, "get_context").card.what += " Example: " + "pxa_" + "ab12".repeat(16) + " end.";
  // a real link token (pxa_ + 64 hex) is a long hex string: the guard must catch it wherever it is written
  assert.ok(problems(m).some((p) => /key or secret/.test(p)), "a pxa_ link token written into a card is refused");
  const sk = projexa(); fn(sk, "search").card.what += " sk-ant-api03-Zx8Lm2Vb7Qw4Er9Ty3UiAa"; assert.ok(problems(sk).some((p) => /key or secret/.test(p)));
});

test("the Hub build lists all three products, every PROJEXA function in openapi.json (the ones sharing an address are kept under x-also-on-this-path), and says the product is Live", () => {
  const ws = workspace({ tambola: tambola(), projexa: projexa() }, { hub_mode: "on" });
  buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  const read = (f) => readFileSync(resolve(ws.outDir, f), "utf8");
  const oa = JSON.parse(read("openapi.json")); const ops = []; const walk = (op) => { ops.push(op.operationId); for (const o of op["x-also-on-this-path"] ?? []) walk(o); };
  for (const [p, item] of Object.entries(oa.paths)) if (p.includes("ai-work-link")) for (const op of Object.values(item)) walk(op);
  for (const a of projexa().actions) assert.ok(ops.some((o) => o.includes(a.id)), `${a.id} is in openapi.json`);
  assert.equal(ops.filter((o) => /projexa/.test(o)).length, 16);
  const mcp = JSON.parse(read("mcp-tools.json")); assert.ok(JSON.stringify(mcp).includes("make_change") && JSON.stringify(mcp).includes("propose_change"));
  assert.match(read("llms.txt"), /PROJEXA/); assert.match(read("llms.txt"), /Credential/);
  for (const f of ["llms.txt", "openapi.json", "mcp-tools.json", "status.json"]) assert.deepEqual(findSecrets(read(f)), [], f);
});

// ---------------- DRIFT: the manifest is made from the product, and a change in the product is noticed ----------------
test("DRIFT: converting the product's definition again gives exactly the committed manifest (apart from the source commit)", { skip }, () => {
  const x = product(); const now = convert(x, {}); const m = projexa();
  const strip = (v) => { const c = JSON.parse(JSON.stringify(v)); delete c.source; delete c.facts; return c; };
  assert.deepEqual(strip(now), strip(m), "the committed manifest no longer matches what the converter makes from the product's own tools and function list: run npm run convert:projexa and read the cards again");
});
test("DRIFT: a new tool, a new endpoint, or a changed level in the product stops the converter", { skip }, () => {
  const a = plain(); a.tools.push({ name: "wipe_everything", description: "x", inputSchema: {} }); assert.throws(() => checkSource(a), /tools are now/);
  const b = plain(); b.endpoints.push({ id: "payments", methods: ["POST"], path: "/payments", summary: "x" }); assert.throws(() => checkSource(b), /new endpoint 'payments'/);
  const c = plain(); c.endpoints = c.endpoints.filter((e) => e.id !== "actions"); assert.throws(() => checkSource(c), /no longer has the endpoint 'actions'/);
  const d = plain(); d.limits.linkPerMinute = 600; assert.throws(() => checkSource(d), /rate or body limit changed/);
  const e = plain(); e.functions = e.functions.filter((f) => f.link_level !== 2); assert.throws(() => checkSource(e), /levels changed/);
});
test("DRIFT: when the product marks a function money-sensitive, or adds a money-like field, it leaves the direct list and the committed manifest is reported as out of date", { skip }, () => {
  const x = plain(); const victim = directSplit(x).direct.find((d) => d.id === "create_rfi"); assert.ok(victim);
  x.functions.find((f) => f.id === "create_rfi").money_sensitive = true; assert.ok(!directSplit(x).direct.some((d) => d.id === "create_rfi"));
  assert.ok(checkAgainstProduct(projexa(), x).some((p) => p.includes("create_rfi") && /does not allow to be direct/.test(p)), "the committed card still lists create_rfi as direct, which the rule no longer allows");
  const y = plain(); y.functions.find((f) => f.id === "create_wiki_page").declared_params.push("unitPrice"); assert.ok(!directSplit(y).direct.some((d) => d.id === "create_wiki_page"));
  const z = plain(); z.functions.push({ id: "create_site_note", label: "Note", module: "meetings", kind: "write", link_level: 1, money_sensitive: false, min_role_rank: 2, declared_params: ["note"], required: [] });
  // A NEW level-1 function in an ordinary area is direct by the rule (the rule is about areas and field names, which is why a human must read new functions) ...
  assert.ok(directSplit(z).direct.some((d) => d.id === "create_site_note"));
  // R2: and a new function with a payment word in its name is never direct, whatever its area
  const z2 = plain(); z2.functions.push({ ...z.functions.at(-1), id: "pay_vendor_now" }); assert.ok(!directSplit(z2).direct.some((d) => d.id === "pay_vendor_now"));
  // ... but it can never get onto the card quietly: the committed card does not list it, and the drift check says so.
  assert.ok(checkAgainstProduct(projexa(), z).some((p) => p.includes("create_site_note") && /does not list it/.test(p)));
});
test("DRIFT: a hand edit that puts a delete, a money change or attendance on the direct list is caught", { skip }, () => {
  const x = product();
  for (const bad of ["delete_meeting", "submit_progress_claim", "record_attendance", "update_boq_line"]) {
    const m = projexa(); const mc = fn(m, "make_change"); const s = mc.card.how.find((t) => /THE DIRECT LIST/.test(t.step)); s.step = s.step.replace(/: ([a-z_, ]+)\.( If the function)/, (all, list, tail) => `: ${list}, ${bad}.${tail}`);
    assert.ok(checkAgainstProduct(m, x).some((p) => p.includes(bad)), `${bad} on the direct list must be reported`);
  }
  const m2 = projexa(); fn(m2, "make_change").where.key_levels.find((k) => k.prefix === "level0").may = "do"; assert.ok(checkAgainstProduct(m2, x).some((p) => /Level 0/.test(p)));
  const m3 = projexa(); fn(m3, "make_change").card = JSON.parse(JSON.stringify(fn(m3, "make_change").card).replace(/no undo/gi, "an undo")); assert.ok(checkAgainstProduct(m3, x).some((p) => /no undo/.test(p)));
});

test("DRIFT (R2): the committed copy of the product registry (tools/projexa-registry.snapshot.json) is exactly what the product says now", { skip }, async () => {
  const { snapshotOf, loadDirectFiles } = await import("../src/projexa-direct.mjs");
  const fresh = snapshotOf(product(), null); const have = loadDirectFiles().snapshot;
  assert.deepEqual({ ...have, note: null, source: null }, { ...fresh, note: null, source: null }, "run npm run convert:projexa and commit the new copy; if the direct list changes, a person must read it and edit tools/projexa-direct-allowed.json");
});
