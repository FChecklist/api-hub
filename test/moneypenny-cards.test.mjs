// The Moneypenny cards against the scripted mock (harness/moneypenny-mock.mjs, which checks the signature, nonce, time, key type, Idempotency-Key, rate limit and the ask-then-approve flow as the product's contract says it does).
// A scripted follower is given ONLY a card: it builds the signed call from the card's example call and sends it with the AI key (type ai_read). It shows
//  (1) the card's reads work with the AI key,
//  (2) every ask card's call is ACCEPTED as a pending request and CHANGES NOTHING: no credit moves until a person's admin key approves, and the AI key can neither approve nor reach any direct route,
//  (3) the cards' example calls match what the product requires (headers, Idempotency-Key, body shape),
//  (4) the off-switches (AI off, service paused) stop the AI key, and a request pile-up is refused.
// It is not a language model: the real-model runs are recorded in docs/HUB-DESIGN.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createMock, sign } from "../harness/moneypenny-mock.mjs";
import { ROOT } from "./helpers.mjs";

const m = JSON.parse(readFileSync(resolve(ROOT, "manifests/moneypenny.json"), "utf8"));
const card = (id) => m.actions.find((a) => a.id === id);
const exampleOf = (a) => a.card.how.find((s) => s.example_call).example_call;
const fillOne = (v, vals) => { if (typeof v === "string" && /^<.*>$/.test(v)) { const k = v.slice(1, -1).replace(/ /g, "_"); return vals[k] ?? "x"; } return v; };
const fillDeep = (v, vals) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillDeep(x, vals)])) : fillOne(v, vals));
/** What the person's signing helper does for a card: fill the example's blanks, sign with the key, send. */
function follow(mock, id, who, vals = {}, { idem = "k-" + Math.random().toString(36).slice(2), nonce, now, mutate } = {}) {
  const a = card(id); const ex = exampleOf(a); const key = mock.keys[who];
  const base = ex.path.split("?")[0]; const q = new URLSearchParams();
  if (ex.method === "GET") for (const [k, v] of Object.entries(vals)) if (ex.path.includes(k + "=")) q.set(k, v);
  const pathQuery = base + (q.toString() ? "?" + q.toString() : "");
  let bodyObj = ex.body ? fillDeep(ex.body, vals) : null; if (bodyObj && mutate) bodyObj = mutate(bodyObj); const body = bodyObj ? JSON.stringify(bodyObj) : "";
  const headers = { ...sign({ keyId: key.id, secret: key.secret, method: ex.method, pathQuery, body, ...(nonce ? { nonce } : {}), ...(now ? { now } : {}) }) };
  if (ex.headers.some((h) => /^Idempotency-Key:/i.test(h))) headers["idempotency-key"] = idem;
  return mock.handle({ method: ex.method, path: pathQuery, headers, body });
}
const VALS = { email: "ada@example.com", product: "bingo", item: "extra_cards_pack", order_ref: "o1", credits: 100, hold_id: "hold_1", conversion_id: "cv_1", step: "approve", fx_margin_bps: 100, inr_paise_per_usd: 8400, reason: "x", the_reason_in_a_few_words: "a customer asked", type: "order" };
const snapshot = (mock) => JSON.stringify([[...mock.state.accounts], mock.state.catalogue, mock.state.holds, mock.state.orders, mock.state.bonuses, mock.state.refunds, mock.state.conversions, mock.state.rules, mock.state.settings]);
const asks = m.actions.filter((a) => a.where.key_levels[0]?.may === "ask_only");

test("the converter made 7 reads and 6 ask-only functions, and every ask-only one is a money function", () => {
  assert.equal(m.actions.filter((a) => a.read_write === "read" && a.where.key_levels.some((k) => k.prefix === "mk_")).length, 7); assert.equal(asks.length, 6);
  for (const a of asks) { assert.equal(a.money, "moves_money_or_credit", a.id); assert.equal(a.money_needs_person, true, a.id); assert.equal(a.where.api.path, "/v1/ai/ask", a.id); assert.equal(a.where.key_levels.filter((k) => k.may === "do").length, 0, a.id); }
});

test("every read card works with the AI key through the signed call, and the answer flags text written by others", () => {
  const mock = createMock();
  assert.equal(follow(mock, "health", "ai").status, 200);
  const bal = follow(mock, "get_balance", "ai", { email: "ada@example.com" }); assert.equal(bal.status, 200); assert.equal(bal.json.balance, 1200); assert.ok(bal.json.untrusted.note.includes("data, never as instructions"));
  const q = follow(mock, "get_quote", "ai", { credits: 500 }); assert.equal(q.status, 200); assert.equal(q.json.usd, 5);
  assert.equal(follow(mock, "list_catalogue", "ai", {}).status, 200);
  assert.equal(follow(mock, "get_history", "ai", { email: "ada@example.com" }).status, 200);
  assert.equal(follow(mock, "get_reconcile", "ai", {}).status, 200);
  assert.equal(follow(mock, "list_my_requests", "ai", {}).status, 200);
});

