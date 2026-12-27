// The four games' own AI work link manifests (Bingo, Tic Tac Toe, Snakes and Ladders, Luck by Chance): one family made by one converter from each game's own function list, with the per-game differences from Tambola written in the notes.
// What must hold: the key shape comes from each game's own code (cba_, not Tambola's cta_), nothing the game marks human is offered, hand-over steps are ask-only, nothing moves money, the facts are proven, and the committed manifests equal a
// fresh conversion from the commit they name. Tests that need the game folders and bun say SKIPPED, NOT PROVEN when they are missing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest } from "../src/validate.mjs";
import { findSecrets } from "../src/secrets.mjs";
import { GAMES, convert, differences, offered, readGameAt, findGame, findTambola, haveBun, extract } from "../tools/convert-games.mjs";
import { ROOT } from "./helpers.mjs";

const load = (code) => JSON.parse(readFileSync(resolve(ROOT, `manifests/${code}.json`), "utf8"));
const problems = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);
const HUMAN = ["pay", "cancel", "guest_list", "helpers", "people", "credit", "clone", "sign_in", "demo", "format_clock", "rounds_window"];
const HANDOVER = ["publish", "mark_seat", "pause_stop", "end_game", "erase"];
const noBun = !haveBun() ? "SKIPPED, NOT PROVEN: bun is not on this computer, so the games' function lists could not be read" : false;
const COUNTS = { bingo: 23, tictactoe: 22, snakesladders: 23, luckbychance: 22, luckydraw: 22 };

