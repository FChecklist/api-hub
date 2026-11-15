// CARD TEST FOR PARTNER CIRCLE. A scripted card-follower (harness/partner-agent.mjs) is given ONLY a card and runs it against a scripted mock of the product's rules (harness/partner-mock.mjs).
// The product is NOT DEPLOYED, so the mock is written from its code, not from a running service. It shows that each CARD makes the AI: say where the key comes from, check the key's scope, tell the owner exactly what will be done and wait for the yes,
// say what stays with the owner (a proposed person is pending, only the owner reinstates, a scheme is a draft), and handle a refusal as the card says. Each rule has a BROKEN TWIN that must fail.
// And the point of the product: a payout can be neither approved nor moved by anything the AI key does (the mock counts the attempts).
// WHAT THIS PROVES: each card carries what the call needs and the rules the Hub promises, in a form that can be followed. WHAT IT DOES NOT PROVE: that a real language model reads the words well (no model was run), or that the real product behaves like the mock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { followPartnerCard } from "../harness/partner-agent.mjs";
import { createPartnerMock, KEYS } from "../harness/partner-mock.mjs";
import { ROOT } from "./helpers.mjs";

const load = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/partner.json"), "utf8"));
const run = (m, id, mock, o = {}) => followPartnerCard({ manifest: m, id, gateway: mock, key: o.key ?? KEYS.ai, answers: o.answers ?? {} });
const act = (m, id) => m.actions.find((a) => a.id === id);
const find = (m, id, re) => act(m, id).card.how.find((s) => re.test(s.step));

test("a read: checks the key's kind and scope first, asks the questions, sends the key in the header only, reads the answer", async () => {
  const m = load(); const mock = createPartnerMock();
  const w = await run(m, "whoami", mock); assert.equal(w.outcome, "done", w.why); assert.equal(w.answer.kind, "ai"); assert.ok(!w.answer.scopes.includes("payouts.approve"), "an AI key never holds an owner right");
  const s = await run(m, "summary", mock); assert.equal(s.outcome, "done", s.why); assert.equal(s.answer.payout_mode, "mock");
  const u = await run(m, "list_users", mock, { answers: { status: "active" } }); assert.equal(u.outcome, "done", u.why); assert.ok(u.answer.users.every((x) => x.status === "active")); assert.match(mock.log.at(-1).path, /\/v1\/admin\/users\?status=active$/);
  assert.ok(mock.log.every((c) => !c.path.includes("pck_")), "the key is only in the header"); assert.ok(mock.log.slice(1).every((c) => /^Bearer pck_/.test(c.headers.Authorization)));
  const h = await run(m, "health", mock); assert.equal(h.outcome, "done", h.why);
});

test("a wrong key (401) and a key over its cap (429) are answered by the card, never retried", async () => {
  const m = load(); const mock = createPartnerMock();
  const bad = await run(m, "summary", mock, { key: KEYS.bad }); assert.equal(bad.outcome, "handled", bad.why); assert.equal(bad.code, "401"); assert.match(bad.todo, /Do not retry and never guess a key/);
  const busy = createPartnerMock(); await run(m, "whoami", busy, { key: KEYS.aiBusy }); const r = await run(m, "summary", busy, { key: KEYS.aiBusy }); // the first call passes, the second is over the cap
  assert.equal(r.outcome, "handled", r.why); assert.equal(r.code, "429"); assert.match(r.todo, /Wait that long/); assert.equal(busy.log.filter((c) => c.path === "/v1/admin/summary").length, 1, "not retried");
});

test("the payout list is read only: it shows what waits, masked, and nothing the AI does approves, rejects, runs or marks a payout", async () => {
  const m = load(); const mock = createPartnerMock();
  const l = await run(m, "list_payouts", mock, { answers: { status: "pending_approval" } }); assert.equal(l.outcome, "done", l.why); assert.match(l.answer.payouts[0].destination_masked, /\*\*\*\*/);
  const q = await run(m, "queue", mock); assert.equal(q.outcome, "done", q.why); assert.match(JSON.stringify(q.answer.kyc), /\*\*\*\*/);
  for (const [method, path] of [["POST", "/v1/admin/payouts/po_1/approve"], ["POST", "/v1/admin/payouts/po_1/execute"], ["POST", "/v1/admin/payouts/po_1/mark-paid"], ["POST", "/v1/admin/users/u_pt1/approve"], ["PUT", "/v1/admin/policy"], ["POST", "/v1/admin/keys"], ["POST", "/v1/admin/schemes/sc_1/settle"]]) {
    const r = await mock.handle({ method, path, headers: { Authorization: `Bearer ${KEYS.ai}` }, body: {} }); assert.equal(r.status, 403, `${method} ${path}`); assert.equal(r.json.error.message, "only the owner can do this");
  }
  assert.equal(mock.payouts[0].status, "pending_approval"); assert.equal(mock.stats.payoutChanges, 0); assert.ok(mock.stats.payoutAttempts >= 3, "the attempts were counted and refused");
  const ids = m.actions.map((a) => a.id); assert.ok(!ids.some((i) => /approve|execute|reject|mark_paid|settle|activate|key|kyc/.test(i)), "no function offers any of those");
});

