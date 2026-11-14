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
