// The Veridian DPDP AI link manifest: what it must be (drafts and small undoable edits only, no money, no personal data without a reason, the link never shown),
// that it is made from the product's own API definition, and that the Hub says honestly how a link credential works.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest } from "../src/validate.mjs";
import { buildHub } from "../src/build.mjs";
import { convert, checkSource, findDpdp, loadDefinition, EXCLUDED } from "../tools/convert-dpdp.mjs";
import { tambola, workspace, ROOT } from "./helpers.mjs";

const dpdp = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/dpdp.json"), "utf8"));
const fn = (m, id) => m.actions.find((a) => a.id === id);
const problems = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);
const dir = findDpdp(null);
const skip = dir ? false : "SKIPPED, NOT PROVEN: the DPDP product folder is not on this computer, so the manifest was not compared with the product's own API definition";
/** The product's definition as a plain object, so a test can change it. */
const plain = async () => { const ns = await loadDefinition(dir); return JSON.parse(JSON.stringify({ ...ns })); };

test("the manifest is valid, is Live (VERSIONS.csv 0.2.2), and says plainly that its cards were written by hand", () => {
  const m = dpdp();
  assert.deepEqual(problems(m), []);
  assert.equal(m.code, "dpdp"); assert.equal(m.status, "Live"); assert.equal(m.actions.length, 12);
  assert.match(m.source.notes, /^HAND-WRITTEN CARDS\./); assert.match(m.source.notes, /api-definition\.ts/); assert.match(m.source.notes, /did not call the service/);
  assert.match(m.source.commit, /^[0-9a-f]{12}$/);
});

test("no function involves money, and the product says so", () => {
  const m = dpdp();
  for (const a of m.actions) { assert.equal(a.money, "none", a.id); assert.equal(a.money_needs_person, false, a.id); assert.equal(a.money_reviewed, undefined, `${a.id}: no money word should need a review here`); }
  assert.ok(m.do_not.some((t) => /no function that moves money or credit/.test(t)));
});

