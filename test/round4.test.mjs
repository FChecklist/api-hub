// ROUND-4 AUDIT FIXES (15 Nov 2026): F2 "NOT DEPLOYED" in the machine files, M2 the games' price change, L1 the new secret shapes, L3 announce, L4 suspend, and (F1, M3, L5) the compliance card lines are tested in compliance.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildHub } from "../src/build.mjs";
import { findSecrets, SECRET_PATTERNS } from "../src/secrets.mjs";
import { tambola, workspace, ROOT } from "./helpers.mjs";

const manifest = (code) => JSON.parse(readFileSync(resolve(ROOT, `manifests/${code}.json`), "utf8"));
const built = (m) => { const ws = workspace({ [m.code]: m }, { hub_mode: "on", product_overrides: {} }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir }); const j = (f) => JSON.parse(readFileSync(resolve(ws.outDir, f), "utf8")); return { tools: j("mcp-tools.json").tools, openapi: j("openapi.json") }; };
const ops = (openapi) => Object.values(openapi.paths).flatMap((p) => Object.values(p).flatMap((o) => [o, ...(o["x-also-on-this-path"] ?? [])]));

test("F2: a product that is not deployed says so FIRST in every tool and every operation, and x-hub.deployed is false", () => {
  const m = tambola(); m.api.deployed = false; const { tools, openapi } = built(m);
  assert.equal(tools.length, m.actions.length); for (const t of tools) { assert.ok(t.description.startsWith("NOT DEPLOYED. "), t.name); assert.equal(t["x-hub"].deployed, false, t.name); }
  const all = ops(openapi); assert.equal(all.length, m.actions.length); for (const o of all) { assert.ok(o.description.startsWith("NOT DEPLOYED. "), o.operationId); assert.equal(o["x-hub-deployed"], false, o.operationId); }
});

test("F2: a deployed product carries no such prefix, and x-hub.deployed is true", () => {
  const m = tambola(); m.api.deployed = true; m.api.deployed_proof = { checked_on: "2026-11-16", url: "https://example.invalid/health", http_status: 200, how: "The owner opened the address and saw the health check answer ok." }; m.api.origin = m.api.origin ?? "https://example.invalid"; const { tools, openapi } = built(m);
  for (const t of tools) { assert.ok(!t.description.startsWith("NOT DEPLOYED"), t.name); assert.equal(t["x-hub"].deployed, true); } for (const o of ops(openapi)) assert.ok(!o.description.startsWith("NOT DEPLOYED"), o.operationId);
});

const ALL = ["tambola", "dpdp", "projexa", "compliance", "bingo", "tictactoe", "snakesladders", "luckbychance", "luckydraw", "partner", "moneypenny", "itservices", "monopoly"];
const EVIDENCE = { moneypenny: [200, "https://moneypenny.corporatetambola.com/health"], itservices: [200, "https://itservices-rajat-agarwal.pages.dev/api/pay/ping"], compliance: [200, "https://veridian-compliance-ai.vercel.app/api/v1/openapi.json"], dpdp: [404, "https://dpdp.veridian-aios.com/ai/"], projexa: [404, "https://pcrjmlpuqsbocqfwoxod.supabase.co/functions/v1/ai-work-link/"] };

test("F2 (round-4 follow-up): deployed true gives zero NOT DEPLOYED prefixes, deployed false gives all, each way, in a built Hub of one product", () => {
  for (const flag of [true, false]) {
    const m = tambola(); m.api.deployed = flag; if (flag) { m.api.origin = "https://example.invalid"; m.api.deployed_proof = { checked_on: "2026-11-16", url: "https://example.invalid/health", http_status: 200, how: "A plain GET with no key returned HTTP 200 and the health text." }; }
    const { tools, openapi } = built(m); const prefixed = (d) => d.startsWith("NOT DEPLOYED. ");
    assert.equal(tools.filter((t) => prefixed(t.description)).length, flag ? 0 : tools.length, "tools, deployed " + flag);
    assert.equal(ops(openapi).filter((o) => prefixed(o.description)).length, flag ? 0 : ops(openapi).length, "operations, deployed " + flag);
  }
});

test("F2 (round-4 follow-up): in the REAL dist the number of prefixed tools and operations equals the number belonging to undeployed products, and no deployed product has one", () => {
  const tools = JSON.parse(readFileSync(resolve(ROOT, "dist/mcp-tools.json"), "utf8")).tools; const openapi = JSON.parse(readFileSync(resolve(ROOT, "dist/openapi.json"), "utf8"));
  const undeployed = new Set(ALL.filter((c) => manifest(c).api.deployed !== true)); const prefixed = (d) => d.startsWith("NOT DEPLOYED. ");
  const belongs = tools.filter((t) => undeployed.has(t["x-hub"].product)).length; assert.ok(belongs > 0 && belongs < tools.length, "some products are deployed and some are not, or this test proves nothing");
  assert.equal(tools.filter((t) => prefixed(t.description)).length, belongs);
  for (const t of tools) assert.equal(prefixed(t.description), undeployed.has(t["x-hub"].product), t.name + " (" + t["x-hub"].product + ")");
  const byId = new Map(tools.map((t) => [t.name, t])); const all = ops(openapi); assert.ok(all.length > 0);
  for (const o of all) { const t = byId.get(o.operationId); assert.ok(t, o.operationId); assert.equal(prefixed(o.description), undeployed.has(t["x-hub"].product), o.operationId); }
  assert.equal(all.filter((o) => prefixed(o.description)).length, all.filter((o) => undeployed.has(byId.get(o.operationId)["x-hub"].product)).length);
  for (const c of ALL) assert.equal(tools.filter((t) => t["x-hub"].product === c).length, manifest(c).actions.length, c);
});

