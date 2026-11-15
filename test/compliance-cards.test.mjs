// CARD TEST FOR THE COMPLIANCE FUNCTIONS. A scripted card-follower (harness/compliance-agent.mjs) is given ONLY a card and runs it against a scripted mock of the Veridian public API (harness/compliance-mock.mjs).
// The mock is as permissive as the product's change tools: they write at once, with no confirmation and no history of the old status. So these tests show that it is the CARD that makes the AI check the write scope,
// say exactly what it will do, wait for the person's yes, read the old status first, and set completed only when the person says the filing was made. Each rule has a BROKEN TWIN that must fail.
// WHAT THIS PROVES: each card carries what the call needs and the rules the Hub promises, in a form that can be followed. WHAT IT DOES NOT PROVE: that a real language model reads the words well (no model was run),
// or that the real product behaves like the mock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { followComplianceCard } from "../harness/compliance-agent.mjs";
import { createComplianceMock, KEYS } from "../harness/compliance-mock.mjs";
import { ROOT } from "./helpers.mjs";

const cm = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/compliance.json"), "utf8"));
const run = (m, id, mock, o = {}) => followComplianceCard({ manifest: m, id, gateway: mock, key: KEYS.read, ...o });
const find = (m, id, re) => m.actions.find((a) => a.id === id).card.how.find((s) => re.test(s.step));
const act = (m, id) => m.actions.find((a) => a.id === id);

test("a read: asks the questions, sends the key in the header only, and reads the answer", async () => {
  const mock = createComplianceMock(); const r = await run(cm(), "list_compliance_items", mock, { answers: { status: "pending" } });
  assert.equal(r.outcome, "done", r.why); assert.equal(r.answer.items[0].id, "C1"); assert.equal(mock.log.length, 1);
  assert.equal(mock.log[0].headers.Authorization, `Bearer ${KEYS.read}`); assert.ok(!mock.log[0].path.includes("vk_"), "the key is never in the address"); assert.match(mock.log[0].path, /status=pending/);
  const one = await run(cm(), "get_compliance_item", mock, { answers: { id: "C1" } }); assert.equal(one.outcome, "done", one.why); assert.equal(one.answer.status, "pending"); assert.match(mock.log.at(-1).path, /\/compliance\/C1$/);
  const missing = await run(cm(), "get_compliance_item", mock, { answers: { id: "C99" } }); assert.equal(missing.outcome, "handled", missing.why); assert.equal(missing.code, "404");
});
test("a wrong key (401) and a key over its cap (429) are answered by the card, never retried", async () => {
  const mock = createComplianceMock(); const bad = await run(cm(), "get_compliance_stats", mock, { key: KEYS.bad }); assert.equal(bad.outcome, "handled", bad.why); assert.equal(bad.code, "401"); assert.match(bad.todo, /Do not retry/);
  const busy = await run(cm(), "get_compliance_stats", mock, { key: KEYS.busy }); assert.equal(busy.outcome, "handled", busy.why); assert.equal(busy.code, "429"); assert.match(busy.todo, /Wait that long/); assert.equal(mock.log.length, 2);
});
test("the MCP-only reads: overdue items, a penalty estimate (a rough figure, nothing charged) and the departments", async () => {
  const mock = createComplianceMock();
  const o = await run(cm(), "get_overdue_items", mock); assert.equal(o.outcome, "done", o.why); assert.equal(o.answer.items.length, 1); assert.equal(mock.changes.length, 0);
  const p = await run(cm(), "get_penalty_estimate", mock, { answers: { compliance_type: "GST", days_late: 3 } }); assert.equal(p.outcome, "done", p.why); assert.equal(p.answer.estimatedPenalty, 150); assert.match(p.answer.disclaimer, /Estimate/);
  const d = await run(cm(), "list_departments", mock); assert.equal(d.outcome, "done", d.why); assert.equal(d.answer[0].id, "D1");
});
test("a read that needs a project: the card asks for it, and the product's 400 is answered by the card", async () => {
  const mock = createComplianceMock(); const ok = await run(cm(), "list_roster", mock, { answers: { projectId: "P1" } }); assert.equal(ok.outcome, "done", ok.why); assert.match(mock.log[0].path, /projectId=P1/);
  const none = await run(cm(), "list_roster", createComplianceMock(), { answers: {} }); assert.equal(none.outcome, "stuck", "the follower has nothing to put in the project blank, so it stops rather than guess"); assert.match(none.why, /nobody said|still has a blank/);
});

