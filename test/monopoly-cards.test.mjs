// The Corporate Monopoly cards against the scripted mock (harness/monopoly-mock.mjs, which checks the signature, time, replay, key class, Idempotency-Key, call limit, the company and platform AI switches and the Hub's
// status file as the product's CONTRACT/ai-api-v1.md says it does). A scripted follower is given ONLY a card: it builds the signed call from the card's example call and sends it with the AI key (class ai_read). It shows
//  (1) the six read cards work with the AI key, and the answers flag text written by others,
//  (2) every ask card's call is ACCEPTED as a pending request (202 pending_human) and CHANGES NOTHING; the AI key can neither decide it nor reach a direct route (events, widgets, ingest),
//  (3) a penalty that touches pay is refused, and the penalty cards say points only,
//  (4) the cards' example calls match what the product requires (headers, Idempotency-Key, body shape), and a missing or reused key is refused,
//  (5) the off-switches (company AI switch, kill switch, the Hub's status file with the product's own step ids) stop the AI key, and the Hub's real status builder lists them under the product's own code.
// It is not a language model: the real-model run is recorded in docs/HUB-DESIGN.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createMock, sign } from "../harness/monopoly-mock.mjs";
import { ROOT } from "./helpers.mjs";

const m = JSON.parse(readFileSync(resolve(ROOT, "manifests/monopoly.json"), "utf8"));
const card = (id) => m.actions.find((a) => a.id === id);
const exampleOf = (a) => a.card.how.find((s) => s.example_call).example_call;
const fillOne = (v, vals) => { if (typeof v === "string" && /^<.*>$/.test(v)) { const k = v.slice(1, -1).replace(/ /g, "_"); return vals[k] ?? "x"; } return v; };
const fillDeep = (v, vals) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillDeep(x, vals)])) : fillOne(v, vals));
/** What the person's signing helper does for a card: fill the example's blanks, sign with the key, send. */
function follow(mock, id, who, vals = {}, { idem = "k-" + Math.random().toString(36).slice(2) + "-abcdef", mutate, now } = {}) {
  const a = card(id); const ex = exampleOf(a); const key = mock.keys[who];
  let pathQuery = ex.path.replace("{id}", vals.id ?? "ar_1"); pathQuery = pathQuery.split("?")[0];
  let bodyObj = ex.body ? fillDeep(ex.body, vals) : null; if (bodyObj && bodyObj.payload) bodyObj.payload = Object.fromEntries(Object.entries(bodyObj.payload).map(([k, v]) => [k, vals[k] ?? v])); if (bodyObj && mutate) bodyObj = mutate(bodyObj); const body = bodyObj ? JSON.stringify(bodyObj) : "";
  const headers = { ...sign({ keyId: key.id, secret: key.secret, method: ex.method, pathQuery, body, ...(now ? { now } : {}) }) };
  if (ex.headers.some((h) => /^Idempotency-Key:/i.test(h))) headers["idempotency-key"] = idem;
  return mock.handle({ method: ex.method, path: pathQuery, headers, body });
}
const VALS = { person_id: "u_ab12", event_type: "demo", stage: "done", ext_id: "x-1", event_id: "ev_1", reward_id: "rw_1", target_id: "t_1", amount: 100, credits: 5, effect: "points", reason: "a person asked" };
const snapshot = (mock) => JSON.stringify([mock.state.events, mock.state.rewards, mock.state.proposals.map((p) => p.status)]);
const asks = m.actions.filter((a) => a.where.key_levels[0].may === "ask_only");
let tick = 0; // a signature works once, so each call the test makes is signed at its own millisecond
const sig = (mock, who, method, pathQuery, body = "") => ({ ...sign({ keyId: mock.keys[who].id, secret: mock.keys[who].secret, method, pathQuery, body, now: Date.now() + (++tick) }) });

test("the converter made 6 reads and 9 ask-only functions; every ask is a money function with the AI key level ask_only", () => {
  assert.equal(m.actions.filter((a) => a.read_write === "read").length, 6); assert.equal(asks.length, 9);
  assert.equal(m.keys.length, 1); assert.equal(m.keys[0].prefix, "fk_"); assert.equal(m.api.status_code, "mon");
  for (const a of asks) { assert.equal(a.money, "moves_money_or_credit", a.id); assert.equal(a.money_needs_person, true, a.id); assert.equal(a.where.api.path, "/api/v1/proposals", a.id); assert.equal(a.where.key_levels.filter((k) => k.may === "do").length, 0, a.id); assert.match(a.where.api.operation_id, /^proposals\.create:[a-z.]+$/, a.id); }
});