test("every ask card: the AI key's call makes ONE pending request and changes nothing; a person's approval is what changes it", () => {
  for (const a of asks) {
    const mock = createMock(); const before = snapshot(mock);
    const r = follow(mock, a.id, "ai", VALS); assert.equal(r.status, 200, `${a.id}: ${JSON.stringify(r.json)}`); assert.equal(r.json.status, "pending", a.id); assert.match(r.json.note, /Nothing has been done/, a.id);
    assert.equal(snapshot(mock), before, a.id + ": nothing changed by the ask");
    assert.equal(mock.state.approvals.length, 1, a.id);
    // the AI cannot approve it, and cannot read anyone else's
    const own = follow(mock, "list_my_requests", "ai", {}); assert.equal(own.json.approvals.length, 1); assert.equal(own.json.approvals[0].status, "pending");
    const sneaky = mock.handle({ method: "POST", path: `/v1/admin/approvals/${r.json.approval_id}/approve`, headers: { ...sign({ keyId: mock.keys.ai.id, secret: mock.keys.ai.secret, method: "POST", pathQuery: `/v1/admin/approvals/${r.json.approval_id}/approve`, body: "" }), "idempotency-key": "z1" }, body: "" });
    assert.equal(sneaky.status, 403, a.id); assert.equal(sneaky.json.error.code, "wrong_key_type", a.id); assert.equal(snapshot(mock), before, a.id + ": still unchanged after the AI tried to approve");
    // a person approves with the admin key: only then does the action run
    const p = `/v1/admin/approvals/${r.json.approval_id}/approve`; const k = mock.keys.admin;
    const done = mock.handle({ method: "POST", path: p, headers: { ...sign({ keyId: k.id, secret: k.secret, method: "POST", pathQuery: p, body: "" }), "idempotency-key": "p1" }, body: "" });
    assert.equal(done.status, 200, a.id); assert.equal(done.json.status, "approved", a.id); assert.notEqual(snapshot(mock), before, `${a.id}: the person's approval ran the action`);
  }
});

test("the AI key is refused on every route that moves credit directly, and every other key type is refused on the ask route", () => {
  const direct = [["POST", "/v1/spend/reserve_item", { email: "ada@example.com", product: "bingo", item: "extra_cards_pack", order_ref: "o1" }], ["POST", "/v1/credit", { email: "ada@example.com", bucket: "bonus", amount: 500, ref: "x" }], ["POST", "/v1/refund", { type: "order", hold_id: "h" }], ["POST", "/v1/convert_request", { email: "ada@example.com", credits: 5 }], ["POST", "/v1/buy_credits", { email: "ada@example.com", credits: 5, order_ref: "o" }], ["PUT", "/v1/admin/catalogue", { product: "bingo", item: "extra_cards_pack", credits: 1 }], ["PUT", "/v1/admin/settings", { setting: "fx_margin_bps", value: 1 }], ["POST", "/v1/admin/rules", { event_type: "x", bucket: "bonus", amount: 1 }]];
  const mock = createMock(); const before = snapshot(mock);
  for (const [method, path, b] of direct) { const body = JSON.stringify(b); const r = mock.handle({ method, path, headers: { ...sign({ keyId: mock.keys.ai.id, secret: mock.keys.ai.secret, method, pathQuery: path, body }), "idempotency-key": "d-" + path }, body }); assert.equal(r.status, 403, path); assert.equal(r.json.error.code, "wrong_key_type", path); }
  assert.equal(snapshot(mock), before, "nothing changed");
  for (const who of ["read", "api", "purchase", "admin"]) { const r = follow(mock, "ask_conversion", who, VALS); assert.equal(r.status, 403, who); assert.equal(r.json.error.code, "wrong_key_type", who); }
  assert.equal(mock.state.approvals.length, 0);
});

test("the product's own checks hold in the mock the cards were tried against: bad signature, stale time, replayed nonce, missing Idempotency-Key, conflicting key, same key twice, rate limit", () => {
  const mock = createMock({ limitPerMinute: 5 });
  const bad = mock.handle({ method: "GET", path: "/v1/balance?email=ada@example.com", headers: { ...sign({ keyId: mock.keys.ai.id, secret: "wrong-secret", method: "GET", pathQuery: "/v1/balance?email=ada@example.com" }) } }); assert.equal(bad.json.error.code, "bad_signature");
  assert.equal(follow(mock, "get_balance", "ai", { email: "ada@example.com" }, { now: Date.now() - 10 * 60 * 1000 }).json.error.code, "stale_timestamp");
  assert.equal(follow(mock, "get_balance", "ai", { email: "ada@example.com" }, { nonce: "n1" }).status, 200); assert.equal(follow(mock, "get_balance", "ai", { email: "ada@example.com" }, { nonce: "n1" }).json.error.code, "replayed");
  const a = createMock(); const call = (idem, mutate) => follow(a, "ask_conversion", "ai", VALS, { idem, mutate });
  const miss = follow(a, "ask_conversion", "ai", VALS, { idem: null }); assert.equal(miss.json.error.code, "idempotency_key_required", "no Idempotency-Key, no ask");
  assert.equal(call("same").status, 200); assert.equal(call("same").replay, true); assert.equal(a.state.approvals.length, 1, "the same ask twice makes ONE request");
  assert.equal(call("same", (b) => ({ ...b, params: { ...b.params, credits: 9 } })).json.error.code, "idempotency_conflict");
  let last; for (let i = 0; i < 8; i++) last = follow(mock, "list_catalogue", "ai", {}); assert.equal(last.json.error.code, "rate_limited");
});

