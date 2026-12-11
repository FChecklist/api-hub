// Tests for the fixes after the independent audit of 14 Nov 2026 (H1, M1 to M5, L1, L2, L4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildHub, BuildError } from "../src/build.mjs";
import { MONEY_SENTENCE } from "../src/render.mjs";
import { computeStatus, decideAction } from "../src/status.mjs";
import { tambola, action, workspace } from "./helpers.mjs";
import { findGateway } from "../tools/convert-tambola.mjs";

const read = (ws, rel) => readFileSync(resolve(ws.outDir, rel), "utf8");
const json = (ws, rel) => JSON.parse(read(ws, rel));
const build = (ws) => buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
const ON = { hub_mode: "on" };

test("H1 (now true): the manifest says the gateway reads the Hub status file only because the gateway code really does, and it still says the gateway is not deployed", () => {
  const m = tambola();
  assert.match(m.off_switch.how, /reads the Hub's status file/i); assert.match(m.off_switch.how, /not deployed yet/i); assert.match(m.off_switch.how, /refused/i);
  const ws = workspace({ tambola: m }, ON); build(ws);
  assert.match(read(ws, "products/tambola.html"), /reads the Hub(?:'|&#39;)s status file/); assert.match(read(ws, "index.html"), /Each product page says which/);
  assert.doesNotMatch(read(ws, "index.html"), /does not yet stop the product's own gateway/);
  const gw = findGateway(null);
  if (!gw) return; // the loud SKIPPED line lives in convert.test.mjs
  for (const [file, re] of [["src/hub.mjs", "export function decideAction"], ["src/worker.mjs", "hub: hubFromEnvLive("], ["src/engine.mjs", "const hubStatus = async () => { try { return await hub.get(); }"], ["src/engine.mjs", "const hubBlocks = async (rec)"]]) assert.ok(readFileSync(resolve(gw, file), "utf8").includes(re), "the manifest claims the gateway reads the Hub status file, but " + file + " does not show it");
});

test("M1: long paths wrap and wide tables scroll inside themselves (measured at 390 px in a real browser: page 390 wide with all 30 panels open)", () => {
  const ws = workspace({ tambola: tambola() }, ON); build(ws);
  const html = read(ws, "products/tambola.html");
  assert.match(html, /code,td,th,summary,li,p\{overflow-wrap:anywhere\}/); assert.match(html, /table\{display:block;overflow-x:auto/);
});

test("M3: every money step starts with the fixed sentence in mcp-tools.json and in the OpenAPI summary and description; other steps do not", () => {
  const ws = workspace({ tambola: tambola() }, ON); build(ws);
  assert.equal(MONEY_SENTENCE, "Moves money or credit: you only ask; a person approves on a page. Never do it alone.");
  const money = new Set(tambola().actions.filter((a) => a.money !== "none").map((a) => a.id)); assert.ok(money.size >= 3);
  for (const t of json(ws, "mcp-tools.json").tools) assert.equal(t.description.replace(/^NOT DEPLOYED. /, "").startsWith(MONEY_SENTENCE), money.has(t["x-hub"].action), `mcp ${t["x-hub"].action}`);
  for (const op of Object.values(json(ws, "openapi.json").paths).flatMap((p) => Object.values(p))) {
    const id = op.operationId.replace(/^tambola_/, "");
    assert.equal(op.summary.startsWith(MONEY_SENTENCE), money.has(id), `openapi summary ${id}`); assert.equal(op.description.replace(/^NOT DEPLOYED. /, "").startsWith(MONEY_SENTENCE), money.has(id), `openapi description ${id}`);
  }
});

test("M4: a function switched off disappears from llms.txt, openapi and the tool list, and shows Off on the product page", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on", product_overrides: { tambola: { disabled_actions: ["cancel_game", "create_game"] } } }); build(ws);
  const llms = read(ws, "llms.txt");
  assert.doesNotMatch(llms, /^- cancel_game /m); assert.doesNotMatch(llms, /^- create_game /m); assert.match(llms, /^- game_status /m); assert.match(llms, /Switched off in the Hub \(do not try\): cancel_game, create_game/);
  assert.equal(Object.keys(json(ws, "openapi.json").paths).length, 28); assert.equal(json(ws, "mcp-tools.json").tools.length, 28);
  const html = read(ws, "products/tambola.html");
  const block = (id) => { const i = html.indexOf(`<details id="${id}">`); return html.slice(i, html.indexOf("</details>", i)); };
  assert.match(block("cancel_game"), /<span class="badge Off">Off<\/span>/); assert.match(block("cancel_game"), /The AI is refused this step/);
  assert.doesNotMatch(block("game_status"), /badge Off/);
});

test("llms.txt says how to send a key, and a _headers file keeps status.json out of every cache", () => {
  const ws = workspace({ tambola: tambola() }, ON); build(ws);
  assert.match(read(ws, "llms.txt"), /Authorization: Bearer <key>/); assert.match(read(ws, "_headers"), /\/status\.json\n\s+Cache-Control: no-cache/); assert.match(read(ws, "_headers"), /nosniff/);
});

test("a MISSING control file is a build error (it would silently mean on), and nothing is written", () => {
  const ws = workspace({ tambola: tambola() });
  assert.throws(() => build(ws), (e) => e instanceof BuildError && /hub-controls\.json/.test(e.message)); assert.equal(existsSync(ws.outDir), false);
});

test("a failed build leaves the old dist untouched and no .tmp folder behind", () => {
  const ws = workspace({ tambola: tambola() }, ON); build(ws);
  writeFileSync(resolve(ws.outDir, "marker.txt"), "old");
  const bad = tambola(); delete action(bad, "create_game").card.why; writeFileSync(resolve(ws.manifestsDir, "tambola.json"), JSON.stringify(bad));
  assert.throws(() => build(ws), BuildError); assert.equal(read(ws, "marker.txt"), "old"); assert.equal(existsSync(ws.outDir + ".tmp"), false);
});

// ---- L1: a tampered or odd status file never allows what it should refuse ----
const statusFor = (c) => computeStatus([tambola()], c);
const ask = (st, kind = "write") => decideAction(st, { product: "tambola", action: "create_game", kind });
test("L1: a status file with a strange mode or status, or a missing list, is refused and never crashes", () => {
  const a = statusFor({}); a.hub.mode = "banana"; assert.equal(ask(a, "write").allowed, false); assert.equal(ask(a, "read").allowed, false);
  const b = statusFor({}); b.products.tambola.mode = "banana"; assert.equal(ask(b, "write").allowed, false);
  const c = statusFor({}); c.products.tambola.status = "Maybe"; assert.equal(ask(c, "write").allowed, false);
  const d = statusFor({}); delete d.products.tambola.disabled_actions; assert.equal(ask(d, "write").allowed, false);
  const e = statusFor({}); e.products.tambola = null; assert.equal(ask(e, "write").allowed, false);
  const f = statusFor({}); f.hub = "text"; assert.doesNotThrow(() => ask(f, "write")); assert.equal(ask(f, "write").allowed, false);
});
test("L1: a call that does not say read or write counts as a write", () => {
  assert.equal(decideAction(statusFor({ hub_mode: "read_only" }), { product: "tambola", action: "x" }).allowed, false);
});

// ---- M5 and L2, L4: the converter output ----
test("M5b: money and confirmation steps tell the AI what the FIRST answer is, inside the how-steps", () => {
  const m = tambola(); const steps = (id) => action(m, id).card.how.map((s) => s.step).join("\n");
  for (const id of ["cancel_game", "reopen_game"]) { assert.match(steps(id), /first answer is approval_required/, id); assert.match(steps(id), /details\.approval_url/, id); assert.match(steps(id), /Never ask for the key/, id); }
  assert.match(steps("cancel_game"), /first answer is confirmation_required/); // an unpaid game is cancelled with a typed sentence
  for (const id of ["create_payment_link", "erase_guest_data", "retire_team_member", "change_extra_settings", "request_fresh_ai_key"]) { assert.match(steps(id), /first answer is confirmation_required/, id); assert.match(steps(id), /details\.confirm_phrase/, id); }
});
test("M5a: every example answer is labelled 'shape only', and the page says so", () => {
  for (const a of tambola().actions) for (const s of a.card.how) if (s.example_answer) assert.equal(s.example_answer.shape_only, true, a.id);
  const ws = workspace({ tambola: tambola() }, ON); build(ws); assert.match(read(ws, "products/tambola.html"), /Shape only: this shows the form of the answer/);
});
test("M5c: the calling speed is no longer a list of speeds that contradicts its own question", () => {
  const sp = action(tambola(), "create_game").inputs.properties.calling_speed_seconds; assert.equal(sp.enum, undefined); assert.equal(sp.default, 12); assert.match(sp.ask, /12/);
});
test("M5d: create_game's 'when not' no longer says draft games are off limits", () => {
  const w = action(tambola(), "create_game").card.when_not.join(" "); assert.doesNotMatch(w, /while the game is/); assert.match(w, /10 drafts/);
});
test("L4: a step only the organizer's own key can do is marked on every screen that offers it", () => {
  const m = tambola(); const lvl = (a, p) => a.where.key_levels.find((k) => k.prefix === p).may;
  const orgOnly = m.actions.filter((a) => lvl(a, "cta_") === "no" && lvl(a, "ctk_") === "do").map((a) => a.id);
  assert.ok(orgOnly.includes("create_payment_link"));
  const offers = m.actions.flatMap((a) => a.screen.choices.filter((c) => orgOnly.includes(c.action)));
  assert.ok(offers.length > 0); for (const c of offers) assert.match(c.label, /\(the organizer does this\)/, c.action);
});
test("L2: the manifest records which gateway commit it was made from", () => {
  const s = tambola().source; assert.equal(s.repo, "games-ai-gateway"); assert.match(s.commit, /^[0-9a-f]{12}$/);
});