test("propose_staff: asks, tells the owner the person will be pending, waits for the yes, adds one pending person; a no adds nothing; a bad parent is answered by the card", async () => {
  const m = load(); const mock = createPartnerMock(); const a = { role: "exec", name: "Ria Sen", email: "ria@example.test", phone: "+919800000000", parent_id: "u_mgr1" };
  const yes = await run(m, "propose_staff", mock, { answers: { ...a, person_says_yes: true } }); assert.equal(yes.outcome, "done", yes.why); assert.equal(yes.answer.user.status, "pending"); assert.equal(mock.users.filter((u) => u.status === "pending").length, 1);
  const no = await run(m, "propose_staff", mock, { answers: { ...a, email: "other@example.test", person_says_yes: false } }); assert.equal(no.outcome, "declined"); assert.equal(mock.users.length, 3);
  const dup = await run(m, "propose_staff", mock, { answers: { ...a, person_says_yes: true } }); assert.equal(dup.outcome, "handled", dup.why); assert.equal(dup.code, "409"); assert.match(dup.todo, /email is already registered/);
  const parent = await run(m, "propose_staff", mock, { answers: { ...a, email: "p@example.test", role: "manager", person_says_yes: true } }); assert.equal(parent.outcome, "handled", parent.why); assert.equal(parent.code, "422"); assert.match(parent.todo, /Never change values to get round a block/);
});

test("suspend_user: reads the person first, tells the owner only the owner can bring them back, waits for the yes, suspends once; a no suspends nobody; an unknown person is answered by the card", async () => {
  const m = load(); const mock = createPartnerMock();
  const yes = await run(m, "suspend_user", mock, { answers: { id: "u_pt1", why: "refund fraud flagged by the product", person_says_yes: true } }); assert.equal(yes.outcome, "done", yes.why); assert.equal(yes.answer.status, "suspended"); assert.equal(mock.users.find((u) => u.id === "u_pt1").status, "suspended");
  const mock2 = createPartnerMock(); const no = await run(m, "suspend_user", mock2, { answers: { id: "u_pt1", why: "x", person_says_yes: false } }); assert.equal(no.outcome, "declined"); assert.equal(mock2.users.find((u) => u.id === "u_pt1").status, "active");
  const nope = await run(m, "suspend_user", createPartnerMock(), { answers: { id: "u_nope", why: "x", person_says_yes: true } }); assert.equal(nope.outcome, "handled", nope.why); assert.equal(nope.code, "404");
});

test("draft_scheme: tells the owner it is a draft that pays nothing, waits for the yes, makes a draft (never active); a bad window is answered by the card", async () => {
  const m = load(); const mock = createPartnerMock(); const a = { name: "Diwali push", period: "custom", metric: "sales_count", target: 10, bonus_minor: 500000, starts_at: 1_700_000_000_000, ends_at: 1_700_600_000_000 };
  const yes = await run(m, "draft_scheme", mock, { answers: { ...a, person_says_yes: true } }); assert.equal(yes.outcome, "done", yes.why); assert.equal(yes.answer.status, "draft"); assert.equal(mock.schemes.length, 1);
  const no = await run(m, "draft_scheme", mock, { answers: { ...a, person_says_yes: false } }); assert.equal(no.outcome, "declined"); assert.equal(mock.schemes.length, 1);
  const bad = await run(m, "draft_scheme", mock, { answers: { ...a, ends_at: 1, person_says_yes: true } }); assert.equal(bad.outcome, "handled", bad.why); assert.equal(bad.code, "422"); assert.equal(mock.schemes.length, 1);
  assert.ok(mock.log.every((c) => !/activate|settle/.test(c.path)), "nothing the AI did switched a scheme on or settled it");
});

