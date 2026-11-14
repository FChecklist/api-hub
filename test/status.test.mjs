import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStatus, decideAction, normalizeControls, loadStatus } from "../src/status.mjs";
import { tambola } from "./helpers.mjs";

const statusFor = (controls, m = tambola()) => computeStatus([m], controls);
const ask = (st, kind = "write", action = "create_game", product = "tambola") => decideAction(st, { product, action, kind });

test("on: reads and writes are allowed", () => {
  const st = statusFor({ hub_mode: "on" });
  assert.equal(ask(st, "read").allowed, true); assert.equal(ask(st, "write").allowed, true);
});
test("a Testing product is allowed but says it is in testing", () => assert.match(ask(statusFor({})).message, /testing/i));
test("a product that is Off refuses reads and writes, and tells the AI not to retry", () => {
  const st = statusFor({ product_overrides: { tambola: { status: "Off" } } });
  for (const kind of ["read", "write"]) { const d = ask(st, kind); assert.equal(d.allowed, false); assert.equal(d.code, "product_off"); assert.match(d.message, /Do not retry/); }
  assert.equal(st.products.tambola.status, "Off");
});
test("a manifest that says Off refuses everything", () => { const m = tambola(); m.status = "Off"; assert.equal(ask(statusFor({}, m), "read").code, "product_off"); });
test("read_only: reads allowed, every change refused", () => {
  const st = statusFor({ hub_mode: "read_only" });
  assert.equal(ask(st, "read").allowed, true); const d = ask(st, "write"); assert.equal(d.allowed, false); assert.equal(d.code, "hub_read_only");
});
test("hub off: everything refused and every product shows Off", () => {
  const st = statusFor({ hub_mode: "off" });
  assert.equal(ask(st, "read").code, "hub_off"); assert.equal(ask(st, "write").code, "hub_off"); assert.equal(st.products.tambola.status, "Off");
});
test("one function switched off is refused, the others still work", () => {
  const st = statusFor({ product_overrides: { tambola: { disabled_actions: ["erase_guest_data"] } } });
  assert.equal(ask(st, "write", "erase_guest_data").code, "action_off"); assert.equal(ask(st, "write", "create_game").allowed, true);
});
test("a switched-off function name that does not exist is ignored", () => {
  assert.deepEqual(statusFor({ product_overrides: { tambola: { disabled_actions: ["nope"] } } }).products.tambola.disabled_actions, []);
});
test("an unknown product is refused", () => assert.equal(ask(statusFor({}), "write", "x", "ghost").code, "product_not_registered"));

test("FAIL SAFE: an unreadable status file refuses changes but still lets a person look", () => {
  for (const bad of [null, undefined, {}, { schema_version: 2 }, "text", { schema_version: 1 }]) {
    const w = ask(bad, "write"); assert.equal(w.allowed, false); assert.equal(w.code, "hub_status_unreadable");
    assert.equal(ask(bad, "read").allowed, true);
  }
});
test("FAIL SAFE: a hub_mode nobody can read counts as off", () => {
  for (const mode of ["banana", 7, "", {}]) { const st = statusFor({ hub_mode: mode }); assert.equal(st.hub.mode, "off", String(mode)); assert.equal(ask(st, "write").allowed, false); }
  assert.equal(normalizeControls({ hub_mode: "READ-ONLY" }).hub_mode, "read_only");
});
test("FAIL SAFE: a product override with a status nobody can read counts as Off", () => {
  assert.equal(statusFor({ product_overrides: { tambola: { status: "Sleepy" } } }).products.tambola.status, "Off");
});
test("controls that are not an object at all leave the Hub on with the manifest's own status", () => {
  assert.equal(statusFor(null).hub.mode, "on"); assert.equal(statusFor("text").products.tambola.status, "Testing");
});

test("loadStatus: returns the file, or null on any failure (then every change is refused)", async () => {
  const st = statusFor({});
  assert.deepEqual(await loadStatus("https://hub.test/status.json", async () => ({ ok: true, json: async () => st })), st);
  assert.equal(await loadStatus("u", async () => ({ ok: false })), null);
  assert.equal(await loadStatus("u", async () => { throw new Error("down"); }), null);
  assert.equal(await loadStatus("u", async () => ({ ok: true, json: async () => { throw new Error("bad json"); } })), null);
  assert.equal(await loadStatus("u", (url, { signal }) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))), 20), null);
  assert.equal(ask(await loadStatus("u", async () => { throw new Error("down"); }), "write").allowed, false);
});
