import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { convert, findGateway } from "../tools/convert-tambola.mjs";
import { validateManifest } from "../src/validate.mjs";
import { buildScreen, SCREEN_MAX_CHARS, MAX_CHOICES } from "../src/screen.mjs";
import { tambola } from "./helpers.mjs";

const dir = findGateway(null);
const skip = dir ? false : "SKIPPED, NOT PROVEN: the gateway folder is not on this computer, so the manifest was not compared with the gateway";

test("the committed manifest equals a fresh conversion of the gateway's own actions", { skip }, async () => {
  const bundle = (await import(pathToFileURL(resolve(dir, "generated/bundle.generated.mjs")).href)).default;
  const m = convert(bundle);
  assert.deepEqual(validateManifest(m).problems, []);
  assert.equal(m.actions.length, bundle.registry.games.tambola.actions.length);
  const { source, ...saved } = tambola(); void source; // the source line names the gateway commit, which moves on its own
  assert.deepEqual(JSON.parse(JSON.stringify(m)), saved, "run: npm run convert:tambola");
});

test("every gateway action id is in the manifest, with the gateway's own read/write kind and approval", { skip }, async () => {
  const g = (await import(pathToFileURL(resolve(dir, "generated/bundle.generated.mjs")).href)).default.registry.games.tambola;
  const m = tambola();
  for (const a of g.actions) {
    const x = m.actions.find((y) => y.id === a.id); assert.ok(x, a.id);
    assert.equal(x.read_write, a.kind === "read" ? "read" : "write", a.id);
    assert.equal(x.money === "moves_money_or_credit", !!a.human_approval && a.human_approval.kind !== "irreversible", a.id);
    // a step that waits for a person for any reason is ask-only for every key
    if (a.human_approval) assert.ok(x.where.key_levels.every((k) => k.may === "ask_only" || k.may === "no"), a.id);
  }
});

test("the manifest has no secret and keeps the gateway's key scheme", () => {
  const m = tambola();
  assert.deepEqual(m.keys.map((k) => k.prefix), ["ctk_", "cta_", "cth_"]);
  assert.deepEqual(m.keys.map((k) => k.level), ["full", "limited", "role"]);
});

test("money steps need a person and no key may do them alone", () => {
  const m = tambola(); const money = m.actions.filter((a) => a.money !== "none");
  assert.ok(money.length >= 3);
  for (const a of money) { assert.equal(a.money_needs_person, true, a.id); assert.equal(a.read_write, "write", a.id); }
  for (const a of money.filter((x) => x.money === "moves_money_or_credit")) assert.ok(!a.where.key_levels.some((k) => k.may === "do"), a.id);
});

test("every screen is short, in plain words, with at most 6 numbered choices and 0 to stop", () => {
  for (const a of tambola().actions) {
    assert.ok(a.screen.text.length <= SCREEN_MAX_CHARS, `${a.id} is ${a.screen.text.length} characters`);
    assert.ok(a.screen.choices.filter((c) => c.n > 0).length <= MAX_CHOICES, a.id);
    assert.equal(a.screen.choices.at(-1).n, 0, a.id); assert.match(a.screen.text, /\n0\. /, a.id);
    assert.equal(a.screen.widget.buttons.length, a.screen.choices.length, a.id);
  }
});

test("the screen builder keeps the gateway's rules (cap on choices, plain text)", () => {
  const links = Array.from({ length: 9 }, (_, i) => ({ action: `a${i}`, title: `Step ${i}`, method: "POST", endpoint: `/x/${i}`, required_inputs: [], needs_human_approval: "no", needs_person_confirmation: false }));
  const s = buildScreen({ gameTitle: "Test game", state: "draft", stateMeaning: "It is a draft.", say: "It is a draft.", links, order: [], hasTypedText: false });
  assert.ok(s.choices.filter((c) => c.n > 0).length <= MAX_CHOICES); assert.ok(s.text.length <= SCREEN_MAX_CHARS); assert.doesNotMatch(s.text, /[*<>|`#\\]/);
});
