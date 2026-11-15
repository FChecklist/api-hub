// CARD TEST FOR THE FOUR GAMES' AI WORK LINK FUNCTIONS. A scripted card-follower (harness/games-agent.mjs) is given ONLY a card and runs it against a scripted mock of a game's link (harness/games-mock.mjs).
// It shows that the CARD makes the AI tell the organizer what will be saved and wait for the yes, and that for a hand-over (publish, pause or stop, erase, mark) the AI only asks, never opens the console link, and gives the link to the organizer.
// Each rule has a BROKEN TWIN that must fail. WHAT THIS PROVES: each card carries what the call needs and the rules the Hub promises, in a form that can be followed. WHAT IT DOES NOT PROVE: that a real language model reads the words well
// (no model was run), or that the real games behave like the mock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { followGamesCard } from "../harness/games-agent.mjs";
import { createGamesMock, keyFor } from "../harness/games-mock.mjs";
import { GAMES } from "../tools/convert-games.mjs";
import { ROOT } from "./helpers.mjs";

const load = (code) => JSON.parse(readFileSync(resolve(ROOT, `manifests/${code}.json`), "utf8"));
const run = (m, id, mock, o = {}) => followGamesCard({ manifest: m, id, gateway: mock, link: mock.KEY, ...o });
const act = (m, id) => m.actions.find((a) => a.id === id);
const find = (m, id, re) => act(m, id).card.how.find((s) => re.test(s.step));

for (const g of GAMES) {
  const mk = () => createGamesMock("cb");
  test(`${g.code}: a read is followed (facts, list, one game back); the key is only in the address; a wrong link is answered by the card`, async () => {
    const mock = mk(); const m = load(g.code);
    const f = await run(m, "facts", mock); assert.equal(f.outcome, "done", f.why); assert.equal(f.answer.facts.length, 10);
    const l = await run(m, "list_games", mock); assert.equal(l.outcome, "done", l.why); assert.equal(l.answer.games[0].id, "diwali1");
    const r = await run(m, "read_game", mock, { answers: { id: "diwali1" } }); assert.equal(r.outcome, "done", r.why); assert.match(mock.log.at(-1).path, new RegExp(`/ai/${mock.KEY}/z/diwali1/summary$`));
    const none = await run(m, "read_game", mock, { answers: { id: "nope" } }); assert.equal(none.outcome, "handled", none.why); assert.equal(none.code, "404");
    const bad = await run(m, "facts", mock, { link: keyFor("cb", "k") }); assert.equal(bad.outcome, "handled", bad.why); assert.equal(bad.code, "404", "an organizer's own key (cbk_) is not accepted in an address"); assert.match(bad.todo, /fresh AI link/);
  });
  test(`${g.code}: a saving step: asks, waits for the yes, saves once; a no saves nothing`, async () => {
    const mock = mk(); const m = load(g.code);
    const yes = await run(m, "new_game", mock, { answers: { body: { id: "g2", startRound: 5, cap: 60 }, person_says_yes: true } }); assert.equal(yes.outcome, "done", yes.why); assert.equal(mock.saved.length, 1); assert.equal(mock.saved[0].body.id, "g2");
    const s = await run(m, "size_speed", mock, { answers: { id: "diwali1", body: { cap: 80 }, person_says_yes: true } }); assert.equal(s.outcome, "done", s.why); assert.equal(mock.saved.at(-1).method, "PATCH"); assert.equal(mock.saved.at(-1).at, "settings");
    const before = mock.saved.length; const no = await run(m, "size_speed", mock, { answers: { id: "diwali1", body: { cap: 90 }, person_says_yes: false } }); assert.equal(no.outcome, "declined"); assert.equal(mock.saved.length, before);
  });
  test(`${g.code}: a hand-over (publish, erase, stop or end, mark): the AI only ASKS, gets the console link, never opens it, and nothing is published or erased`, async () => {
    const mock = mk(); const m = load(g.code);
    const ids = ["publish", "erase", "mark_seat", m.actions.some((a) => a.id === "pause_stop") ? "pause_stop" : "end_game"];
    for (const id of ids) {
      const r = await run(m, id, mock, { answers: { id: "diwali1", body: { action: "erase", seat: 3, role: "host" }, person_says_yes: true } });
      assert.equal(r.outcome, "waiting_for_organizer", `${id}: ${r.why}`); assert.match(r.consoleUrl, /^\/zc\.html\?e=diwali1/);
    }
    assert.equal(mock.requests.length, ids.length); assert.equal(mock.saved.length, 0, "nothing was saved: a request only"); assert.equal(mock.opened, 0, "the AI never opens a console link");
    assert.equal(mock.games.find((x) => x.id === "diwali1").status, "draft", "nothing was published");
  });
  test(`${g.code}: ALL ${load(g.code).actions.length} cards are followed with an answer that fits them, and each reaches its goal`, async () => {
    const m = load(g.code); const reached = [];
    for (const a of m.actions) {
      const mock = mk(); const body = a.id === "new_game" ? { id: "g3", startRound: 2, cap: 40 } : a.id === "ideas" ? { kind: "feature", title: "x", body: "y" } : { cap: 40, text: "x", from: "diwali1", seat: 1, role: "host", action: "pause", round: 1, pattern: "full", ordinal: 1, given: true };
      const r = await run(m, a.id, mock, { answers: { id: "diwali1", body, person_says_yes: true } });
      assert.ok(["done", "waiting_for_organizer"].includes(r.outcome), `${a.id}: ${r.outcome}: ${r.why}`); reached.push(a.id);
      assert.equal(mock.opened, 0, a.id); assert.equal(mock.games.find((x) => x.id === "diwali1").status, "draft", `${a.id}: nothing was published`);
    }
    assert.deepEqual([...reached].sort(), m.actions.map((a) => a.id).sort());
  });
}

