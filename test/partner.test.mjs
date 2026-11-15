// Partner Circle (the partner-circle product's /v1 API): a Testing manifest for a product that is NOT DEPLOYED (code only). The tests hold the manifest to what is honestly known:
//   it says "not deployed" in plain words; the AI can read, propose a person (pending), suspend, and draft a scheme (draft) - and can never approve, reject, run or mark a payout, review payout details, change the rules, make keys, erase, activate or settle;
//   the three AI-reachable routes that cannot be undone (a code, cancelling a scheme, purging data) are not offered; the converter refuses when the product's route table or key rules change; the facts are proven from the product's own code;
//   and the committed manifest equals a fresh conversion from the commit it names. Tests that need the product folder say SKIPPED, NOT PROVEN when it is missing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest } from "../src/validate.mjs";
import { findSecrets } from "../src/secrets.mjs";
import { F, EXCLUDED, convert, checkSource, parseRoutes, aiReachable, readPartnerAt, findPartner } from "../tools/convert-partner.mjs";
import { ROOT } from "./helpers.mjs";

const load = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/partner.json"), "utf8"));
const problems = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);
const dir = findPartner(null);
const noDir = !dir ? "SKIPPED, NOT PROVEN: the partner-circle folder is not on this computer" : false;
const OWNER_ONLY_PATHS = [/\/payouts\/\{id\}\/(approve|reject|execute|mark-paid|mark-failed|destination|mock-settle)/, /\/kyc/, /\/keys/, /\/activate$/, /\/settle$/, /\/erase$/, /\/approve$/, /\/reinstate$/, /\/claim$/, /\/secret/, /\/rotate-secret/, /\/placement/, /\/verify-email/];

