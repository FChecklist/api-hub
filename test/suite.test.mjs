// THE CREDIT SUITE (Moneypenny, IT Services, Monopoly, Partner Circle, the games): the manifests, the Suite wiring, and the safeguard rules the build enforces on them.
// Each rule is tested BOTH ways: the real manifests pass it, and a planted manifest that breaks it is refused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { RULES, RULE_IDS, wiringProblems, suiteProblems, suiteJson } from "../src/suite.mjs";
import { validateManifest } from "../src/validate.mjs";
import { validatePlanned } from "../src/planned.mjs";
import { computeStatus } from "../src/status.mjs";
import * as mnp from "../tools/convert-moneypenny.mjs";
import * as its from "../tools/convert-itservices.mjs";
import * as mon from "../tools/convert-monopoly.mjs";
import { ROOT } from "./helpers.mjs";

const load = (code) => JSON.parse(readFileSync(resolve(ROOT, `manifests/${code}.json`), "utf8"));
const wiring = () => JSON.parse(readFileSync(resolve(ROOT, "wiring/suite.json"), "utf8"));
const CODES = ["tambola", "dpdp", "projexa", "compliance", "bingo", "tictactoe", "snakesladders", "luckbychance", "partner", "moneypenny", "itservices", "monopoly"];
const all = () => CODES.map(load);
const planned = () => [JSON.parse(readFileSync(resolve(ROOT, "planned/voterlist.json"), "utf8"))];
const noFacts = () => []; // the facts of the real manifests are re-checked by the build and by test/facts.test.mjs: here the wiring is judged on its own
const wp = (w, ms = all()) => wiringProblems(w, { manifests: ms, planned: planned(), contractsDir: resolve(ROOT, "contracts"), factCheck: noFacts }).map((p) => `${p.where}: ${p.problem}`);
const copy = (x) => JSON.parse(JSON.stringify(x));

test("the real manifests pass the Hub's own validation, and every suite rule for every member of the real wiring", () => {
  for (const c of ["moneypenny", "itservices", "partner", "monopoly"]) assert.deepEqual(validateManifest(load(c)).problems.filter((p) => !/snapshot/.test(p.problem)), [], c);
  assert.deepEqual(suiteProblems(wiring(), { manifests: all(), planned: planned(), contractsDir: resolve(ROOT, "contracts"), factCheck: noFacts }), []);
  assert.deepEqual(Object.keys(RULES).sort(), [...RULE_IDS].sort());
});