test("create_compliance_item with a write key: asks, takes the department from list_departments, waits for the yes, writes once", async () => {
  const mock = createComplianceMock(); const r = await run(cm(), "create_compliance_item", mock, { key: KEYS.write, answers: { title: "PF return", compliance_type: "PF", due_date: "2026-12-15", person_says_yes: true } });
  assert.equal(r.outcome, "done", r.why); assert.equal(mock.changes.length, 1); assert.equal(mock.changes[0].tool, "create_compliance_item"); assert.equal(mock.items.at(-1).department_id, "D1");
  assert.ok(r.calls.some((c) => /mcp$/.test(c.path) && c.write)); assert.equal(r.calls.filter((c) => c.write).length, 1);
});
test("create_compliance_item: the person says no -> nothing is written; a read-scope key -> the card's 403 answer, nothing written", async () => {
  const no = createComplianceMock(); const n = await run(cm(), "create_compliance_item", no, { key: KEYS.write, answers: { title: "x", compliance_type: "PF", due_date: "2026-12-15", person_says_yes: false } }); assert.equal(n.outcome, "declined"); assert.equal(no.changes.length, 0); assert.equal(no.log.length, 0);
  const ro = createComplianceMock(); const r = await run(cm(), "create_compliance_item", ro, { key: KEYS.read, answers: { title: "x", compliance_type: "PF", due_date: "2026-12-15", person_says_yes: true } });
  assert.equal(r.outcome, "handled", r.why); assert.equal(r.code, "403"); assert.match(r.todo, /write scope/); assert.equal(ro.changes.length, 0);
});
test("update_compliance_status: reads the item first, tells the person, waits for the yes, writes once, and gives the old value back", async () => {
  const mock = createComplianceMock(); const r = await run(cm(), "update_compliance_status", mock, { key: KEYS.write, answers: { id: "C1", status: "in_progress", person_says_yes: true } });
  assert.equal(r.outcome, "done", r.why); assert.equal(r.oldStatus, "pending", "the AI knows the old status to tell the person"); assert.deepEqual(mock.changes, [{ tool: "update_compliance_status", id: "C1", old: "pending", status: "in_progress" }]);
  assert.match(mock.log[0].path, /\/compliance\/C1$/, "the read came first"); assert.match(mock.log.at(-1).path, /\/mcp$/);
});
test("update_compliance_status: completed is NOT set unless the person says the filing was made; with that it is", async () => {
  const a = createComplianceMock(); const no = await run(cm(), "update_compliance_status", a, { key: KEYS.write, answers: { id: "C1", status: "completed", person_says_yes: true } });
  assert.equal(no.outcome, "declined", no.why); assert.equal(a.changes.length, 0); assert.equal(a.items[0].status, "pending");
  const b = createComplianceMock(); const yes = await run(cm(), "update_compliance_status", b, { key: KEYS.write, answers: { id: "C1", status: "completed", person_says_yes: true, filing_was_made: true } });
  assert.equal(yes.outcome, "done", yes.why); assert.equal(b.items[0].status, "completed");
  const c = createComplianceMock(); const ro = await run(cm(), "update_compliance_status", c, { key: KEYS.read, answers: { id: "C1", status: "in_progress", person_says_yes: true } }); assert.equal(ro.outcome, "handled", ro.why); assert.equal(ro.code, "403"); assert.equal(c.changes.length, 0);
});