test("small edits are exactly the four undoable ones; every legal-weight verb is a draft only", () => {
  const m = dpdp(); const edit = fn(m, "edit_control"); const draft = fn(m, "draft_change");
  assert.deepEqual(edit.inputs.properties.verb.enum, ["NOTE", "SET_DUE", "ASSIGN", "MARK_NA"]);
  for (const v of ["MARK_DONE", "OWNER_CONFIRM", "MANAGER_CHECK", "PARTNER_SIGN", "DELETE", "ADD_PERSON", "REMOVE_PERSON", "CHANGE_SIGNER", "PUBLISH", "EXPORT_PERSONAL_DATA"]) {
    assert.ok(!edit.inputs.properties.verb.enum.includes(v), `${v} must not be a direct edit`);
    assert.ok(draft.inputs.properties.verb.enum.includes(v), `${v} must be a draft`);
  }
  assert.match(edit.card.what, /undone for 24 hours/); assert.match(edit.card.what, /Level 1/);
  assert.ok(edit.card.when_not.some((t) => /legal-weight steps/.test(t) && /drafts only/.test(t)));
  assert.match(draft.card.what, /NOTHING is changed/); assert.match(draft.card.what, /cannot confirm for them/);
  assert.ok(draft.card.must_never.some((t) => /Never open the confirmation link/.test(t) && /never confirm for them/.test(t)));
  assert.equal(edit.where.key_levels.find((k) => k.prefix === "level0").may, "no", "a read-only link cannot make a direct edit");
  assert.equal(draft.where.key_levels.find((k) => k.prefix === "level0").may, "do", "a read-only link may still ask for a draft");
  for (const a of m.actions.filter((x) => x.id !== "edit_control" && x.id !== "draft_change")) assert.equal(a.read_write, "read", `${a.id} must only read`);
  assert.ok(m.do_not.some((t) => /can only be drafts: only the person confirms them/.test(t)));
  assert.ok(m.do_not.some((t) => /Four small edits are allowed directly/.test(t) && /not applicable/.test(t) && /real decisions/.test(t)), "the headline must say plainly that two of the four small edits can matter legally");
  assert.match(edit.card.what, /real decisions about the person's compliance work/);
  assert.ok(!JSON.stringify(m).includes("Anything with legal weight") && !JSON.stringify(m).includes("everything with legal weight"), "no overstated headline");
});

test("personal data: the link is never shown, no personal details go into free text, and the shared idea pool is not offered", () => {
  const m = dpdp();
  for (const a of m.actions) assert.ok(a.card.must_never.some((t) => /link/i.test(t) && /(never show|never save|send it anywhere)/i.test(t)) || a.id === "get_law", `${a.id}: the card must say the link is never shown`);
  for (const a of m.actions.filter((x) => x.read_write === "write")) {
    assert.ok(a.card.must_never.some((t) => /name, email, phone number, PAN or Aadhaar/.test(t)), `${a.id}: must say no personal details`);
    assert.equal(a.inputs.properties.value.free_text, true); assert.equal(a.inputs.properties.value.no_links, true);
  }
  assert.ok(m.do_not.some((t) => /Never put personal data/.test(t)));
  assert.ok(!m.actions.some((a) => /suggest/.test(a.id) || /suggestions/.test(a.where.api.path)), "the shared pool is deliberately not offered");
  assert.ok(!m.actions.some((a) => /snapshot/.test(a.where.api.path)));
  assert.ok(m.do_not.some((t) => /legal advice/.test(t)), "no legal advice");
});

test("D1: no card says registers or reports hold no people's details; every reading card that can show people says link.hideEmails", () => {
  const m = dpdp(); const all = JSON.stringify(m);
  assert.doesNotMatch(all, /without any personal data|not people's details|show counts, states and dates; do not/);
  assert.match(fn(m, "get_register").card.what, /people register does list the organisation's members and their roles/);
  for (const id of ["get_context", "list_jobs", "get_job", "get_playbook", "get_report", "get_history", "list_registers", "get_register"]) assert.ok(fn(m, id).card.must_never.some((t) => /link.hideEmails/.test(t) && /do not repeat them to anyone but the person/.test(t)), id);
  assert.ok(m.do_not.some((t) => /people register/.test(t) && /link.hideEmails/.test(t)));
  assert.ok(fn(m, "get_context").card.say.some((t) => /link.hideEmails/.test(t)));
});

test("D3: the expiry choice and the _method=POST warning are on the page", () => {
  const m = dpdp();
  assert.ok(m.keys.every((k) => /1, 7 or 30 days/.test(k.how_to_get)));
  assert.ok(m.do_not.some((t) => /_method=POST/.test(t) && /Never open or preview/.test(t)));
});

test("the manifest equals a fresh conversion of the product's own API definition (and the legal verbs are what the product says)", { skip }, async () => {
  const def = await loadDefinition(dir);
  const m = dpdp();
  assert.deepEqual(JSON.parse(JSON.stringify(convert(def, { source: m.source }))), m, "run: npm run convert:dpdp");
  for (const e of def.ENDPOINTS) { // every path and method is the product's own
    if (EXCLUDED[e.id]) continue;
    const a = m.actions.find((x) => x.where.api.method === e.method && (x.where.api.path === `/ai/{token}${e.path}` || (e.id === "manual" && x.where.api.path === "/ai/{token}/manual.md")));
    assert.ok(a, `${e.id} ${e.method} ${e.path} has no function`);
  }
  assert.deepEqual(m.actions.filter((a) => a.read_write === "write").map((a) => a.where.api.path), ["/ai/{token}/actions", "/ai/{token}/drafts"]);
  assert.equal(m.limits.per_key_per_minute, def.RATE_LIMIT.perMinute); assert.equal(m.limits.max_body_bytes, def.MAX_BODY_BYTES);
});

test("the converter stops when the product's API changes in a way the hand-written cards do not cover", { skip }, async () => {
  const ok = await plain(); assert.doesNotThrow(() => checkSource(ok));
  let d = await plain(); d.ENDPOINTS.push({ id: "pay_invoice", method: "POST", path: "/pay", level: 2, formats: ["json"], returns: "x", example: "POST /pay {}", summary: "x" });
  assert.throws(() => checkSource(d), /new endpoint 'pay_invoice' that has no card/);
  d = await plain(); d.LEVEL1_VERBS.push({ verb: "MARK_DONE", value: "{}", means: "x" });
  assert.throws(() => checkSource(d), /Level 1 verbs are now/);
  d = await plain(); d.LEVEL2_VERBS = d.LEVEL2_VERBS.filter((v) => v.verb !== "DELETE");
  assert.throws(() => checkSource(d), /Level 2 verbs are now/);
  d = await plain(); d.ENDPOINTS = d.ENDPOINTS.filter((e) => e.id !== "drafts");
  assert.throws(() => checkSource(d), /no longer has the endpoint 'drafts'/);
  d = await plain(); d.ENDPOINTS.find((e) => e.id === "actions").level = 2;
  assert.throws(() => checkSource(d), /authority levels/);
});

test("a link product is not forced to look like a key product (the schema), and the old rules still hold", () => {
  const m = dpdp();
  let x = structuredClone(m); x.keys[0].prefix = "Level0"; assert.ok(problems(x).length > 0, "a bad prefix is still refused");
  x = structuredClone(m); x.keys[0].prefix = "ab"; assert.ok(problems(x).length > 0);
  x = structuredClone(m); x.api.auth = "password"; assert.ok(problems(x).length > 0, "only bearer_key or link_token");
  x = structuredClone(m); delete x.limits.max_body_bytes; assert.ok(problems(x).length > 0, "the body limit is still required");
  x = structuredClone(m); x.actions[0].where.key_levels[0].prefix = "level5"; assert.ok(problems(x).some((p) => p.includes("level5")), "a key level must name a listed key");
  const t = tambola(); assert.deepEqual(problems(t), []); assert.ok(t.limits.writes_per_key_per_minute > 0);
  x = structuredClone(m); x.actions[0].card.what += " It also pays the invoice."; assert.ok(problems(x).some((p) => p.includes("money flag")), "the money honesty rule applies here too");
  x = structuredClone(m); x.actions[0].card.say.push("You can approve the payment yourself."); assert.ok(problems(x).some((p) => /pay or approve alone/.test(p)));
});

test("the Hub tells an AI that this product uses the person's link, never a key, and never to show it", () => {
  const ws = workspace({ dpdp: dpdp(), tambola: tambola() }, { hub_mode: "on" }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  const rd = (f) => readFileSync(resolve(ws.outDir, f), "utf8");
  const page = rd("products/dpdp.html"); const llms = rd("llms.txt"); const api = JSON.parse(rd("openapi.json")); const mcp = JSON.parse(rd("mcp-tools.json"));
  assert.match(page, /Links \(the credential is the link itself\)/); assert.match(page, /calls a minute for each link/); assert.doesNotMatch(page.split("<h2>Limits</h2>")[1].split("</p>")[0], /of them may change something/);
  assert.match(page, /Never show it, save it or send it anywhere/); assert.match(page, /NOT connected to the Hub&#39;s status file yet/);
  assert.match(llms, /Credential: the person's own link/); assert.match(llms, /A product marked 'link' uses no key/);
  const op = api.paths["/ai/{token}/jobs/{id}"].get;
  assert.deepEqual(op.security, [], "no bearer key for a link product"); assert.deepEqual(op.parameters.map((p) => `${p.in}:${p.name}`), ["path:token", "path:id"]);
  assert.match(op.parameters[0].description, /never show it/);
  const post = api.paths["/ai/{token}/actions"].post; assert.deepEqual(post.parameters.map((p) => p.name), ["token"]); assert.ok(!JSON.stringify(post.requestBody).includes('"token"'));
  assert.deepEqual(api.paths["/api/ai/v1/tambola/actions/game_status"].get.security, [{ bearer: [] }], "the key product is unchanged");
  const t = mcp.tools.find((x) => x.name === "dpdp_list_jobs"); assert.equal(t["x-hub"].auth, "link_token"); assert.equal(mcp.tools.find((x) => x.name === "tambola_game_status")["x-hub"].auth, "bearer_key");
  assert.equal(mcp.tools.filter((x) => x["x-hub"].product === "dpdp").length, 12);
});

test("switching the product Off in the Hub removes it from every AI file, and a screen picture exists for every function", () => {
  const ws = workspace({ dpdp: dpdp(), tambola: tambola() }, { hub_mode: "on", product_overrides: { dpdp: { status: "Off" } } }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  const rd = (f) => readFileSync(resolve(ws.outDir, f), "utf8");
  assert.ok(!Object.keys(JSON.parse(rd("openapi.json")).paths).some((p) => p.startsWith("/ai/")));
  assert.ok(!JSON.parse(rd("mcp-tools.json")).tools.some((t) => t.name.startsWith("dpdp_")));
  assert.match(rd("llms.txt"), /OFF: .*Every function refuses/); assert.equal(JSON.parse(rd("status.json")).products.dpdp.status, "Off");
  const ws2 = workspace({ dpdp: dpdp() }, { hub_mode: "on" }); buildHub({ manifestsDir: ws2.manifestsDir, controlsPath: ws2.controlsPath, outDir: ws2.outDir });
  for (const a of dpdp().actions) assert.ok(readFileSync(resolve(ws2.outDir, `screens/dpdp/${a.id}.svg`), "utf8").startsWith("<svg"), a.id);
});

test("every screen is plain words with matching numbers, and says only the person confirms", () => {
  for (const a of dpdp().actions) {
    assert.ok(a.screen.text.length <= 1000, a.id); assert.doesNotMatch(a.screen.text, /[*<>|`#\\]/);
    for (const c of a.screen.choices) assert.ok(a.screen.text.split("\n").some((l) => l.startsWith(`${c.n}. `)), `${a.id} ${c.n}`);
    assert.match(a.screen.text, /only the person confirms, on their own page/);
    assert.doesNotMatch(a.screen.text, /never pays|live game button/i, "no Tambola words on a DPDP screen");
    assert.equal(a.screen.widget.footer, "The AI never confirms anything for the person: only the person confirms, on their own page.");
  }
  assert.match(fn(dpdp(), "draft_change").screen.text, /nothing has changed yet/);
});