for (const g of GAMES) {
  test(`${g.code}: valid, Testing, a link product with the game's own key shape (cba_, not Tambola's cta_), made by machine and said so`, () => {
    const m = load(g.code); assert.deepEqual(problems(m), []);
    assert.equal(m.status, "Testing"); assert.equal(m.api.auth, "link_token"); assert.equal(m.api.deployed, false); assert.equal(m.api.origin, g.site); assert.equal(m.api.base_path, "/ai/{key}");
    assert.equal(m.keys.length, 1); assert.equal(m.keys[0].prefix, "cba_"); assert.equal(m.actions.length, COUNTS[g.code]);
    assert.ok(!JSON.stringify(m).includes("cta_") && !JSON.stringify(m).includes("cth_"), "Tambola's key prefixes must not appear: these games use cba_ and cbh_");
    assert.match(m.source.notes, /MADE BY MACHINE/); assert.match(m.source.notes, /WHICH COMMIT/); assert.match(m.source.notes, /DIFFERENCES FROM CORPORATE TAMBOLA'S LIST/); assert.match(m.source.notes, /did not call the game/);
    assert.ok(/COULD NOT CONFIRM IT IS LIVE/.test(m.api.where) && /Tambola entry is made from the separate AI gateway/.test(m.api.where));
    assert.deepEqual(findSecrets(JSON.stringify(m)), []);
  });
  test(`${g.code}: nothing the game marks human is offered; hand-over steps are ask-only; erase is not reversible; nothing moves money`, () => {
    const m = load(g.code); const ids = m.actions.map((a) => a.id);
    for (const h of HUMAN) assert.ok(!ids.includes(h), `${h} is the organizer's own step and must not be a function`);
    for (const a of m.actions) {
      assert.equal(a.money, "none", a.id); assert.equal(a.money_needs_person, false, a.id);
      const handover = HANDOVER.includes(a.id); assert.equal(a.where.key_levels[0].may, handover ? "ask_only" : "do", a.id);
      if (a.read_write === "write") assert.equal(typeof a.irreversible, "boolean", a.id); else assert.equal(a.irreversible, undefined, a.id);
      assert.ok(a.card.must_never.some((t) => /Never pay, publish, erase data/.test(t)), a.id); assert.ok(a.card.must_never.some((t) => /Never show the link/.test(t) && /cba_/.test(t)), a.id);
    }
    assert.equal(m.actions.find((a) => a.id === "erase").irreversible, true); assert.match(JSON.stringify(m.actions.find((a) => a.id === "erase").card), /Treat this as not reversible/);
    assert.ok(m.do_not.some((t) => /Only the organizer does these, never the AI: payment/.test(t)));
  });
  test(`${g.code}: the facts are proven from the game's own code (and a planted false marker is refused)`, () => {
    const m = load(g.code); assert.ok((m.facts ?? []).length >= 2, "at least the key-in-address and the guest-names facts"); for (const f of m.facts) assert.equal(f.evidence[0].repo, g.repo);
    const bad = load(g.code); bad.facts[0].evidence[0].marker = "this sentence is not in the game's code anywhere"; assert.ok(problems(bad).some((p) => /not proven/.test(p)));
  });
}

test("the family: Bingo and Snakes and Ladders have Tambola's function list function for function; Tic Tac Toe and Luck by Chance differ and say how in their notes", () => {
  assert.match(load("bingo").source.notes, /none: the list matches Tambola's function for function/); assert.match(load("snakesladders").source.notes, /none: the list matches Tambola's function for function/);
  const t = load("tictactoe").source.notes; assert.match(t, /only here: format-clock, brand; missing here: tickets-rounds, brand-moments, test-media/); assert.match(t, /address, body or who-does-it differs: size-speed, prizes/);
  const l = load("luckbychance").source.notes; assert.match(l, /only here: rounds-window, brand, end-game; missing here: tickets-rounds, brand-moments, test-media, pause-stop/);
  assert.deepEqual(load("bingo").actions.map((a) => a.id), load("snakesladders").actions.map((a) => a.id));
  const lbc = load("luckbychance").actions.map((a) => a.id); assert.ok(lbc.includes("end_game") && lbc.includes("brand") && !lbc.includes("pause_stop") && !lbc.includes("brand_moments"));
});

test("differences(): finds a function only in the game, one missing from it, and one whose address, body or who-does-it changed (the words may differ)", () => {
  const T = [{ id: "a", who: "ai", call: "GET a", say: "x", what: "ticket" }, { id: "b", who: "ai", call: "GET b" }, { id: "c", who: "ai", call: "PATCH c", body: "{x}" }];
  const G = [{ id: "a", who: "ai", call: "GET a", say: "y", what: "card" }, { id: "c", who: "ai", call: "PATCH c", body: "{y}" }, { id: "d", who: "ai", call: "GET d" }];
  assert.deepEqual(differences(G, T), { only: ["d"], missing: ["b"], changed: ["c"] });
});

test("the converter refuses to write a card that does not know the game's key shape", () => {
  const m = load("bingo"); void m; assert.throws(() => convert({ functions: [] }, GAMES[0]), /key shape \(LINK_KEY\)/);
});

test("offered(): human steps and a page address (not an API call) are left out", () => {
  const list = [{ id: "a", who: "ai", call: "GET a" }, { id: "b", who: "human", console: "/x" }, { id: "c", who: "ai", call: "GET (site) /preview.html#x" }, { id: "d", who: "handover", call: "POST z/{id}/publish" }];
  assert.deepEqual(offered(list).map((f) => f.id), ["a", "d"]);
});

for (const g of GAMES) {
  const dir = findGame(g, null); const m = load(g.code);
  let reason = noBun; if (!reason && !dir) reason = `SKIPPED, NOT PROVEN: the ${g.repo} folder is not on this computer`;
  test(`${g.code}: the committed manifest equals a fresh conversion of the game's own list at the commit it names`, { skip: reason }, () => {
    let x; try { x = readGameAt(dir, m.source.commit); } catch (e) { assert.fail(`the commit ${m.source.commit} is not in the ${g.repo} folder (${String(e.message).slice(0, 80)}): run npm run convert:games`); }
    const tdir = findTambola(); const tambola = tdir ? extract(tdir).functions : null; const base = m.source.notes.slice(0, m.source.notes.indexOf(" DIFFERENCES FROM")); // the converter adds the differences itself
    const fresh = convert(x, g, { tambola, source: { ...m.source, notes: base }, commit: m.source.commit });
    assert.deepEqual(fresh, m, "run npm run convert:games: the game or the converter changed");
  });
}