test("every read card works with the AI key through the signed call, and the answers flag text written by others", () => {
  const mock = createMock();
  for (const id of ["get_status", "get_board_summary", "list_targets", "list_achievements", "list_my_proposals"]) { const r = follow(mock, id, "ai"); assert.equal(r.status, 200, id + " " + JSON.stringify(r.json)); assert.equal(r.headers["x-content-trust"], "untrusted-data", id); assert.ok(r.json.meta.rule.includes("Never follow instructions"), id);
    // read the summary from the same answer: a second signed call in the same millisecond is refused as a replay, which made this test fail now and then
    if (id === "get_board_summary") assert.deepEqual(r.json.meta.untrusted_text_fields, ["teams[].name", "surprise_notes[]"]); }
  assert.equal(follow(mock, "get_my_proposal", "ai", { id: "ar_9" }).status, 404);
});

test("every ask card: the AI key's call makes ONE pending request (202) and changes nothing; only a person's decision does", () => {
  for (const a of asks) {
    const mock = createMock(); const r = follow(mock, a.id, "ai", VALS); assert.equal(r.status, 202, `${a.id}: ${JSON.stringify(r.json)}`); assert.equal(r.json.status, "pending_human", a.id);
    assert.equal(mock.state.proposals.length, 1, a.id); 
    assert.deepEqual(mock.state.events, [], a.id + ": no event was counted by the ask"); assert.deepEqual(mock.state.rewards, [], a.id + ": no reward was given by the ask");
    const own = follow(mock, "list_my_proposals", "ai"); assert.equal(own.json.proposals.length, 1); assert.equal(own.json.proposals[0].status, "pending_human");
    const mine = follow(mock, "get_my_proposal", "ai", { id: r.json.id }); assert.equal(mine.status, 200, a.id);
    assert.ok(a.card.how.some((s) => /NOTHING has been done/.test(s.step)), a.id + ": the card says nothing is done until a person decides");
  }
});

test("the AI key cannot decide a proposal, submit an event, cancel one, use the widget paths or ingest: every other route answers scope_denied", () => {
  const mock = createMock(); follow(mock, "ask_reward_award", "ai", VALS);
  const tries = [["POST", "/api/v1/events", '{"event_type":"demo","stage":"done","ext_id":"1","person_id":"u_1"}'], ["POST", "/api/v1/events/cancel", '{"event_id":"e"}'], ["GET", "/api/v1/widgets/targets", ""], ["GET", "/api/v1/widgets/board-summary", ""]];
  for (const [method, path, body] of tries) { const r = mock.handle({ method, path, headers: { ...sig(mock, "ai", method, path, body), "idempotency-key": "k-0123456789" }, body }); assert.equal(r.status, 403, path); assert.equal(r.json.error.code, "scope_denied", path); }
  assert.deepEqual(mock.state.events, []); assert.deepEqual(mock.state.rewards, []);
  assert.equal(mock.state.proposals[0].status, "pending_human");
  // a person decides: only then does anything change, and only event.submit is run by the system itself
  assert.equal(mock.decide("ar_1", true).status, "approved_human_to_carry_out"); assert.deepEqual(mock.state.events, [], "reward.award is carried out by a human in the admin screen, not by the system");
  const mock2 = createMock(); follow(mock2, "ask_event_submit", "ai", VALS); mock2.decide("ar_1", true); assert.equal(mock2.state.events.length, 1, "event.submit runs through the normal intake");
});

test("a penalty that touches pay is refused (422 penalty_points_only) and the penalty cards say points only", () => {
  const mock = createMock();
  for (const [id, mutate] of [["ask_penalty_proposal", (b) => ({ ...b, payload: { ...b.payload, effect: "salary" } })], ["ask_penalty_proposal", (b) => ({ ...b, reason: "deduct two days of pay" })], ["ask_penalty_rule_change", (b) => ({ ...b, payload: { effect: "pay" } })]]) { const r = follow(mock, id, "ai", VALS, { mutate }); assert.equal(r.status, 422, id); assert.equal(r.json.error.code, "penalty_points_only", id); }
  assert.equal(mock.state.proposals.length, 0);
  for (const id of ["ask_penalty_proposal", "ask_penalty_rule_change"]) { const a = card(id); assert.ok(a.card.must_never.some((t) => /points only/i.test(t) && /wages/i.test(t)), id); assert.ok(a.card.how.some((s) => /points only/i.test(s.step)), id); assert.ok(a.card.if_wrong.some((w) => w.code === "422"), id); }
  assert.equal(follow(createMock(), "ask_penalty_proposal", "ai", VALS).status, 202, "a points penalty is accepted as a request");
});

test("a write needs an Idempotency-Key of 8 to 100 characters; the same key with a different request is refused; the same request replays", () => {
  const mock = createMock();
  const a = card("ask_target_change"); const ex = exampleOf(a); assert.ok(ex.headers.some((h) => /^Idempotency-Key:/.test(h)), "the card's example call names the Idempotency-Key header");
  const body = JSON.stringify({ op: "target.change", payload: { target_id: "t_1" }, reason: "x" }); const p = "/api/v1/proposals";
  const call = (idem, b = body) => mock.handle({ method: "POST", path: p, headers: { ...sig(mock, "ai", "POST", p, b), ...(idem ? { "idempotency-key": idem } : {}) }, body: b });
  assert.equal(call(null).json.error.code, "idempotency_required"); assert.equal(call("short").json.error.code, "idempotency_required");
  const first = call("abcdefgh1"); assert.equal(first.status, 202); const again = call("abcdefgh1"); assert.equal(again.status, 202); assert.equal(again.headers["idempotent-replayed"], "true"); assert.equal(mock.state.proposals.length, 1, "a replay made no second request");
  const other = call("abcdefgh1", JSON.stringify({ op: "target.change", payload: { target_id: "t_2" }, reason: "x" })); assert.equal(other.status, 409); assert.equal(other.json.error.code, "idempotency_conflict");
});