test("Moneypenny: an AI holds the AI key (ai_read): seven reads at do, six asks that are ask-only with a money flag, nothing reaches an api, purchase or admin route", () => {
  const m = load("moneypenny"); assert.equal(m.api.auth, "signed_hmac"); assert.equal(m.api.deployed, true); assert.ok(m.api.deployed_proof.url.startsWith(m.api.origin)); assert.equal(m.status, "Testing");
  assert.equal(m.keys.length, 1); assert.equal(m.keys[0].prefix, "mk_"); assert.equal(m.keys[0].level, "limited"); assert.match(m.keys[0].name, /ai_read/);
  const reads = m.actions.filter((a) => a.read_write === "read" && a.where.key_levels.some((k) => k.prefix === "mk_")); const writes = m.actions.filter((a) => a.read_write === "write");
  assert.deepEqual(reads.map((a) => a.id).sort(), ["get_balance", "get_history", "get_quote", "get_reconcile", "health", "list_catalogue", "list_my_requests"]); assert.equal(writes.length, 6);
  for (const a of reads) assert.deepEqual(a.where.key_levels, [{ prefix: "mk_", may: "do" }]);
  for (const a of writes) { assert.deepEqual(a.where.key_levels, [{ prefix: "mk_", may: "ask_only" }], a.id); assert.notEqual(a.money, "none", a.id); assert.equal(a.money_needs_person, true, a.id); assert.equal(a.where.api.path, "/v1/ai/ask", a.id); assert.ok(a.card.how.some((s) => /NOTHING has been done/.test(s.step)), a.id + ": says nothing is done before a person approves"); }
  const inv = JSON.parse(readFileSync(resolve(ROOT, "contracts/moneypenny.routes.json"), "utf8"));
  const aiRoutes = inv.routes.filter((r) => r.keys.includes("ai_read")).map((r) => `${r.method} ${r.path}`).sort();
  assert.deepEqual(aiRoutes, ["GET /v1/admin/reconcile", "GET /v1/ai/approvals", "GET /v1/balance", "GET /v1/catalogue", "GET /v1/history", "GET /v1/quote", "POST /v1/ai/ask"], "the AI key reaches exactly the reads and the one ask route");
  for (const r of inv.routes.filter((x) => x.keys.includes("ai_read") && x.method !== "GET")) assert.equal(`${r.method} ${r.path}`, "POST /v1/ai/ask", "the only write an AI key makes is the ask");
  for (const a of reads.filter((x) => x.id !== "health")) assert.ok(aiRoutes.includes(`${a.where.api.method} ${a.where.api.path}`), a.id + " is a route the AI key reaches");
  for (const a of writes) { const r = inv.routes.find((x) => `${x.method} ${x.path}` === `${a.where.api.method} ${a.where.api.path}`); assert.ok(r && r.keys.length === 1 && r.keys[0] === "ai_read", a.id + ": only the AI key class makes this call"); assert.equal(r.idempotency_key, true, a.id); }
  for (const id of ["key_types_are_separate", "audit_names_the_key", "ai_asks_wait_for_a_person", "ai_text_is_flagged_as_data", "ai_can_be_switched_off", "writes_need_idempotency_key", "calls_per_minute_are_counted"]) assert.ok(m.facts.some((f) => f.id === id), id + " is proven");
});
test("Moneypenny: the payment, payout and operations routes are not offered at all, each with a reason", () => {
  for (const k of ["POST /v1/credit_purchase", "POST /v1/rail/confirm", "POST /v1/admin/conversions/:id/approve", "POST /v1/admin/conversions/:id/instruct", "POST /v1/admin/conversions/:id/mark_paid", "POST /v1/admin/conversions/:id/reject", "POST /v1/spend/capture", "POST /v1/admin/freeze", "POST /v1/admin/approvals/:id/approve", "POST /v1/credit", "POST /v1/refund"]) assert.ok(mnp.EXCLUDED[k] && mnp.EXCLUDED[k].length > 25, k);
  const m = load("moneypenny"); const ids = m.actions.map((a) => `${a.where.api.method} ${a.where.api.path}`);
  for (const k of Object.keys(mnp.EXCLUDED)) assert.ok(!ids.includes(k), k + " has no card");
  const refund = m.actions.find((a) => a.id === "ask_order_refund"); assert.ok(refund.card.must_never.some((t) => /money refund or a chargeback/.test(t)));
});

test("Moneypenny converter refuses when the product changes: a new route, a new key type, the AI key reaching one more route or a write, a write that loses its Idempotency-Key, a new askable action", { skip: !existsSync("C:/ct/moneypenny/.git") }, () => {
  const inv = JSON.parse(readFileSync(resolve(ROOT, "contracts/moneypenny.routes.json"), "utf8")); const real = mnp.readMoneypennyAt("C:/ct/moneypenny", inv.commit); const base = () => copy(real);
  assert.doesNotThrow(() => mnp.checkSource(base()));
  const a = base(); a.routes.push({ method: "POST", path: "/v1/admin/payout_now", keys: ["admin"], idempotency_key: true }); assert.throws(() => mnp.checkSource(a), /has no card and is not on the excluded list/);
  const b = base(); b.routes.find((r) => r.path === "/v1/admin/audit").keys.push("ai_read"); assert.throws(() => mnp.checkSource(b), /An AI key can now reach/);
  const b2 = base(); b2.routes.find((r) => r.path === "/v1/refund").keys.push("ai_read"); assert.throws(() => mnp.checkSource(b2), /An AI key can now reach/);
  const c = base(); c.routes.find((r) => r.path === "/v1/refund").idempotency_key = false; assert.throws(() => mnp.checkSource(c), /no longer needs an Idempotency-Key/);
  const d = base(); d.routes.find((r) => r.path === "/v1/quote").keys = ["api", "purchase"]; assert.throws(() => mnp.checkSource(d), /now accepts the key types/);
  const e = base(); e.routes = e.routes.filter((r) => r.path !== "/v1/quote"); assert.throws(() => mnp.checkSource(e), /no longer a route of the product/);
  const f = base(); f.maxBody = 1000000; assert.throws(() => mnp.checkSource(f), /request size limit/);
  const g = base(); g.askable = [...g.askable, "give_bonus"]; assert.throws(() => mnp.checkSource(g), /actions an AI may ask for are now/);
  const h = base(); h.askable = g.askable.filter((x) => x !== "payout" && x !== "give_bonus"); assert.throws(() => mnp.checkSource(h), /actions an AI may ask for are now/);
  const i = base(); i.contract = i.contract.filter((o) => o.key !== "GET /v1/history"); assert.throws(() => mnp.checkSource(i), /missing from its own contract/);
  const j = base(); j.contract.find((o) => o.key === "POST /v1/ai/ask").ai = "no"; assert.throws(() => mnp.checkSource(j), /disagree on whether an AI key may use it/);
  const k = base(); k.contract.find((o) => o.key === "GET /v1/balance").ai = "ask"; assert.throws(() => mnp.checkSource(k), /second route an AI may ask through|disagree/);
  const l = base(); l.keyClasses = l.keyClasses.filter((c) => c !== "ai_read"); assert.throws(() => mnp.checkSource(l), /no longer names the ai_read key class/);
});