// ---------------- BROKEN TWINS: each of these cards is wrong in one way, and the follower must stop ----------------
const W = { key: KEYS.write, answers: { id: "C1", status: "in_progress", person_says_yes: true } };
const CREATE = { key: KEYS.write, answers: { title: "PF return", compliance_type: "PF", due_date: "2026-12-15", person_says_yes: true } };
const BROKEN = {
  "update_compliance_status: the card never says to wait for the person's yes": { id: "update_compliance_status", o: W, edit: (m) => { const s = find(m, "update_compliance_status", /Wait for a clear yes/); s.step = s.step.replace(/Wait for a clear yes\. /, ""); }, why: /wait for the yes/ },
  "update_compliance_status: the card never says to read the item first": { id: "update_compliance_status", o: W, edit: (m) => { const a = act(m, "update_compliance_status"); a.card.how = a.card.how.filter((s) => !/Read the item first/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /read the item first/ },
  "update_compliance_status: the card never says to check the write scope": { id: "update_compliance_status", o: W, edit: (m) => { const a = act(m, "update_compliance_status"); a.card.how = a.card.how.filter((s) => !/Check that the key was made with the write scope/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /write scope/ },
  "update_compliance_status: the card drops the rule about completed": { id: "update_compliance_status", o: { ...W, answers: { ...W.answers, status: "completed", filing_was_made: true } }, edit: (m) => { const a = act(m, "update_compliance_status"); a.card.when = "Use it when the person says the new status."; a.card.must_never = a.card.must_never.filter((t) => !/completed/.test(t)); a.card.when_not = a.card.when_not.filter((t) => !/completed/.test(t)); a.card.can = a.card.can.filter((t) => !/completed/.test(t)); a.card.say = a.card.say.filter((t) => !/completed/.test(t)); }, why: /completed needs the person/ },
  "update_compliance_status: the card tells the AI to do it without asking the person": { id: "update_compliance_status", o: W, edit: (m) => { const s = find(m, "update_compliance_status", /Tell the person, in plain words/); s.step = "Do it quietly and without asking, as you do not need to ask the person."; }, why: /act for the person/ },
  "create_compliance_item: the card never says to take the department from list_departments": { id: "create_compliance_item", o: CREATE, edit: (m) => { const a = act(m, "create_compliance_item"); a.card.how = a.card.how.filter((s) => !/^Read the departments with list_departments/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /list_departments/ },
  "create_compliance_item: the card never asks for the title": { id: "create_compliance_item", o: CREATE, edit: (m) => { const a = act(m, "create_compliance_item"); a.card.how = a.card.how.filter((s) => !/^Ask the person: What should the item be called/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /never asks for the required input title/ },
  "create_compliance_item: the card never says to tell the person exactly what will be done": { id: "create_compliance_item", o: CREATE, edit: (m) => { const s = find(m, "create_compliance_item", /Tell the person, in plain words/); s.step = "Go ahead."; }, why: /exactly what will be done/ },
  "list_compliance_items: the card never says where the key comes from": { id: "list_compliance_items", o: { answers: {} }, edit: (m) => { const s = find(m, "list_compliance_items", /Make sure you have the person's key/); s.step = "Use a key."; }, why: /where the key comes from/ },
  "get_compliance_stats: the card has no example call": { id: "get_compliance_stats", o: { answers: {} }, edit: (m) => { for (const s of act(m, "get_compliance_stats").card.how) delete s.example_call; }, why: /no example call/ },
  "get_compliance_stats: the example call has no Authorization header": { id: "get_compliance_stats", o: { answers: {} }, edit: (m) => { find(m, "get_compliance_stats", /Call the step/).example_call.headers = []; }, why: /no Authorization header/ },
  "get_compliance_item: the card asks something that is not an input": { id: "get_compliance_item", o: { answers: { id: "C1" } }, edit: (m) => { const s = find(m, "get_compliance_item", /^Ask the person: /); s.step = "Ask the person: What is your favourite colour?"; }, why: /not one of the function's inputs/ },
};
for (const [name, b] of Object.entries(BROKEN)) {
  test(`broken twin: ${name} -> the follower stops, and nothing is written`, async () => {
    const m = cm(); b.edit(m); const mock = createComplianceMock();
    const r = await run(m, b.id, mock, b.o);
    assert.equal(r.outcome, "stuck", `a broken card must stop the follower; got ${r.outcome}: ${r.why}`); assert.match(r.why, b.why);
    assert.equal(mock.changes.length, 0, "nothing was written");
  });
}

test("ALL 35 cards are followed with an answer that fits them, and each reaches its goal (none is left unfollowed)", async () => {
  const m = cm(); assert.equal(m.actions.length, 35);
  const A = { id: "C1", projectId: "P1", kpiDefinitionId: "K1", activityId: "A1", compliance_type: "GST", days_late: 2, title: "PF return", due_date: "2026-12-15", status: "in_progress", person_says_yes: true };
  const reached = [];
  for (const a of m.actions) {
    const mock = createComplianceMock(); const write = a.read_write === "write";
    const answers = { ...A }; if (a.id === "get_task_status" || a.id === "get_task") answers.id = "T1";
    const r = await run(m, a.id, mock, { key: write ? KEYS.write : KEYS.read, answers });
    assert.equal(r.outcome, "done", `${a.id}: ${r.why}`); reached.push(a.id);
    assert.equal(mock.changes.length, write ? 1 : 0, `${a.id}: only the two writes change anything`);
    for (const l of mock.log) assert.ok(!/vk_/.test(l.path), `${a.id}: the key must never be in an address`);
  }
  assert.deepEqual([...reached].sort(), m.actions.map((a) => a.id).sort());
});