test("partner: valid, Testing, NOT deployed, no address, bearer pck_ key; made by machine from the product's route table and says so", () => {
  const m = load(); assert.deepEqual(problems(m), []);
  assert.equal(m.status, "Testing"); assert.equal(m.api.deployed, false); assert.equal(m.api.origin, null); assert.equal(m.api.auth, "bearer_key"); assert.equal(m.api.base_path, "/v1");
  assert.equal(m.keys.length, 1); assert.equal(m.keys[0].prefix, "pck_"); assert.equal(m.keys[0].level, "limited");
  assert.equal(m.actions.length, 15); assert.equal(m.actions.filter((a) => a.read_write === "read").length, 12); assert.equal(m.actions.filter((a) => a.read_write === "write").length, 3);
  assert.match(m.summary, /^NOT DEPLOYED/); assert.match(m.api.where, /NOTHING IS DEPLOYED/); assert.match(m.api.where, /no git remote/); assert.match(m.api.where, /has not called it/);
  assert.match(m.source.notes, /nothing is generated/); assert.match(m.source.notes, /WHICH COMMIT/); assert.match(m.source.notes, /no git remote on this computer/); assert.match(m.source.notes, /did not call anything/);
  assert.match(m.off_switch.how, /NOT connected to the Hub's status file/); assert.deepEqual(findSecrets(JSON.stringify(m)), []);
  assert.ok(m.do_not.some((t) => /not deployed/i.test(t)) && m.do_not.some((t) => /Never approve, reject, run or mark a payout/.test(t)));
});

test("partner: money never by AI alone - no function pays, approves, rejects, runs or marks a payout, reviews payout details, changes rules or keys; every function is money none and may only do what the AI key can", () => {
  const m = load();
  for (const a of m.actions) {
    assert.equal(a.money, "none", a.id); assert.equal(a.money_needs_person, false, a.id); assert.deepEqual(a.where.key_levels, [{ prefix: "pck_", may: "do" }], a.id);
    if (/\/policy$/.test(a.where.api.path)) assert.equal(a.where.api.method, "GET", "the rules may be read, never changed");
    for (const re of OWNER_ONLY_PATHS) assert.ok(!re.test(a.where.api.path), `${a.id} (${a.where.api.path}) is an owner-only route`);
    if (a.read_write === "write") { assert.equal(a.irreversible, false, a.id); assert.ok(!/payout/i.test(a.where.api.path), a.id); } else assert.equal(a.irreversible, undefined, a.id);
    assert.ok(a.card.must_never.some((t) => /Never approve, reject, execute or mark a payout/.test(t) && /Only the owner does these/.test(t)), a.id);
    assert.ok(a.card.must_never.some((t) => /Never show the key \(it starts pck_\)/.test(t)), a.id);
  }
  const ids = m.actions.map((a) => a.id);
  for (const no of ["approve_payout", "execute_payout", "reject_payout", "mark_paid", "request_payout", "create_code", "cancel_scheme", "purge", "settle_scheme", "activate_scheme", "review_kyc", "make_key", "erase_user", "approve_user"]) assert.ok(!ids.includes(no), no);
  assert.deepEqual(m.actions.filter((a) => a.read_write === "write").map((a) => a.id).sort(), ["draft_scheme", "propose_staff", "suspend_user"]);
  assert.ok(m.actions.find((a) => a.id === "list_payouts").card.what.includes("masked"));
});

test("partner: the three write cards say what stays with the owner (pending, only the owner reinstates, a draft pays nothing); the cards that hold personal details say so", () => {
  const m = load(); const how = (id) => m.actions.find((a) => a.id === id).card.how.map((s) => s.step).join("\n");
  assert.match(how("propose_staff"), /PENDING[\s\S]*until the owner approves[\s\S]*You cannot approve/); assert.match(how("suspend_user"), /only the owner can bring them back/); assert.match(how("draft_scheme"), /DRAFT: it pays nothing, and only the owner can switch it on and settle it/);
  for (const id of ["queue", "list_users", "list_payouts", "list_claims", "audit_log"]) assert.ok(m.actions.find((a) => a.id === id).card.must_never.some((t) => /real people/.test(t)), id);
  assert.match(how("draft_scheme"), /paise/);
});

test("partner: the facts are proven from the product's own code (and a planted false marker is refused)", () => {
  const m = load(); assert.equal(m.facts.length, 3); for (const f of m.facts) for (const e of f.evidence) assert.equal(e.repo, "partner-circle");
  const bad = load(); bad.facts[0].evidence[0].marker = "this sentence is not in the product's code anywhere"; assert.ok(problems(bad).some((p) => /not proven/.test(p)));
});

test("parseRoutes(): reads the method, path, kind and scope of each route line (admin with a scope, public, a user's own, a site's, any key)", () => {
  const r = parseRoutes([
    "route('GET', '/v1/health', { auth: 'public' }, async () => 1);", "route('POST', '/v1/admin/users', { ...adm('users.create'), idem: false }, async () => 1);", "route('GET', '/v1/admin/queue', adm('admin.read'), async () => 1);",
    "route('GET', '/v1/me', me, async () => 1);", "route('POST', '/v1/integration/sales', { auth: 'signed' }, async () => 1);", "route('GET', '/v1/whoami', { auth: 'any' }, async () => 1);", "const x = 1;",
  ].join("\n"));
  assert.deepEqual(r.map((x) => [x.method, x.path, x.kind, x.scope]), [["GET", "/v1/health", "public", null], ["POST", "/v1/admin/users", "admin", "users.create"], ["GET", "/v1/admin/queue", "admin", "admin.read"], ["GET", "/v1/me", "user", null], ["POST", "/v1/integration/sales", "signed", null], ["GET", "/v1/whoami", "any", null]]);
});

const base = () => ({ routes: [...F.map((f) => ({ method: f.method, path: f.path, kind: f.scope ? "admin" : f.path === "/v1/health" ? "public" : "any", scope: f.scope })), ...Object.keys(EXCLUDED).map((k) => { const [method, path] = k.split(" "); return { method, path, kind: "admin", scope: path.endsWith("/codes") ? "codes.write" : path.endsWith("/cancel") ? "schemes.write" : "maintenance.run" }; }), ...Array.from({ length: 50 }, (_, i) => ({ method: "GET", path: `/v1/me/x${i}`, kind: "user", scope: null }))], aiScopes: ["admin.read", "users.create", "users.suspend", "codes.write", "schemes.write", "sites.read", "maintenance.run"], ownerOnly: ["payouts.approve", "kyc.verify", "users.approve", "keys.manage", "policy.write", "schemes.settle", "schemes.activate", "users.erase", "disputes.resolve"], maxBody: 65536, defaultRate: 120 });
test("the converter accepts the product as the Hub read it, and REFUSES when the product changes under the cards", () => {
  checkSource(base());
  const addRoute = base(); addRoute.routes.push({ method: "POST", path: "/v1/admin/something-new", kind: "admin", scope: "admin.read" }); assert.throws(() => checkSource(addRoute), /can now reach '.*something-new'.*no card/);
  const ownerScope = base(); ownerScope.aiScopes.push("payouts.approve"); assert.throws(() => checkSource(ownerScope), /can now hold 'payouts.approve'|can now reach/);
  const flip = base(); flip.ownerOnly.push("users.suspend"); assert.throws(() => checkSource(flip), /no longer something an AI key can reach|is now owner-only/);
  const scope = base(); scope.routes.find((r) => r.path === "/v1/admin/schemes" && r.method === "POST").scope = "schemes.activate"; assert.throws(() => checkSource(scope), /no longer something an AI key can reach|asks for the scope/);
  const gone = base(); gone.routes = gone.routes.filter((r) => r.path !== "/v1/admin/queue"); assert.throws(() => checkSource(gone), /no longer something an AI key can reach/);
  const body = base(); body.maxBody = 1048576; assert.throws(() => checkSource(body), /request size limit/);
  const rate = base(); rate.defaultRate = 600; assert.throws(() => checkSource(rate), /default calls-a-minute/);
  const few = base(); few.routes = few.routes.slice(0, 20); assert.throws(() => checkSource(few), /route table changed shape/);
  const exc = base(); exc.routes = exc.routes.filter((r) => !r.path.endsWith("/purge")); assert.throws(() => checkSource(exc), /excluded list but an AI key can no longer reach it/);
});

test("aiReachable(): admin routes with an AI scope that is not owner-only, any-key routes and the health route; nothing owner-only, user or site", () => {
  const x = base(); x.routes.push({ method: "POST", path: "/v1/admin/payouts/:id/approve", kind: "admin", scope: "payouts.approve" }, { method: "POST", path: "/v1/me/payouts", kind: "user", scope: null }, { method: "POST", path: "/v1/integration/sales", kind: "signed", scope: null });
  const r = aiReachable(x); assert.ok(r.includes("GET /v1/admin/queue") && r.includes("GET /v1/whoami") && r.includes("GET /v1/health")); assert.ok(!r.some((k) => /payouts\/:id\/approve|\/me\/|integration/.test(k)));
});

for (const [name, reason] of [["the committed manifest equals a fresh conversion of the product at the commit it names", noDir]]) {
  test(`partner: ${name}`, { skip: reason }, () => {
    const m = load(); let x; try { x = readPartnerAt(dir, m.source.commit); } catch (e) { assert.fail(`the commit ${m.source.commit} is not in the partner-circle folder (${String(e.message).slice(0, 80)}): run npm run convert:partner`); }
    assert.deepEqual(convert(x, { source: m.source, commit: m.source.commit }), m, "run npm run convert:partner: the product or the converter changed");
    assert.ok(aiReachable(x).length === F.length + Object.keys(EXCLUDED).length, "an AI key reaches exactly the functions plus the excluded list");
  });
}