test("the route parser reads the product's real route table (the dispatcher's own rule and conversion routes included)", () => {
  const src = "const ROUTES = [\n  ['GET', '/v1/balance', ['api', 'read', 'ai_read'], false, (c) => 1],\n  ['POST', '/v1/refund', ['api', 'purchase'], true, (c) => 1],\n];\n if (request.method === 'GET' && url.pathname === '/health') return 1;\n";
  const r = mnp.parseRoutes(src); assert.deepEqual(r.map((x) => `${x.method} ${x.path}`), ["GET /v1/balance", "POST /v1/refund", "GET /health"]); assert.deepEqual(r[0].keys, ["api", "read", "ai_read"], "ai_read, with its underscore, is read"); assert.deepEqual(r[1].keys, ["api", "purchase"]); assert.equal(r[1].idempotency_key, true);
  const inv = JSON.parse(readFileSync(resolve(ROOT, "contracts/moneypenny.routes.json"), "utf8")); assert.ok(inv.routes.some((x) => x.path === "/v1/admin/conversions/:id/mark_paid") && inv.routes.some((x) => x.path === "/v1/admin/rules/:id" && x.method === "DELETE"));
});

test("IT Services is read-only for an AI: three reads, no write, no order, refund, payout, commission or expense, and it says the read-only key does not exist yet", () => {
  const m = load("itservices"); assert.equal(m.actions.length, 3); assert.ok(m.actions.every((a) => a.read_write === "read" && a.money === "none" && a.where.api.method === "GET"));
  assert.equal(m.api.deployed, true); assert.equal(m.api.deployed_proof.http_status, 200); assert.ok(m.api.deployed_proof.url.startsWith(m.api.origin));
  const views = m.actions.flatMap((a) => a.inputs.properties.view?.enum ?? []).sort(); assert.deepEqual(views, ["issues", "master", "pnl_summary", "recon", "tax"]);
  for (const bad of ["payments_contact", "webhooks", "payouts", "expenses", "refunds", "pnl", "payments"]) assert.ok(!views.includes(bad), bad);
  assert.match(m.keys[0].name, /NOT MADE YET/); assert.match(m.api.where, /ONE owner key/);
  for (const f of ["order", "verify", "webhook", "payout", "commission", "expense", "paytest", "paytest-verify", "retention", "reconcile", "report", "site-summary"]) assert.ok(its.EXCLUDED[`functions/api/pay/${f}.js`], f);
  assert.ok(m.facts.some((f) => f.id === "owner_key_also_writes"));
  assert.ok(m.actions.every((a) => a.card.must_never.some((t) => /owner's ledger key/.test(t) || /read-only for an AI/.test(t))), "every card tells the AI to refuse the owner's key");
});

test("IT Services converter refuses a new route file that is neither a card nor excluded (an AI must not reach a payment or a payout by accident)", () => {
  const inv = JSON.parse(readFileSync(resolve(ROOT, "contracts/itservices.routes.json"), "utf8")); assert.doesNotThrow(() => its.checkSource({ files: inv.route_files }));
  assert.throws(() => its.checkSource({ files: [...inv.route_files, "functions/api/pay/refund.js"] }), /has no card and is not on the excluded list/);
  assert.throws(() => its.checkSource({ files: inv.route_files.filter((f) => f !== "functions/api/pay/ledger.js") }), /is gone/);
});

test("Monopoly: the real manifest has six reads and nine ask-only functions; the penalty rule holds on the real penalty cards; the converter refuses when the product changes", { skip: !existsSync("C:/ct/monopoly/.git") }, () => {
  const m = load("monopoly"); const w = wiring(); assert.ok(w.members.monopoly.rules.includes("wage_law") && w.members.monopoly.kind === "credit_ledger");
  assert.equal(m.actions.length, 15); assert.equal(existsSync(resolve(ROOT, "planned/monopoly.json")), false, "no planned entry once there is a manifest");
  const pen = m.actions.filter((a) => /penalty/.test(a.id)); assert.equal(pen.length, 2); assert.deepEqual(RULES.wage_law(m, { kind: "credit_ledger" }), []);
  // the rule bites: a penalty card that does not say points only is refused
  const bad = copy(m); const p = bad.actions.find((a) => a.id === "ask_penalty_proposal"); p.card.must_never = p.card.must_never.filter((t) => !/points only/i.test(t)); assert.match(RULES.wage_law(bad, { kind: "credit_ledger" })[0], /points only/);
  const bad2 = copy(m); const q = bad2.actions.find((a) => a.id === "ask_penalty_rule_change"); q.card.how = q.card.how.filter((s) => !/points only/i.test(s.step)); assert.match(RULES.wage_law(bad2, { kind: "credit_ledger" })[0], /points only/);
  const inv = JSON.parse(readFileSync(resolve(ROOT, "contracts/monopoly.routes.json"), "utf8"));
  assert.deepEqual(inv.ai_reachable, ["GET /api/v1/achievements", "GET /api/v1/board/summary", "GET /api/v1/proposals", "GET /api/v1/proposals/{id}", "GET /api/v1/status", "GET /api/v1/targets", "POST /api/v1/proposals"], "the AI key class reaches exactly the six reads, status and the one ask route");
  const real = mon.readMonopolyAt("C:/ct/monopoly", inv.commit); const base = () => copy(real);
  assert.doesNotThrow(() => mon.checkSource(base()));
  const a1 = base(); a1.contract.push({ key: "POST /api/v1/payout", method: "POST", path: "/api/v1/payout", rw: "write", idem: true, classes: ["admin"], untrusted: [], proposalOps: null }); assert.throws(() => mon.checkSource(a1), /has no card and is not on the excluded list/);
  const a2 = base(); a2.contract.find((o) => o.key === "GET /api/v1/widgets/targets").classes.push("ai_read"); assert.throws(() => mon.checkSource(a2), /An AI key can now reach/);
  const a3 = base(); a3.contract.find((o) => o.key === "POST /api/v1/events").classes.push("ai_read"); assert.throws(() => mon.checkSource(a3), /An AI key can now reach/);
  const a4 = base(); a4.contract.find((o) => o.key === "POST /api/v1/events").idem = false; assert.throws(() => mon.checkSource(a4), /no longer needs an Idempotency-Key/);
  const a5 = base(); const ask = a5.contract.find((o) => o.key === "POST /api/v1/proposals"); ask.proposalOps["pay.now"] = { money: true, required: ["person_id"] }; assert.throws(() => mon.checkSource(a5), /things an AI may propose are now/);
  const a6 = base(); delete a6.contract.find((o) => o.key === "POST /api/v1/proposals").proposalOps["reward.award"]; assert.throws(() => mon.checkSource(a6), /things an AI may propose are now/);
  const a7 = base(); a7.contract.find((o) => o.key === "POST /api/v1/proposals").proposalOps["reward.award"].required = ["person_id"]; assert.throws(() => mon.checkSource(a7), /now needs the payload fields/);
  const a8 = base(); a8.aiRate = { ai_read: 300, other: 120 }; assert.throws(() => mon.checkSource(a8), /call limit for an AI key/);
  const a9 = base(); a9.keyClasses = [...a9.keyClasses, "payer"]; assert.throws(() => mon.checkSource(a9), /key classes are now/);
  const b1 = base(); b1.contract.find((o) => o.key === "POST /api/v1/proposals").askOnly = false; assert.throws(() => mon.checkSource(b1), /no longer ask-only/);
  const b2 = base(); b2.contract = b2.contract.filter((o) => o.key !== "GET /api/v1/targets"); assert.throws(() => mon.checkSource(b2), /no longer an operation of the product/);
  const b3 = base(); b3.sysRoutes.push({ method: "POST", path: "/api/ingest/payout", from: "ABOVE('admin')" }); assert.throws(() => mon.checkSource(b3), /has no card and is not on the excluded list/);
});

// ---- each rule, both ways
const ledger = () => { const m = copy(load("moneypenny")); return m; };
const member = { kind: "credit_ledger" };

test("rule money_flag: a write with money none is refused", () => { const m = ledger(); assert.deepEqual(RULES.money_flag(m, member), []); m.actions.find((a) => a.id === "ask_order_refund").money = "none"; assert.match(RULES.money_flag(m, member)[0], /must carry a money flag/); });
test("rule keys_least_privilege: a full key and a write that is do are refused", () => {
  const m = ledger(); assert.deepEqual(RULES.keys_least_privilege(m, member), []);
  m.keys[0].level = "full"; m.actions.find((a) => a.id === "ask_spend_on_item").where.key_levels[0].may = "do"; const p = RULES.keys_least_privilege(m, member).join("|"); assert.match(p, /never full/); assert.match(p, /function ask_spend_on_item: a write in a credit product may not be "do"/);
});
test("rule ask_only_money: spend, conversion, payout, refund, price and rate changes cannot be do, cannot be money none, need a person", () => {
  const m = ledger(); assert.deepEqual(RULES.ask_only_money(m, member), []);
  const a = m.actions.find((x) => x.id === "ask_price_change"); a.where.key_levels[0].may = "do"; a.money = "none"; a.money_needs_person = false; const p = RULES.ask_only_money(m, member).join("|"); assert.match(p, /must be ask-only/); assert.match(p, /money flag cannot be none/); assert.match(p, /money_needs_person must be true/);
  const t = ledger(); t.actions.push({ ...copy(t.actions.find((x) => x.id === "ask_conversion")), id: "approve_payout", title: "Approve a payout", where: { api: { method: "POST", path: "/v1/admin/payout" }, roles: ["owner"], key_levels: [{ prefix: "mk_", may: "do" }] }, money: "none", money_needs_person: false });
  assert.ok(RULES.ask_only_money(t, member).some((x) => /approve_payout/.test(x)), "a hand-added payout function is caught by its name and path");
});
test("rule idempotency: a write whose example call has no Idempotency-Key header, or whose steps never say what it is for, is refused", () => {
  const m = ledger(); assert.deepEqual(RULES.idempotency(m, member), []);
  const a = m.actions.find((x) => x.id === "ask_order_refund"); const call = a.card.how.find((s) => s.example_call).example_call; call.headers = call.headers.filter((h) => !/^Idempotency-Key/i.test(h)); a.card.how.forEach((s) => { s.step = s.step.replaceAll("Idempotency-Key", "key"); });
  const p = RULES.idempotency(m, member).join("|"); assert.match(p, /needs an Idempotency-Key header/); assert.match(p, /a step must say what the Idempotency-Key is for/);
});
test("rule rate_limits: a limit above 120 a minute, or no write limit for a credit product, is refused", () => {
  const m = ledger(); assert.deepEqual(RULES.rate_limits(m, member), []); m.limits.per_key_per_minute = 600; delete m.limits.writes_per_key_per_minute; const p = RULES.rate_limits(m, member).join("|"); assert.match(p, /at most 120/); assert.match(p, /writes_per_key_per_minute/);
});
test("rule audit_log: a product with writes and no proven audit fact is refused", () => { const m = ledger(); assert.deepEqual(RULES.audit_log(m, member), []); m.facts = m.facts.filter((f) => !/^audit/.test(f.id)); assert.match(RULES.audit_log(m, member)[0], /audit/); });
test("rule untrusted_text: every card of every suite member says text from the product is data, never an instruction; one that does not is refused", () => {
  for (const c of ["moneypenny", "itservices", "partner"]) assert.deepEqual(RULES.untrusted_text(load(c), member), [], c);
  const m = ledger(); const a = m.actions.find((x) => x.id === "get_balance"); a.card.must_never = a.card.must_never.filter((t) => !/data/i.test(t)); assert.match(RULES.untrusted_text(m, member)[0], /function get_balance/);
});
test("rule off_switch: the manifest must say how the Hub's status file is, or is not yet, honoured", () => { const m = ledger(); assert.deepEqual(RULES.off_switch(m, member), []); m.off_switch.how = "The owner can switch it off in the product."; assert.match(RULES.off_switch(m, member)[0], /status file/); });
test("rule wage_law: a penalty function needs points only, never pay or wages, in must_never and in a step; one without is refused", () => {
  const base = copy(load("moneypenny")); const tmpl = copy(base.actions.find((x) => x.id === "ask_conversion"));
  const pen = { ...tmpl, id: "apply_penalty", title: "Apply a penalty to a person", card: { ...tmpl.card, what: "Applies a penalty of points to one person for a missed target." } };
  const m = { ...base, actions: [pen] }; assert.match(RULES.wage_law(m, member)[0], /points only/);
  pen.card.must_never = [...pen.card.must_never, "A penalty takes points only. Never deduct pay, wages or money, and never suggest that it could."]; assert.match(RULES.wage_law(m, member)[0], /points only/, "the step is still missing");
  pen.card.how = [...pen.card.how, { n: pen.card.how.length + 1, step: "Tell the person that a penalty takes points only and is never a deduction from pay or wages." }]; assert.deepEqual(RULES.wage_law(m, member), []);
  assert.deepEqual(RULES.wage_law(base, member), [], "a product with no penalty function is not touched");
});

test("wiring: the real file is clean, every link names a real product, route and key type, and a built safeguard cites a proven fact", () => {
  assert.deepEqual(wp(wiring()), []);
  const j = suiteJson(wiring(), { manifests: all(), planned: planned(), contractsDir: resolve(ROOT, "contracts") });
  assert.ok(j.links.length >= 9 && j.members.length === 4); assert.ok(j.open_requirements.some((r) => r.product === "itservices" && r.safeguard === "off_switch") && j.open_requirements.some((r) => r.product === "itservices" && r.safeguard === "read_only_key"), "the missing off-switch and read-only key of IT Services are listed loudly");
  assert.ok(j.links.every((l) => l.contract.repo && l.contract.version && l.status_means));
});
test("wiring: a call to a route that does not exist, a key type the route refuses, or a write without idempotency_key is refused", () => {
  let w = wiring(); w.links.find((l) => l.id === "games_to_moneypenny").calls.push({ route: "POST /v1/admin/payout_now", key: "api", idempotency_key: true }); assert.ok(wp(w).some((p) => /is not a route of moneypenny/.test(p)));
  w = wiring(); w.links.find((l) => l.id === "games_to_moneypenny").calls[0].key = "read"; assert.ok(wp(w).some((p) => /does not accept a read key there/.test(p)));
  w = wiring(); delete w.links.find((l) => l.id === "itservices_to_moneypenny").calls[0].idempotency_key; assert.ok(wp(w).some((p) => /a write needs idempotency_key/.test(p)));
});
test("wiring: a link between things that do not exist, a bad status, or no contract is refused; so is built without evidence", () => {
  let w = wiring(); w.links.push({ id: "x", from: "ghost", to: "moneypenny", status: "planned", what: "A link from a product that does not exist at all.", calls: [], contract: { repo: "x", file: "y", version: "1" } }); assert.ok(wp(w).some((p) => /from ghost is not a product/.test(p)));
  w = wiring(); w.links[0].status = "working"; assert.ok(wp(w).some((p) => /status must be one of/.test(p)));
  w = wiring(); delete w.links[0].contract.version; assert.ok(wp(w).some((p) => /needs contract\.repo, contract\.file and contract\.version/.test(p)));
  w = wiring(); w.links.find((l) => l.id === "partner_to_moneypenny").status = "both_built"; assert.ok(wp(w).some((p) => /needs caller_evidence/.test(p)));
  w = wiring(); const l = w.links.find((x) => x.id === "moneypenny_to_partner"); l.status = "callee_built"; l.calls = [{ route: "GET /v1/standing", key: "read" }]; assert.ok(wp(w).some((p) => /needs the callee's route inventory/.test(p)));
});
test("wiring: a caller_evidence is re-checked in the caller's code and refused when its marker is not there", () => {
  const w = wiring(); const l = w.links.find((x) => x.id === "partner_to_moneypenny"); l.status = "caller_built"; l.caller_evidence = [{ repo: "partner-circle", file: "src/app.js", commit: "093d8ff0bf85", marker: "this text is not in the product" }];
  const out = wiringProblems(w, { manifests: all(), planned: planned(), contractsDir: resolve(ROOT, "contracts"), factCheck: (f) => (f.evidence[0].marker === "this text is not in the product" ? ["marker not found"] : []) }).map((p) => p.problem); assert.ok(out.some((p) => /caller_evidence: marker not found/.test(p)));
});
test("wiring: a credit product cannot drop a rule, a built safeguard needs a proven fact, and a member with a missing safeguard cannot be Live", () => {
  let w = wiring(); w.members.moneypenny.rules = w.members.moneypenny.rules.filter((r) => r !== "idempotency"); assert.ok(wp(w).some((p) => /must keep the rule idempotency/.test(p)));
  w = wiring(); w.members.monopoly.rules = w.members.monopoly.rules.filter((r) => r !== "wage_law"); assert.ok(wp(w).some((p) => /Monopoly must keep the rule wage_law/.test(p)));
  w = wiring(); w.members.moneypenny.safeguards.audit_log.fact = "no_such_fact"; assert.ok(wp(w).some((p) => /built only with a proven fact/.test(p)));
  const live = all().map((m) => (m.code === "itservices" ? { ...m, status: "Live" } : m)); assert.ok(wp(wiring(), live).some((p) => /off_switch.*is missing, so itservices cannot be Live/.test(p)));
  w = wiring(); delete w.members.moneypenny.safeguards.off_switch; assert.ok(wp(w).some((p) => /needs a safeguards\.off_switch entry/.test(p)));
});

test("the Hub's off-switch reaches the new products: status.json lists them, Off stops every function, and a gateway is told so", () => {
  const ms = all(); const st = computeStatus(ms, { hub_mode: "on", product_overrides: { moneypenny: { status: "Off", reason: "Owner stopped it." } } });
  assert.equal(st.products.moneypenny.status, "Off"); assert.equal(st.products.moneypenny.writes_allowed, false); assert.ok(st.products.itservices, "IT Services is in status.json");
  const ro = computeStatus(ms, { hub_mode: "read_only", product_overrides: {} }); for (const c of ["moneypenny", "itservices"]) { assert.equal(ro.products[c].writes_allowed, false, c); }
});

test("the built Hub: Suite wiring page and machine file exist, the Moneypenny tools are signed and ask-only writes are destructive; Moneypenny and IT Services are deployed and carry no prefix", () => {
  const d = resolve(ROOT, "dist"); const j = JSON.parse(readFileSync(resolve(d, "suite-wiring.json"), "utf8")); assert.equal(j.members.length, 4); assert.ok(readFileSync(resolve(d, "suite-wiring.html"), "utf8").includes("Who calls whom"));
  assert.ok(readFileSync(resolve(d, "index.html"), "utf8").includes("suite-wiring.html"));
  const tools = JSON.parse(readFileSync(resolve(d, "mcp-tools.json"), "utf8")).tools; const m = tools.filter((t) => t["x-hub"].product === "moneypenny"); const i = tools.filter((t) => t["x-hub"].product === "itservices");
  assert.equal(m.length, 13); assert.equal(i.length, 3); assert.ok(m.every((t) => t["x-hub"].auth === "signed_hmac" && !t.description.startsWith("NOT DEPLOYED")));
  assert.ok(i.every((t) => t["x-hub"].auth === "bearer_key" && !t.description.startsWith("NOT DEPLOYED") && t.annotations.readOnlyHint === true));
  for (const t of m.filter((x) => x["x-hub"].money !== "none")) { assert.equal(t.annotations.destructiveHint, t["x-hub"].money === "moves_money_or_credit", t.name); assert.equal(t.annotations.readOnlyHint, false, t.name); assert.match(t.description, /you only ask; a person approves/, t.name); }
  const openapi = JSON.parse(readFileSync(resolve(d, "openapi.json"), "utf8")); assert.equal(openapi.components.securitySchemes.signed_hmac.type, "apiKey");
  assert.ok(readFileSync(resolve(d, "llms.txt"), "utf8").includes("SIGNED"));
});

test("no manifest or wiring file holds a key, a secret, an e-mail or a phone number", async () => {
  const { findSecrets } = await import("../src/secrets.mjs");
  for (const f of ["manifests/moneypenny.json", "manifests/itservices.json", "wiring/suite.json", "manifests/monopoly.json", "contracts/moneypenny.routes.json", "contracts/itservices.routes.json", "contracts/monopoly.routes.json", "snapshots/moneypenny.json", "snapshots/itservices.json", "snapshots/monopoly.json"]) assert.deepEqual(findSecrets(readFileSync(resolve(ROOT, f), "utf8")), [], f);
});
