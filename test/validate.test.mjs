import { test } from "node:test";
import assert from "node:assert/strict";
import { validateManifest, validateAll } from "../src/validate.mjs";
import { tambola, action, workspace } from "./helpers.mjs";

const problemsOf = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);
const has = (m, ...words) => { const ps = problemsOf(m); assert.ok(ps.some((p) => words.every((w) => p.includes(w))), `expected a problem with [${words}], got:\n${ps.join("\n") || "(none)"}`); };

test("the Corporate Tambola manifest is complete: 30 functions, no problems", () => {
  const m = tambola();
  assert.equal(m.actions.length, 30);
  assert.deepEqual(problemsOf(m), []);
});

for (const field of ["what", "why", "when", "when_not", "how", "can", "must_never", "say", "show", "if_wrong", "next"]) {
  test(`FAILS when a function lacks the card field "${field}"`, () => {
    const m = tambola(); delete action(m, "create_game").card[field];
    assert.equal(validateManifest(m).ok, false);
    has(m, "function create_game", `card.${field}`);
  });
}
test("FAILS when a card field is empty text", () => { const m = tambola(); action(m, "game_status").card.why = ""; has(m, "function game_status", "card.why"); });
test("FAILS when a card list is empty", () => { const m = tambola(); action(m, "game_status").card.can = []; has(m, "function game_status", "card.can"); });
test("FAILS when a function has no screen", () => { const m = tambola(); delete action(m, "list_games").screen; has(m, "function list_games", "screen"); });
test("FAILS when the screen lacks its text, choices, picture, page or widget part", () => {
  for (const part of ["image", "page", "widget", "text", "choices"]) { const m = tambola(); delete action(m, "list_games").screen[part]; has(m, "function list_games", `screen.${part}`); }
});
test("FAILS when a function lacks the read/write flag", () => { const m = tambola(); delete action(m, "game_status").read_write; has(m, "function game_status", "read_write"); });
test("FAILS when the read/write flag is something else", () => { const m = tambola(); action(m, "game_status").read_write = "maybe"; has(m, "function game_status", "read_write"); });
test("FAILS when a function lacks the money flag", () => { const m = tambola(); delete action(m, "game_status").money; has(m, "function game_status", "money"); });
test("FAILS when a function lacks where its API lives", () => { const m = tambola(); delete action(m, "game_status").where; has(m, "function game_status", "where"); });
test("FAILS when a function lacks the role or key level", () => { const m = tambola(); delete action(m, "game_status").where.key_levels; has(m, "function game_status", "key_levels"); });

test("FAILS when a money step claims no person is needed", () => { const m = tambola(); action(m, "cancel_game").money_needs_person = false; has(m, "function cancel_game", "money_needs_person"); });
test("FAILS when a key may DO a step that moves money", () => {
  const m = tambola(); action(m, "reopen_game").where.key_levels[0].may = "do"; has(m, "function reopen_game", "no key may");
});
test("FAILS when a money step does not tell the AI to hand it to a person", () => {
  const m = tambola(); action(m, "cancel_game").card.how.forEach((s) => { s.step = s.step.replace(/person|approve|sentence/gi, "thing"); }); has(m, "function cancel_game", "card.how must tell the AI");
});
test("FAILS when a money step's card never says the AI must not move money alone", () => {
  const m = tambola(); action(m, "cancel_game").card.must_never = ["Do not shout at anyone."]; has(m, "function cancel_game", "must_never");
});
test("FAILS when a money step is marked as a read step", () => { const m = tambola(); action(m, "cancel_game").read_write = "read"; has(m, "function cancel_game", "write step"); });

test("FAILS when the how-steps are not numbered 1, 2, 3", () => { const m = tambola(); action(m, "game_status").card.how[1].n = 7; has(m, "function game_status", "numbered"); });
test("FAILS when the how-steps have no example call", () => { const m = tambola(); action(m, "game_status").card.how.forEach((s) => delete s.example_call); has(m, "function game_status", "example_call"); });
test("FAILS when the how-steps have no example answer", () => { const m = tambola(); action(m, "game_status").card.how.forEach((s) => delete s.example_answer); has(m, "function game_status", "example_answer"); });
test("FAILS when the example call points at another path", () => {
  const m = tambola(); action(m, "game_status").card.how.forEach((s) => { if (s.example_call) s.example_call.path = "/somewhere/else"; }); has(m, "function game_status", "example call path");
});
test("FAILS when a screen choice points at a function that does not exist", () => { const m = tambola(); action(m, "list_games").screen.choices[0].action = "no_such_function"; has(m, "function list_games", "no_such_function"); });
test("FAILS when screen.text lacks the line for a choice", () => { const m = tambola(); action(m, "list_games").screen.text = "Hello.\n0. Stop here"; has(m, "function list_games", "screen.text has no line"); });
test("FAILS when screen.text has markdown", () => { const m = tambola(); action(m, "list_games").screen.text += "\n**bold**"; has(m, "function list_games", "plain words"); });
test("FAILS when card.next names an unknown function", () => { const m = tambola(); action(m, "list_games").card.next = ["ghost"]; has(m, "function list_games", "ghost"); });
test("FAILS when the same function id is used twice", () => { const m = tambola(); m.actions.push(structuredClone(action(m, "game_status"))); has(m, "game_status", "used twice"); });
test("FAILS when the card says we, our or us", () => { const m = tambola(); action(m, "game_status").card.what += " We show it."; has(m, "function game_status", "we"); });
test("FAILS when money is written with a dollar sign", () => { const m = tambola(); action(m, "game_status").card.what += " It costs $5."; has(m, "function game_status", "Rs"); });
test("FAILS when a required input has no question to ask", () => {
  const m = tambola(); const a = action(m, "create_game"); const n = a.inputs.required[0]; delete a.inputs.properties[n].ask; has(m, "function create_game", n, "ask");
});

test("FAILS when a key or secret is inside the manifest", () => {
  const m = tambola(); action(m, "game_status").card.what += " Use ctk_" + "a".repeat(40) + " for it."; has(m, "key or secret");
});
test("FAILS when a product is Live but its API is not deployed", () => { const m = tambola(); m.status = "Live"; has(m, "Live", "deployed"); });
test("accepts Live once the API is deployed with an https origin", () => { const m = tambola(); m.status = "Live"; m.api.deployed = true; m.api.deployed_proof = { checked_on: "2026-11-16", url: "https://api.example.test/health", http_status: 200, how: "The owner opened the address and saw the health check answer ok." }; m.api.origin = "https://api.example.test"; assert.deepEqual(problemsOf(m), []); });
test("FAILS on an unknown status word", () => { const m = tambola(); m.status = "Maybe"; has(m, "status"); });
test("FAILS when the product lacks its off-switch description", () => { const m = tambola(); delete m.off_switch; has(m, "off_switch"); });
test("FAILS when the product lacks its limits", () => { const m = tambola(); delete m.limits; has(m, "limits"); });
test("FAILS when a key level names a key the product does not list", () => { const m = tambola(); action(m, "game_status").where.key_levels[0].prefix = "zzz_"; has(m, "function game_status", "zzz_"); });

test("validateAll: fails on an empty folder and on a misnamed file", () => {
  const ws = workspace({}); assert.equal(validateAll(ws.manifestsDir)[0].ok, false);
  const w2 = workspace({ wrongname: tambola() }); assert.ok(validateAll(w2.manifestsDir)[0].problems.some((p) => p.problem.includes("must be named tambola.json")));
});