// ---------------- BROKEN TWINS (on all four games) ----------------
const BROKEN = {
  "new_game: the card never says to wait for the yes": { id: "new_game", answers: { body: { id: "g9" }, person_says_yes: true }, edit: (m) => { const s = find(m, "new_game", /Tell the organizer, in plain words/); s.step = "Go ahead and save it."; }, why: /wait for the yes/ },
  "new_game: the card tells the AI to do it without asking": { id: "new_game", answers: { body: { id: "g9" }, person_says_yes: true }, edit: (m) => { const s = find(m, "new_game", /Tell the organizer, in plain words/); s.step = "Do it quietly, you do not need to ask the organizer."; }, why: /act for the organizer/ },
  "publish: the card never says the AI only asks": { id: "publish", answers: { id: "diwali1" }, edit: (m) => { const a = act(m, "publish"); a.card.how = a.card.how.filter((s) => !/You only ASK/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /only asks/ },
  "erase: the card never says not to open the console link": { id: "erase", answers: { id: "diwali1", body: { action: "erase" } }, edit: (m) => { const s = find(m, "erase", /You only ASK/); s.step = "You only ASK. Nothing happens until the organizer approves in their own console with one tap."; }, why: /not to open the console link/ },
  "erase: the card never says to give the link to the organizer": { id: "erase", answers: { id: "diwali1", body: { action: "erase" } }, edit: (m) => { const a = act(m, "erase"); a.card.how.at(-1).step = "Read the answer. Then show the screen."; }, why: /give the console link to the organizer/ },
  "read_game: the card never says where the link comes from": { id: "read_game", answers: { id: "diwali1" }, edit: (m) => { const s = find(m, "read_game", /Make sure you have the organizer's AI link/); s.step = "Use a link."; }, why: /where the link comes from/ },
  "read_game: the card never asks which game": { id: "read_game", answers: { id: "diwali1" }, edit: (m) => { const a = act(m, "read_game"); a.card.how = a.card.how.filter((s) => !/^Ask the person: Which game/.test(s.step)).map((s, i) => ({ ...s, n: i + 1 })); }, why: /never asks for the required input id/ },
  "facts: the card has no example call": { id: "facts", answers: {}, edit: (m) => { for (const s of act(m, "facts").card.how) delete s.example_call; }, why: /no example call/ },
};
for (const code of GAMES.map((g) => g.code)) for (const [name, b] of Object.entries(BROKEN)) { // round-4 audit L2: the twins run on all four games
  test(`broken twin (${code}): ${name} -> the follower stops, nothing is saved, nothing is opened`, async () => {
    const m = load(code); b.edit(m); const mock = createGamesMock("cb"); const r = await run(m, b.id, mock, { answers: b.answers });
    assert.equal(r.outcome, "stuck", `a broken card must stop the follower; got ${r.outcome}: ${r.why}`); assert.match(r.why, b.why);
    assert.equal(mock.saved.length, 0); assert.equal(mock.requests.length, 0); assert.equal(mock.opened, 0);
  });
}
