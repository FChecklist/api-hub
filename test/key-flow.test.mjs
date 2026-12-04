// The key flow end to end, inside the repo's own harness (nothing real, every key made at random in the test):
// issue a limited key with the owner key, call one allowed function, and see unknown, revoked and not-allowed keys refused; the Hub's off-switch stops the step too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tambola } from "./helpers.mjs";
import { computeStatus } from "../src/status.mjs";
import { createKeyIssuer } from "../harness/key-issuer-mock.mjs";

const setup = (controls = {}) => { const m = tambola(); const hub = createKeyIssuer(m, computeStatus([m], controls)); return { m, hub, owner: hub.bootstrapOwnerKey().key }; };

test("key flow: the owner issues an AI key, the AI key calls an allowed function, the key is shown once and only its hash is kept", () => {
  const { hub, owner } = setup();
  const r = hub.issue(owner, "cta_"); assert.equal(r.status, 201); assert.match(r.json.key, /^cta_[0-9a-f]{48}$/); assert.equal(r.json.shown_once, true);
  const call = hub.call(r.json.key, "list_games"); assert.equal(call.status, 200); assert.equal(call.json.ok, true);
  assert.ok(![...hub.store.keys()].includes(r.json.key), "the key itself is never stored");
});
test("key flow: an unknown key, no key and a key of the wrong shape are refused (401)", () => {
  const { hub } = setup();
  for (const k of ["cta_" + "0".repeat(48), "", undefined, "not-a-key"]) assert.equal(hub.call(k, "list_games").status, 401, String(k));
});
test("key flow: a revoked key is refused at once, and the owner key still works", () => {
  const { hub, owner } = setup();
  const r = hub.issue(owner, "cta_"); assert.equal(hub.call(r.json.key, "list_games").status, 200);
  assert.equal(hub.revoke(owner, r.json.id).status, 200);
  const after = hub.call(r.json.key, "list_games"); assert.equal(after.status, 401); assert.equal(after.json.error, "key_revoked");
  assert.equal(hub.call(owner, "list_games").status, 200);
});
test("key flow: the limited key cannot do what the manifest keeps for the owner, cannot issue or revoke keys, and cannot reach an ask-only step", () => {
  const { hub, owner } = setup();
  const ai = hub.issue(owner, "cta_").json;
  assert.equal(hub.call(ai.key, "create_payment_link").status, 403);
  assert.equal(hub.call(ai.key, "cancel_game").json.error, "ask_only");
  assert.equal(hub.issue(ai.key, "cta_").status, 403);
  assert.equal(hub.revoke(ai.key, "k1").status, 403);
  assert.equal(hub.issue(owner, "ctk_").status, 400, "a second owner key cannot be issued this way");
});
test("key flow: a valid key is still stopped when the Hub is off or the product is off, and a write is stopped when the Hub is read-only", () => {
  for (const [controls, id, want] of [[{ hub_mode: "off" }, "list_games", 503], [{ product_overrides: { tambola: { status: "Off" } } }, "list_games", 503], [{ hub_mode: "read_only" }, "create_game", 503], [{ hub_mode: "read_only" }, "list_games", 200]]) {
    const { hub, owner } = setup(controls); assert.equal(hub.call(owner, id).status, want, JSON.stringify(controls) + id);
  }
});
