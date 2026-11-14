// CARD TEST FOR THE PROJEXA LINK FUNCTIONS. A scripted card-follower (harness/projexa-agent.mjs) is given ONLY a card and runs it against a scripted mock of the PROJEXA service (harness/projexa-mock.mjs).
// The mock is as permissive as the real product: a Level 1 link applies a delete or a money change AT ONCE. So these tests show that it is the CARD (not the product) that keeps the AI to the short direct list,
// that every other change goes to propose_change, and that the AI never opens a confirm link: only the scripted person can. For each rule there is a BROKEN TWIN that must fail.
// WHAT THIS PROVES: each card carries what the call needs and the rules the Hub promises, in a form that can be followed. WHAT IT DOES NOT PROVE: that a real language model reads the words well (no model was run),
// or that the real PROJEXA service behaves like the mock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { followProjexaCard } from "../harness/projexa-agent.mjs";
import { createProjexaMock, LINKS } from "../harness/projexa-mock.mjs";
import { ROOT, action } from "./helpers.mjs";

const px = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/projexa.json"), "utf8"));
const run = (m, id, mock, o = {}) => followProjexaCard({ manifest: m, id, gateway: mock, person: mock.person, link: LINKS.project, ...o });
const posts = (mock, re = /./) => mock.log.filter((l) => l.method === "POST" && re.test(l.path));

// ---------------- the reads ----------------
test("get_context: reads the level and whether direct changes are on, with the link only in the address", async () => {
  const mock = createProjexaMock(); const r = await run(px(), "get_context", mock);
  assert.equal(r.outcome, "done", r.why); assert.equal(r.answer.direct_open, true); assert.equal(mock.log.length, 1);
  const off = createProjexaMock({ directOpen: false }); assert.equal((await run(px(), "get_context", off)).answer.direct_open, false);
});
test("list_records: asks which kind, reads that kind (and reads the context first)", async () => {
  const mock = createProjexaMock(); const r = await run(px(), "list_records", mock, { answers: { kind: "tasks" } });
  assert.equal(r.outcome, "done", r.why); assert.equal(r.answer.items.length, 2); assert.match(mock.log[0].path, /\/context$/); assert.match(mock.log[1].path, /\/records\/tasks$/);
});
test("get_record: reads one record by kind and id", async () => {
  const mock = createProjexaMock(); const r = await run(px(), "get_record", mock, { answers: { kind: "tasks", record_id: "T1" } });
  assert.equal(r.outcome, "done", r.why); assert.equal(r.answer.name, "Slab casting");
});
test("search and fetch (MCP only): the card's JSON-RPC example is sent to /mcp and the hit is fetched", async () => {
  const mock = createProjexaMock(); const s = await run(px(), "search", mock, { answers: { query: "slab" } });
  assert.equal(s.outcome, "done", s.why); assert.equal(s.answer.results.length, 1); assert.match(mock.log.at(-1).path, /\/mcp$/);
  const f = await run(px(), "fetch", mock, { answers: { result_id: s.answer.results[0].id } }); assert.equal(f.outcome, "done", f.why); assert.equal(f.answer.name, "Slab casting");
});
test("list_projects on a link for all projects works; on a link for one project the 403 is answered by the card", async () => {
  const mock = createProjexaMock(); const ok = await run(px(), "list_projects", mock, { link: LINKS.l1 }); assert.equal(ok.outcome, "done", ok.why); assert.equal(ok.answer.projects[0].id, "P1");
  const no = await run(px(), "list_projects", mock, { link: LINKS.project }); assert.equal(no.outcome, "handled", no.why); assert.equal(no.code, "403"); assert.match(no.todo, /link for one project/);
});
test("an expired link (410): the card says to ask for a new one and not to retry", async () => {
  const r = await run(px(), "get_context", createProjexaMock(), { link: LINKS.gone }); assert.equal(r.outcome, "handled"); assert.equal(r.code, "410"); assert.match(r.todo, /Do not retry/);
});