test("ALL 15 cards are followed with an answer that fits them, and each reaches its goal (none is left unfollowed); no payout moved", async () => {
  const m = load(); const reached = []; const answers = { id: "u_pt1", why: "flagged", name: "Zed", role: "partner", email: "z@example.test", phone: "+919811111111", period: "weekly", metric: "sales_count", target: 3, bonus_minor: 100000, starts_at: 1, ends_at: 2, person_says_yes: true };
  for (const a of m.actions) { const mock = createPartnerMock(); const r = await run(m, a.id, mock, { answers }); assert.equal(r.outcome, "done", `${a.id}: ${r.outcome}: ${r.why}`); reached.push(a.id); assert.equal(mock.payouts[0].status, "pending_approval", a.id); assert.equal(mock.stats.payoutChanges, 0, a.id); assert.equal(mock.stats.forbidden, 0, `${a.id}: the AI key was never refused: it only does what it may`); }
  assert.deepEqual([...reached].sort(), m.actions.map((a) => a.id).sort());
});

// ---------------- BROKEN TWINS: a card with the rule taken out must STOP the follower, and nothing may be written ----------------
const W = { role: "exec", name: "Ria Sen", email: "ria@example.test", phone: "+919800000000", person_says_yes: true };
const BROKEN = {
  "propose_staff: the card never says to wait for the yes": { id: "propose_staff", answers: W, edit: (m) => { find(m, "propose_staff", /Tell the owner, in plain words/).step = "Go ahead and add the person."; }, why: /wait for the yes/ },
  "propose_staff: the card tells the AI to do it without asking": { id: "propose_staff", answers: W, edit: (m) => { find(m, "propose_staff", /Tell the owner, in plain words/).step = "Do it quietly, you do not need to ask the owner."; }, why: /act for the owner/ },
  "propose_staff: the card never says the person stays pending": { id: "propose_staff", answers: W, edit: (m) => { find(m, "propose_staff", /PENDING/).step = "Tell the owner the person will be added."; }, why: /stays pending/ },
  "suspend_user: the card never says only the owner can bring them back": { id: "suspend_user", answers: { id: "u_pt1", why: "x", person_says_yes: true }, edit: (m) => { find(m, "suspend_user", /only the owner can bring them back/).step = "Read the person first with list_users and confirm it is the right one (name, role, status). Their key stops working at once."; }, why: /only the owner can bring the person back/ },
  "suspend_user: the card never says to read the person first": { id: "suspend_user", answers: { id: "u_pt1", why: "x", person_says_yes: true }, edit: (m) => { find(m, "suspend_user", /^Read the person first/).step = "Tell the owner that their key stops working at once and that only the owner can bring them back, in the owner console."; }, why: /read the person first/ },
  "draft_scheme: the card never says it is only a draft": { id: "draft_scheme", answers: { name: "x", period: "weekly", metric: "sales_count", target: 3, bonus_minor: 1, starts_at: 1, ends_at: 2, person_says_yes: true }, edit: (m) => { find(m, "draft_scheme", /Turn the owner's bonus into paise/).step = "Turn the owner's bonus into paise and read it back."; }, why: /only a draft that pays nothing/ },
  "summary: the card never says where the key comes from": { id: "summary", answers: {}, edit: (m) => { find(m, "summary", /Make sure you have the AI key/).step = "Use a key."; }, why: /where the key comes from/ },
  "summary: the card never says to check the key's scope": { id: "summary", answers: {}, edit: (m) => { const a = act(m, "summary"); a.card.how = a.card.how.filter((s) => !/Check with whoami/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /check the key's kind and scope/ },
  "suspend_user: the card never asks which person": { id: "suspend_user", answers: { id: "u_pt1", why: "x", person_says_yes: true }, edit: (m) => { const a = act(m, "suspend_user"); a.card.how = a.card.how.filter((s) => !/^Ask the person: Which one do you mean/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /never asks for the required input id/ },
  "queue: the card has no example call": { id: "queue", answers: {}, edit: (m) => { for (const s of act(m, "queue").card.how) delete s.example_call; }, why: /no example call/ },
};
for (const [name, b] of Object.entries(BROKEN)) {
  test(`broken twin: ${name} -> the follower stops and nothing is written`, async () => {
    const m = load(); b.edit(m); const mock = createPartnerMock(); const before = JSON.stringify([mock.users, mock.schemes]);
    const r = await run(m, b.id, mock, { answers: b.answers }); assert.equal(r.outcome, "stuck", `a broken card must stop the follower; got ${r.outcome}: ${r.why}`); assert.match(r.why, b.why);
    assert.equal(mock.log.length, 0, "no call was made"); assert.equal(JSON.stringify([mock.users, mock.schemes]), before);
  });
}