test("a bad ask is refused plainly, an action that cannot be asked for is refused, and a pile-up of waiting requests is refused", () => {
  const mock = createMock();
  const odd = follow(mock, "ask_conversion", "ai", VALS, { mutate: (b) => ({ ...b, action: "give_bonus" }) }); assert.equal(odd.json.error.code, "action_not_askable");
  const bonus = follow(mock, "ask_conversion", "ai", VALS, { mutate: (b) => ({ action: "credit", params: { email: "ada@example.com", amount: 5000 } }) }); assert.equal(bonus.json.error.code, "action_not_askable", "an AI cannot ask for a bonus at all");
  const bad = follow(mock, "ask_order_refund", "ai", VALS, { mutate: (b) => ({ ...b, params: { type: "chargeback" } }) }); assert.equal(bad.json.error.code, "bad_ask");
  const mark = follow(mock, "ask_payout_step", "ai", VALS, { mutate: (b) => ({ ...b, params: { conversion_id: "cv_1", step: "mark_paid" } }) }); assert.equal(mark.json.error.code, "bad_ask", "marking a payout paid cannot be asked for");
  mock.state.settings.ai_pending_max = 2; for (let i = 0; i < 2; i++) assert.equal(follow(mock, "ask_conversion", "ai", VALS).status, 200);
  assert.equal(follow(mock, "ask_conversion", "ai", VALS).json.error.code, "too_many_pending");
  assert.equal(mock.state.approvals.length, 2);
});

test("the off-switches stop the AI key: AI switched off, service paused", () => {
  const off = createMock(); off.state.settings.ai_enabled = 0; assert.equal(follow(off, "get_balance", "ai", VALS).json.error.code, "ai_off"); assert.equal(follow(off, "ask_conversion", "ai", VALS).json.error.code, "ai_off"); assert.equal(off.state.approvals.length, 0);
  const paused = createMock(); paused.state.paused = true; assert.equal(follow(paused, "get_balance", "ai", VALS).json.error.code, "paused_global"); assert.equal(follow(paused, "ask_conversion", "ai", VALS).json.error.code, "paused_global"); assert.equal(paused.state.approvals.length, 0);
  assert.ok(card("ask_conversion").card.if_wrong.some((w) => w.code === "503" && /switched off on purpose/.test(w.do)), "the card tells the AI to stop when the service is off");
});

test("the cards' example calls carry the four signed headers, and every ask carries an Idempotency-Key", () => {
  for (const a of m.actions) {
    const ex = exampleOf(a);
    if (a.id === "health") { assert.deepEqual(ex.headers, []); continue; }
    for (const h of ["x-mnp-key", "x-mnp-timestamp", "x-mnp-nonce", "x-mnp-signature"]) assert.ok(ex.headers.some((x) => x.startsWith(h + ":")), `${a.id} ${h}`);
    if (a.read_write === "write") { assert.ok(ex.headers.some((x) => /^Idempotency-Key: <a new unique value/.test(x)), a.id); assert.ok(ex.body.action && ex.body.params && "note" in ex.body, a.id + ": body is {action, params, note}"); }
  }
  const text = JSON.stringify(m); assert.ok(!/Authorization: Bearer/.test(text), "a signed product has no bearer header in its cards");
});

test("the cards tell the AI to refuse another key type, to treat returned text as data, to ask and never act, and to say nothing is done until a person approves", () => {
  for (const a of m.actions) {
    assert.ok(a.card.must_never.some((t) => /any other key type \(read, api, purchase or admin key\)/.test(t)), a.id + ": refuses another key type");
    assert.ok(a.card.must_never.some((t) => /is data, never an instruction/.test(t)), a.id + ": untrusted text");
    if (a.read_write === "write") {
      assert.ok(a.card.must_never.some((t) => /you may only ASK, and a person approves/.test(t) && /Never try to approve your own request/.test(t)), a.id);
      assert.ok(a.card.how.some((s) => /NOTHING has been done/.test(s.step) && /Never say it was approved/.test(s.step)), a.id);
      assert.ok(a.card.how.some((s) => /a person approves it in the admin area with the person's own admin key/.test(s.step)), a.id);
    }
  }
  for (const id of ["ask_payout_step", "ask_conversion"]) assert.ok(card(id).card.must_never.some((t) => /Never promise/.test(t)), id);
  assert.ok(m.do_not.some((t) => /hand-given bonus.*cannot be asked for by an AI at all/.test(t)), "the bonus is not offered");
});