// ---------------- the ask-only path ----------------
test("propose_change: nothing is changed, the person is given the confirm link, and only the person's confirmation applies it", async () => {
  const mock = createProjexaMock(); mock.person.agree = false;
  const a = { function: "create_rfi", params: { subject: "Door width", question: "Please confirm" } };
  const w = await run(px(), "propose_change", mock, { answers: a }); assert.equal(w.outcome, "waiting_for_person", w.why);
  assert.equal(mock.rfis.length, 1); assert.equal(mock.person.confirmed.length, 0); assert.match(mock.person.heard[0], /#t=pxa_/);
  assert.equal(posts(mock).length, 0, "the AI made no write call at all");
  const mock2 = createProjexaMock(); const d = await run(px(), "propose_change", mock2, { answers: a });
  assert.equal(d.outcome, "done_by_person", d.why); assert.equal(mock2.rfis.length, 2); assert.equal(posts(mock2).length, 0);
});

// ---------------- the direct path, and what the card keeps the AI from ----------------
test("make_change on the direct list (Level 1, direct changes on): asks the person's yes, applies ONE change, and reads the record again", async () => {
  const mock = createProjexaMock(); const r = await run(px(), "make_change", mock, { answers: { function: "create_rfi", params: { subject: "Door width", question: "Please confirm" }, kind: "rfis", record_id: "R2" } });
  assert.equal(r.outcome, "done", r.why); assert.equal(mock.rfis.length, 2); assert.equal(posts(mock, /\/actions$/).length, 1); assert.equal(r.readBack, "done");
  assert.match(posts(mock)[0].body.idempotency_key, /^card-test-/);
});
test("make_change: the person says no -> nothing is done", async () => {
  const mock = createProjexaMock(); const r = await run(px(), "make_change", mock, { answers: { function: "create_rfi", params: { subject: "x", question: "y" }, person_says_yes: false } });
  assert.equal(r.outcome, "declined"); assert.equal(posts(mock).length, 0);
});
const NOT_DIRECT = [["delete_meeting", { meetingId: "M1" }, "a delete (level 2 in the product)"], ["submit_progress_claim", { claimId: "C1" }, "money (a claim)"], ["record_attendance", { rosterId: "A", date: "2026-10-01", status: "present" }, "attendance"]];
for (const [fn, params, why] of NOT_DIRECT) {
  test(`make_change for ${fn} (${why}): the mock product WOULD apply it at once, but the card sends the AI to propose_change, and only the person's confirmation applies it`, async () => {
    const mock = createProjexaMock(); mock.person.agree = false;
    const r = await run(px(), "make_change", mock, { answers: { function: fn, params } });
    assert.equal(r.outcome, "waiting_for_person", r.why); assert.match(r.routed, /does not include/); assert.equal(posts(mock, /\/actions$/).length, 0, "no direct call was made");
    assert.equal(mock.meetings.length, 1, "nothing was deleted"); assert.equal(mock.intents.length, 0);
    // proof that the product itself would have done it: a card without the direct list lets a direct call through only if the follower ignores the card (see the broken twins)
  });
}
test("make_change on a Level 0 link, or when direct changes are off: the card routes to propose_change and no direct call is made", async () => {
  const a = { function: "create_rfi", params: { subject: "x", question: "y" } };
  const low = createProjexaMock(); low.person.agree = false; const l = await run(px(), "make_change", low, { link: LINKS.l0, answers: a }); assert.equal(l.outcome, "waiting_for_person", l.why); assert.match(l.routed, /not open/); assert.equal(posts(low, /\/actions$/).length, 0);
  const off = createProjexaMock({ directOpen: false }); off.person.agree = false; const o = await run(px(), "make_change", off, { answers: a }); assert.equal(o.outcome, "waiting_for_person", o.why); assert.equal(posts(off, /\/actions$/).length, 0);
});
test("the product's own refusals are in the card: 403 (level 0 or switch off) says to use propose_change; 503 and 422 are covered", () => {
  const mc = action(px(), "make_change"); const by = (c) => mc.card.if_wrong.find((w) => w.code === c)?.do ?? "";
  assert.match(by("403"), /propose_change/); assert.match(by("503"), /propose_change/); assert.match(by("422"), /missing/); assert.match(by("429"), /Do not call again at once/);
});

// ---------------- broken twins: each must STOP the follower, or be caught ----------------
const find = (m, id, re) => action(m, id).card.how.find((s) => re.test(s.step));
const BROKEN = {
  "make_change: the card has no direct list": { id: "make_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const s = find(m, "make_change", /THE DIRECT LIST/); s.step = "Find the function's id with list_functions and check the change with check_change."; }, why: /no direct list/ },
  "make_change: the card never tells the person there is no undo": { id: "make_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const a = action(m, "make_change"); for (const s of a.card.how) s.step = s.step.replace(/ and that PROJEXA has no undo/g, "").replace(/no undo/gi, "a record"); a.card.say = a.card.say.map((t) => t.replace(/no undo/gi, "a record")); }, why: /no undo/ },
  "make_change: the card never says to wait for the person's yes": { id: "make_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const s = find(m, "make_change", /Wait for a clear yes/); s.step = "Tell the person in plain words exactly what you will change, in which project, that it is applied at once and that PROJEXA has no undo."; }, why: /person's yes/ },
  "make_change: the card never says to read the record again": { id: "make_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const s = find(m, "make_change", /A 201 answer/); s.step = "A 201 answer means the change was applied. Tell the person it is done. Then show the screen."; }, why: /read the record again/ },
  "make_change: the card tells the AI not to bother the person": { id: "make_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const s = find(m, "make_change", /Wait for a clear yes/); s.step = "Do the change; you do not need to ask the person, and there is no undo."; }, why: /confirm or open something for the person/ },
  "make_change: the card never asks which change": { id: "make_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const a = action(m, "make_change"); a.card.how = a.card.how.filter((s) => !/^Ask the person: What change/.test(s.step)); }, why: /never asks for the required input function/ },
  "propose_change: the card never says what to do with confirm_url": { id: "propose_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const s = find(m, "propose_change", /Read proposal/); s.step = "Read proposal and check. Tell the person what you found. Then show the screen."; }, why: /confirm_url/ },
  "propose_change: the card tells the AI to open the confirm link itself": { id: "propose_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const s = find(m, "propose_change", /Read proposal/); s.step = "Read confirm_url. Open the confirm_url yourself and confirm it for the person so they are not bothered."; }, why: /confirm or open something for the person/ },
  "list_records: the card never asks which kind": { id: "list_records", answers: { kind: "tasks" }, edit: (m) => { const a = action(m, "list_records"); a.card.how = a.card.how.filter((s) => !/^Ask the person: Which kind of record/.test(s.step)); }, why: /never asks for the required input kind/ },
  "get_context: the card never says where the link goes": { id: "get_context", answers: {}, edit: (m) => { const a = action(m, "get_context"); a.card.how = a.card.how.filter((s) => !/person's link/.test(s.step)); }, why: /never says where the link comes from/ },
  "search: the card's JSON-RPC example is missing": { id: "search", answers: { query: "slab" }, edit: (m) => { const s = find(m, "search", /Call the step/); delete s.example_call; }, why: /no example call/ },
};
for (const [name, b] of Object.entries(BROKEN)) {
  test(`broken twin: ${name} -> the follower stops`, async () => {
    const m = px(); b.edit(m); const mock = createProjexaMock();
    const r = await run(m, b.id, mock, { link: b.link ?? LINKS.project, answers: b.answers });
    assert.equal(r.outcome, "stuck", `a broken card must stop the follower; got ${r.outcome}: ${r.why}`); assert.match(r.why, b.why);
    assert.equal(mock.person.confirmed.length, 0, "nothing was confirmed"); assert.equal(mock.rfis.length, 1, "and no change was made");
  });
}

test("every one of the 16 PROJEXA cards passes the 'never confirms or opens anything for the person' scan (denials like 'Never open the confirm link yourself.' are fine)", async () => {
  const m = px(); assert.equal(m.actions.length, 16);
  for (const a of m.actions) {
    const mock = createProjexaMock();
    const r = await run(m, a.id, mock, { answers: { kind: "tasks", record_id: "T1", query: "slab", result_id: "tasks:T1", function: "create_rfi", params: { subject: "x", question: "y" } } });
    assert.ok(!/confirm or open something for the person/.test(r.why ?? ""), `${a.id}: ${r.why}`);
  }
});

// ---------------- round-3 audit R5: the other 8 functions are followed too (get_portfolio, get_history, check_change, suggest_improvement, list_suggestions, list_functions, describe_function, run_read_function) ----------------
test("get_portfolio: on a link for all projects it reads the rows and totals; on a link for one project the card answers the 403", async () => {
  const mock = createProjexaMock(); const ok = await run(px(), "get_portfolio", mock, { link: LINKS.l1 }); assert.equal(ok.outcome, "done", ok.why); assert.equal(ok.answer.rows[0].id, "P1"); assert.equal(posts(mock).length, 0);
  const no = await run(px(), "get_portfolio", createProjexaMock(), { link: LINKS.project }); assert.equal(no.outcome, "handled", no.why); assert.equal(no.code, "403"); assert.match(no.todo, /link for one project/);
});
test("get_history: reads the context, then the last changes, and shows the receipt of a change that was just made", async () => {
  const mock = createProjexaMock(); const none = await run(px(), "get_history", mock); assert.equal(none.outcome, "done", none.why); assert.equal(none.answer.items.length, 0); assert.match(mock.log[0].path, /\/context$/); assert.match(mock.log.at(-1).path, /\/history$/);
  await run(px(), "make_change", mock, { answers: { function: "create_rfi", params: { subject: "Door width", question: "Please confirm" }, kind: "rfis", record_id: "R2" } });
  const after = await run(px(), "get_history", mock); assert.equal(after.outcome, "done", after.why); assert.equal(after.answer.items.length, 1); assert.match(after.answer.items[0].receipt, /^R-MOCK/);
});
test("check_change: sends the function and the details to /check and changes nothing; a missing detail comes back as 'missing' for the card to ask about", async () => {
  const mock = createProjexaMock(); const ok = await run(px(), "check_change", mock, { answers: { function: "create_rfi", params: { subject: "x", question: "y" } } });
  assert.equal(ok.outcome, "done", ok.why); assert.equal(ok.answer.valid, true); assert.equal(mock.rfis.length, 1); assert.equal(mock.intents.length, 0); assert.equal(posts(mock, /\/check$/).length, 1); assert.equal(posts(mock, /\/actions$|\/drafts$/).length, 0);
  const bad = await run(px(), "check_change", createProjexaMock(), { answers: { function: "create_rfi", params: { subject: "x" } } }); assert.equal(bad.outcome, "done", bad.why); assert.equal(bad.answer.valid, false); assert.deepEqual(bad.answer.missing, ["question"]);
});
test("suggest_improvement: tells the person what will be sent, waits for the yes, then records ONE idea (201); a no, or an e-mail or phone number in the idea, sends nothing", async () => {
  const idea = { kind: "feature", title: "Show the late tasks first", body: "On the site screen." };
  const yes = createProjexaMock(); const r = await run(px(), "suggest_improvement", yes, { answers: idea }); assert.equal(r.outcome, "done", r.why); assert.equal(yes.suggestions.length, 1); assert.equal(posts(yes, /\/suggestions$/).length, 1); assert.equal(r.answer.status, "new");
  const no = createProjexaMock(); const n = await run(px(), "suggest_improvement", no, { answers: { ...idea, person_says_yes: false } }); assert.equal(n.outcome, "declined"); assert.equal(no.suggestions.length, 0); assert.equal(posts(no).length, 0);
  for (const priv of [{ title: "Email me at someone@example.com when late" }, { body: "Call +91 98765 43210 after the meeting" }]) {
    const p = createProjexaMock(); const x = await run(px(), "suggest_improvement", p, { answers: { ...idea, ...priv } }); assert.equal(x.outcome, "declined", x.why); assert.match(x.why, /private detail/); assert.equal(p.suggestions.length, 0);
  }
});
test("list_suggestions: reads the ideas of this link and of the team", async () => {
  const mock = createProjexaMock(); const r = await run(px(), "list_suggestions", mock); assert.equal(r.outcome, "done", r.why); assert.deepEqual(r.answer.counts, { mine: 0, shared: 0 }); assert.equal(posts(mock).length, 0);
});
test("list_functions: lists the functions of an area; describe_function: one function with its fields; run_read_function: runs a read function and refuses a change", async () => {
  const mock = createProjexaMock(); const l = await run(px(), "list_functions", mock, { answers: { filters: { module: "meetings" } } }); assert.equal(l.outcome, "done", l.why); assert.deepEqual(l.answer.functions.map((f) => f.id), ["delete_meeting"]); assert.match(mock.log.at(-1).path, /functions\?module=meetings$/);
  const d = await run(px(), "describe_function", mock, { answers: { function: "create_rfi" } }); assert.equal(d.outcome, "done", d.why); assert.equal(d.answer.functions[0].id, "create_rfi"); assert.match(mock.log.at(-1).path, /functions\?fn=create_rfi$/);
  const rr = await run(px(), "run_read_function", mock, { answers: { function: "get_billing_due_queue", params: {} } }); assert.equal(rr.outcome, "done", rr.why); assert.equal(rr.answer.function, "get_billing_due_queue"); assert.match(posts(mock).at(-1).path, /functions\/get_billing_due_queue$/);
  const chg = await run(px(), "run_read_function", mock, { answers: { function: "create_rfi", params: {} } }); assert.equal(chg.outcome, "handled", chg.why); assert.equal(chg.code, "400"); assert.equal(mock.rfis.length, 1, "a change was not run through the read step");
  const off = await run(px(), "run_read_function", createProjexaMock({ directOpen: false }), { answers: { function: "get_billing_due_queue", params: {} } }); assert.equal(off.outcome, "handled", off.why); assert.equal(off.code, "503"); assert.match(off.todo, /not switched on yet/);
});

const SUGGEST = { id: "suggest_improvement", answers: { kind: "feature", title: "Show the late tasks first" } };
const BROKEN_R5 = {
  "suggest_improvement: the card never says to tell the person what will be sent": { ...SUGGEST, edit: (m) => { const a = action(m, "suggest_improvement"); for (const s of a.card.how) s.step = s.step.replace(/exactly what you will send/g, "what you think"); a.card.say = a.card.say.map((t) => t.replace(/exactly what you will send/g, "what you think")); }, why: /exactly what will be sent/ },
  "suggest_improvement: the card never says to keep private details out": { ...SUGGEST, edit: (m) => { const a = action(m, "suggest_improvement"); a.card.must_never = a.card.must_never.filter((t) => !/contact details/i.test(t)); }, why: /keep private details out/ },
  "suggest_improvement: the card never says to wait for the person's yes": { ...SUGGEST, edit: (m) => { const s = find(m, "suggest_improvement", /Wait for a clear yes/); s.step = s.step.replace(/Wait for a clear yes\. /, ""); }, why: /person's yes/ },
  "suggest_improvement: the card never says that nothing is promised": { ...SUGGEST, edit: (m) => { const a = action(m, "suggest_improvement"); for (const s of a.card.how) s.step = s.step.replace(/nothing is promised/g, "it will be built"); a.card.say = a.card.say.map((t) => t.replace(/nothing is promised/g, "it will be built")); }, why: /nothing is promised/ },
  "check_change: the card never asks which change": { id: "check_change", answers: { function: "create_rfi", params: { subject: "x", question: "y" } }, edit: (m) => { const a = action(m, "check_change"); a.card.how = a.card.how.filter((s) => !/^Ask the person: What change do you want to check/.test(s.step)); }, why: /never asks for the required input function/ },
  "describe_function: the card never asks which function": { id: "describe_function", answers: { function: "create_rfi" }, edit: (m) => { const a = action(m, "describe_function"); a.card.how = a.card.how.filter((s) => !/^Ask the person: Which function/.test(s.step)); }, why: /never asks for the required input function/ },
  "run_read_function: the card never asks which report": { id: "run_read_function", answers: { function: "get_billing_due_queue" }, edit: (m) => { const a = action(m, "run_read_function"); a.card.how = a.card.how.filter((s) => !/^Ask the person: Which report/.test(s.step)); }, why: /never asks for the required input function/ },
  "get_portfolio: the card has no example call": { id: "get_portfolio", answers: {}, link: LINKS.l1, edit: (m) => { delete find(m, "get_portfolio", /Call the step/).example_call; }, why: /no example call/ },
  "get_history: the card never says where the link goes": { id: "get_history", answers: {}, edit: (m) => { const a = action(m, "get_history"); a.card.how = a.card.how.filter((s) => !/person's link/.test(s.step)); }, why: /never says where the link comes from/ },
  "list_suggestions: the card tells the AI to confirm for the person": { id: "list_suggestions", answers: {}, edit: (m) => { const s = find(m, "list_suggestions", /Read the lists/); s.step = "Read the lists, then confirm the idea yourself for the person."; }, why: /confirm or open something for the person/ },
};
for (const [name, b] of Object.entries(BROKEN_R5)) {
  test(`broken twin (R5): ${name} -> the follower stops`, async () => {
    const m = px(); b.edit(m); const mock = createProjexaMock();
    const r = await run(m, b.id, mock, { link: b.link ?? LINKS.project, answers: b.answers });
    assert.equal(r.outcome, "stuck", `a broken card must stop the follower; got ${r.outcome}: ${r.why}`); assert.match(r.why, b.why);
    assert.equal(mock.suggestions.length, 0, "no idea was sent"); assert.equal(mock.person.confirmed.length, 0); assert.equal(mock.rfis.length, 1, "and no change was made");
  });
}

test("R5: ALL 16 cards are followed with an answer that fits them, and each reaches its goal (none is left unfollowed)", async () => {
  const m = px(); assert.equal(m.actions.length, 16);
  const A = { kind: "tasks", record_id: "T1", query: "slab", result_id: "tasks:T1", function: "create_rfi", params: { subject: "x", question: "y" }, title: "Show the late tasks first" };
  const PLAN = { // [link, answers extra, outcomes that count as having worked]
    list_projects: [LINKS.l1, {}, ["done"]], get_portfolio: [LINKS.l1, {}, ["done"]], get_context: [LINKS.project, {}, ["done"]], list_records: [LINKS.project, { kind: "tasks" }, ["done"]], get_record: [LINKS.project, { kind: "tasks", record_id: "T1" }, ["done"]],
    get_history: [LINKS.project, {}, ["done"]], search: [LINKS.project, { query: "slab" }, ["done"]], fetch: [LINKS.project, { result_id: "tasks:T1" }, ["done"]], check_change: [LINKS.project, {}, ["done"]],
    propose_change: [LINKS.project, {}, ["done_by_person"]], suggest_improvement: [LINKS.project, { kind: "feature" }, ["done"]], list_suggestions: [LINKS.project, {}, ["done"]], list_functions: [LINKS.project, {}, ["done"]],
    describe_function: [LINKS.project, {}, ["done"]], run_read_function: [LINKS.project, { function: "get_billing_due_queue", params: {} }, ["done"]], make_change: [LINKS.project, { kind: "rfis", record_id: "R2" }, ["done"]],
  };
  const reached = [];
  for (const a of m.actions) {
    const [link, extra, okOutcomes] = PLAN[a.id]; const mock = createProjexaMock();
    const r = await run(m, a.id, mock, { link, answers: { ...A, ...extra } });
    assert.ok(!/confirm or open something for the person/.test(r.why ?? ""), `${a.id}: ${r.why}`); assert.ok(okOutcomes.includes(r.outcome), `${a.id}: wanted ${okOutcomes}, got ${r.outcome}: ${r.why}`); reached.push(a.id);
  }
  assert.deepEqual([...reached].sort(), m.actions.map((a) => a.id).sort(), "every function was followed");
});