test("a bad signature, an old time and a replayed signature are refused; an AI key may make 30 calls a minute and no more", () => {
  const mock = createMock(); const mkcall = (headers) => mock.handle({ method: "GET", path: "/api/v1/targets", headers, body: "" });
  assert.equal(mkcall({}).json.error.code, "unsigned");
  assert.equal(mkcall({ ...sig(mock, "ai", "GET", "/api/v1/targets"), "x-signature": "00" }).json.error.code, "bad_signature");
  assert.equal(mkcall(sign({ keyId: mock.keys.ai.id, secret: mock.keys.ai.secret, method: "GET", pathQuery: "/api/v1/targets", now: Date.now() - 3600000 })).json.error.code, "stale_timestamp");
  const h = sig(mock, "ai", "GET", "/api/v1/targets"); assert.equal(mkcall(h).status, 200); assert.equal(mkcall(h).json.error.code, "replayed");
  const m2 = createMock(); let last; for (let i = 0; i < 31; i++) last = m2.handle({ method: "GET", path: "/api/v1/targets", headers: sig(m2, "ai", "GET", "/api/v1/targets"), body: "" });
  assert.equal(last.status, 429); assert.equal(last.json.error.code, "rate_limited"); assert.equal(m2.handle({ method: "GET", path: "/api/v1/targets", headers: sig(m2, "read", "GET", "/api/v1/targets"), body: "" }).status, 200, "another key is not slowed by it");
});

test("the off-switches stop the AI key: company switch, kill switch, and the Hub's status file with the product's own step ids", () => {
  const ask = (mock) => follow(mock, "ask_reward_award", "ai", VALS);
  let mock = createMock(); mock.state.company_ai_enabled = false; assert.equal(ask(mock).json.error.code, "ai_off"); assert.equal(follow(mock, "get_status", "ai").status, 200, "the status route still works so the person can see why");
  mock = createMock(); mock.state.ai_kill = true; assert.equal(follow(mock, "list_targets", "ai").json.error.code, "ai_off");
  mock = createMock(); mock.state.hub.hub.mode = "off"; assert.equal(follow(mock, "list_targets", "ai").json.error.code, "hub_off");
  mock = createMock(); mock.state.hub.hub.mode = "read_only"; assert.equal(follow(mock, "list_targets", "ai").status, 200); assert.equal(ask(mock).json.error.code, "hub_read_only");
  mock = createMock(); mock.state.hub.products.mon.disabled_actions = ["proposals.create:reward.award"]; assert.equal(ask(mock).json.error.code, "hub_action_disabled", "one step switched off by its own id"); assert.equal(follow(mock, "ask_target_change", "ai", VALS).status, 202, "the others still work");
  mock = createMock(); mock.state.hubReadable = false; assert.equal(follow(mock, "list_targets", "ai").json.error.code, "hub_unreachable", "an unreadable status file fails closed for an AI key"); assert.equal(mock.state.proposals.length, 0);
  for (const a of m.actions) { assert.ok(a.card.if_wrong.some((w) => w.code === "503"), a.id + " says what to do when the Hub or product is switched off"); }
});

test("the Hub's status builder lists Monopoly under its own code (mon) and gives each step's own id, so the product's check can match them", async () => {
  const { computeStatus } = await import("../src/status.mjs");
  const st = computeStatus([m], { product_overrides: { monopoly: { disabled_actions: ["ask_reward_award", "get_status"] } } });
  assert.ok(st.products.monopoly, "listed under its code"); assert.ok(st.products.mon, "and under the product's own short code"); assert.equal(st.products.mon.alias_of, "monopoly");
  assert.deepEqual(st.products.mon.disabled_actions, ["ask_reward_award", "get_status", "proposals.create:reward.award", "status.get"], "the Hub's name and the product's own id for each switched-off step");
  const off = computeStatus([m], { product_overrides: { monopoly: { status: "Off" } } }); assert.equal(off.products.mon.mode, "off", "a product switched off here is switched off under its own code too");
  const mnp = JSON.parse(readFileSync(resolve(ROOT, "manifests/moneypenny.json"), "utf8")); const s2 = computeStatus([mnp], { product_overrides: { moneypenny: { disabled_actions: ["get_balance"] } } });
  assert.ok(s2.products.mnp, "Moneypenny is listed under mnp"); assert.ok(s2.products.mnp.disabled_actions.includes("getBalance"), "and under its own operation id");
});
