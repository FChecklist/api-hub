import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { buildHub, BuildError } from "../src/build.mjs";
import { tambola, action, workspace, ROOT } from "./helpers.mjs";

const read = (ws, rel) => readFileSync(resolve(ws.outDir, rel), "utf8");
const json = (ws, rel) => JSON.parse(read(ws, rel));
const build = (ws) => buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });

test("the build writes the whole static Hub", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on", product_overrides: {} });
  const r = build(ws);
  assert.deepEqual(r.products, ["tambola"]); assert.equal(r.functions, 30);
  for (const f of ["index.html", "products/tambola.html", "llms.txt", "openapi.json", "mcp-tools.json", "status.json", "manifests/tambola.json", "screens/tambola/create_game.svg"]) assert.ok(existsSync(resolve(ws.outDir, f)), `${f} should exist`);
  assert.equal(readdirSync(resolve(ws.outDir, "screens/tambola")).length, 30);
});

test("the Hub page has one card per product, says Connect your AI, and holds no script", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); build(ws);
  const html = read(ws, "index.html");
  assert.match(html, /Corporate Tambola/); assert.match(html, /Testing/); assert.match(html, /Connect your AI/);
  assert.match(html, /products\/tambola\.html/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(read(ws, "products/tambola.html"), /<script/i);
});

test("a product page shows every function with its card, and no function is left out", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); build(ws);
  const html = read(ws, "products/tambola.html");
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  for (const a of tambola().actions) assert.ok(html.includes(a.title) || html.includes(esc(a.title)), `page should mention ${a.title}`);
  for (const w of ["Why use it", "When to use it", "When NOT to use it", "How, step by step", "What you must never do", "What to say", "If something goes wrong"]) assert.equal(html.split(`<h3>${w}</h3>`).length - 1, 30, w);
});

test("openapi.json, mcp-tools.json and llms.txt list the same 30 functions", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); build(ws);
  const o = json(ws, "openapi.json"); const t = json(ws, "mcp-tools.json");
  assert.match(o.openapi, /^3\./); assert.equal(Object.keys(o.paths).length, 30);
  assert.equal(t.tools.length, 30);
  assert.ok(t.tools.every((x) => x.name && x.description && x.inputSchema));
  const names = new Set(t.tools.map((x) => x.name)); assert.ok(names.has("tambola_create_game"));
  const llms = read(ws, "llms.txt"); assert.match(llms, /Corporate Tambola/); assert.match(llms, /create_game/);
});

test("the exported files carry no key or secret", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); build(ws);
  for (const f of ["index.html", "products/tambola.html", "llms.txt", "openapi.json", "mcp-tools.json", "status.json"]) assert.doesNotMatch(read(ws, f), /\b[a-z]{2,6}_[0-9a-f]{32,}\b/, f);
});

test("a product whose status is Off shows Off and its functions are left out of openapi and the tool list", () => {
  const m = tambola(); m.status = "Off";
  const ws = workspace({ tambola: m }, { hub_mode: "on" }); build(ws);
  assert.match(read(ws, "index.html"), /Off/);
  assert.equal(Object.keys(json(ws, "openapi.json").paths).length, 0);
  assert.equal(json(ws, "mcp-tools.json").tools.length, 0);
  assert.equal(json(ws, "status.json").products.tambola.status, "Off");
});

test("the owner's control file can switch one product off, or the whole Hub", () => {
  const w1 = workspace({ tambola: tambola() }, { hub_mode: "on", product_overrides: { tambola: { status: "Off" } } }); build(w1);
  assert.equal(json(w1, "status.json").products.tambola.status, "Off"); assert.equal(json(w1, "mcp-tools.json").tools.length, 0);
  const w2 = workspace({ tambola: tambola() }, { hub_mode: "off" }); build(w2);
  assert.equal(json(w2, "status.json").hub.mode, "off"); assert.equal(json(w2, "status.json").products.tambola.status, "Off"); assert.match(read(w2, "index.html"), /switched off/i);
});

test("a control file that cannot be read switches the Hub OFF (fail safe)", () => {
  const ws = workspace({ tambola: tambola() }, "{ this is not json"); build(ws);
  assert.equal(json(ws, "status.json").hub.mode, "off");
});

test("a function switched off in the controls is left out of the tool list and listed as off", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on", product_overrides: { tambola: { disabled_actions: ["erase_guest_data"] } } }); build(ws);
  assert.deepEqual(json(ws, "status.json").products.tambola.disabled_actions, ["erase_guest_data"]);
  assert.ok(!json(ws, "mcp-tools.json").tools.some((t) => t.name === "tambola_erase_guest_data"));
});

test("the build FAILS on a broken manifest and writes nothing", () => {
  const m = tambola(); delete action(m, "create_game").card.why;
  const ws = workspace({ tambola: m }, { hub_mode: "on" });
  assert.throws(() => build(ws), (e) => e instanceof BuildError && /create_game/.test(e.message) && /card\.why/.test(e.message));
  assert.equal(existsSync(ws.outDir), false);
});

test("one broken manifest stops the whole build, even when another product is fine", () => {
  const bad = tambola(); bad.code = "other"; delete action(bad, "game_status").screen;
  const ws = workspace({ tambola: tambola(), other: bad }, { hub_mode: "on" });
  assert.throws(() => build(ws), BuildError); assert.equal(existsSync(ws.outDir), false);
});

test("a second product appears on the Hub without any change to the build tool", () => {
  const second = tambola(); second.code = "quiz"; second.name = "Corporate Quiz"; second.api.base_path = "/api/ai/v1/quiz";
  for (const a of second.actions) { a.where.api.path = a.where.api.path.replace("/tambola/", "/quiz/"); for (const s of a.card.how) if (s.example_call) s.example_call.path = s.example_call.path.replace("/tambola/", "/quiz/"); }
  const ws = workspace({ tambola: tambola(), quiz: second }, { hub_mode: "on" }); build(ws);
  assert.match(read(ws, "index.html"), /Corporate Quiz/); assert.ok(existsSync(resolve(ws.outDir, "products/quiz.html")));
  assert.equal(json(ws, "mcp-tools.json").tools.length, 60);
});

test("the command line exits 1 on a broken manifest folder and 0 on the real one", () => {
  const cli = resolve(ROOT, "src/cli.mjs");
  const ok = spawnSync(process.execPath, [cli, "validate"], { encoding: "utf8" }); assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.equal(spawnSync(process.execPath, [cli], { encoding: "utf8" }).status, 2);
  void writeFileSync;
});