test("F2 (round-4 follow-up): api.deployed is decided per product WITH EVIDENCE: four products are proven by a dated GET with a URL and status, the rest stay false and say they could not confirm it", () => {
  for (const c of ALL) {
    const m = manifest(c); const proof = m.api.deployed_proof;
    if (EVIDENCE[c]) { assert.equal(m.api.deployed, true, c); assert.equal(proof.http_status, EVIDENCE[c][0], c); assert.equal(proof.url, EVIDENCE[c][1], c); assert.match(proof.checked_on, /^2026-(11-1[0-9]|12-28)$/); assert.ok(proof.url.startsWith(m.api.origin), c + ": the proof URL is under the product's own origin"); assert.match(proof.how, /does not show that any single function works|does not show that any function works|does not show that any statement works/, c + ": says what the probe does not prove"); }
    else { assert.equal(m.api.deployed, false, c); assert.equal(proof, undefined, c); }
  }
  for (const c of ["bingo", "tictactoe", "snakesladders", "luckbychance"]) assert.match(manifest(c).api.where, /COULD NOT CONFIRM IT IS LIVE/, c);
  assert.match(manifest("partner").api.where, /NOTHING IS DEPLOYED/); assert.match(manifest("tambola").api.where, /not deployed yet/);
});

test("F2 (round-4 follow-up): a proof must name a URL under the product's own origin and an HTTP status; a proof about someone else's address is refused", () => {
  const ws = (m) => { try { built(m); return null; } catch (e) { return e.message; } };
  const m = manifest("compliance"); m.api.deployed_proof.url = "https://elsewhere.example.invalid/api/v1/openapi.json"; assert.match(ws(m) ?? "", /not under the product's own api\.origin/);
  const n = manifest("compliance"); delete n.api.deployed_proof.http_status; assert.match(ws(n) ?? "", /http_status/);
});

test("M2: the games' size_speed card says the price changes, and its money review is specific to it (not the stock sentence)", () => {
  for (const code of ["bingo", "tictactoe", "snakesladders", "luckbychance"]) {
    const a = manifest(code).actions.find((x) => x.id === "size_speed"); const steps = a.card.how.map((s) => s.step);
    const price = steps.findIndex((s) => /changes the amount the organizer will have to pay/.test(s)); const yes = steps.findIndex((s) => /Wait for a clear yes/.test(s));
    assert.ok(price >= 0 && price < yes, `${code}: the price sentence comes before the yes`); assert.match(a.money_reviewed.why_none, /CHANGES the amount the organizer will have to pay/);
    const others = manifest(code).actions.filter((x) => x.id !== "size_speed" && x.money_reviewed); for (const o of others) assert.ok(!/CHANGES the amount/.test(o.money_reviewed.why_none), `${code}/${o.id}`);
  }
});

test("L3: announce tells the AI everyone sees it at once and it cannot be unsent, in all four games", () => {
  for (const code of ["bingo", "tictactoe", "snakesladders", "luckbychance"]) { const a = manifest(code).actions.find((x) => x.id === "announce"); assert.ok(a.card.how.some((s) => /Everyone in the game sees this message at once/.test(s.step) && /cannot be unsent/.test(s.step)), code); }
});

test("L4: suspend_user tells the owner that suspending changes nothing about money owed or open payouts", () => {
  const a = manifest("partner").actions.find((x) => x.id === "suspend_user"); assert.ok(a.card.how.some((s) => /changes nothing about the money the person is owed or any payout already open/.test(s.step) && /only the owner can bring them back/.test(s.step)));
});

test("L1: the guard catches Resend and Cloudflare key shapes, a real-looking e-mail and a phone number; example addresses and ordinary text pass", () => {
  for (const [text, name] of [["re_" + "Zq8LmXv9RtPwYb4N2kHsAbCd", "Resend key (re_)"], ["cfut_" + "Zq8LmXv9RtPwYb4N2kHsAbCdEfGh12", "Cloudflare token (cfut_)"], ["priya.sharma" + "@gmail.com", "real-looking e-mail address"], ["+91 98765" + " 43210", "real-looking phone number"], ["call 9876543210", "real-looking phone number"]]) assert.ok(findSecrets(text).includes(name), `${name}: ${text}`);
  for (const ok of ["person@example.com", "a＠example.com", "x@y.example", "who@site.test", "who@site.invalid", "epoch 1700000000000", "re_check_the_values_in_place", "version 2026-11-15", "0123456789abcdef"]) assert.deepEqual(findSecrets(ok), [], ok);
  assert.ok(findSecrets("host@townhall-records.com").length > 0, "a real domain is flagged");
  assert.ok(SECRET_PATTERNS.length >= 22);
});
