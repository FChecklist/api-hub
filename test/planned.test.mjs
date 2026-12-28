// PLANNED ENTRIES (a product with no API yet): Voter List (Townhall Records) is the first. The tests hold the entry to what is honestly known: it has NO functions, key, address or limits; it is never Live or Testing;
// it is shown on the Hub page and in llms.txt as "no API yet", is absent from openapi.json, mcp-tools.json and the status file's products (so a gateway refuses it as "not registered"); the validator refuses an entry that carries functions
// or an address; a build with a bad entry fails; and, when the product folder is on this computer, a search of its code proves it still has no API key, OpenAPI or MCP route (if that changes, the test fails and a real manifest is needed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { validatePlanned, validatePlannedAll, plannedStatus } from "../src/planned.mjs";
import { findRepo } from "../src/facts.mjs";
import { buildHub, BuildError } from "../src/build.mjs";
import { decideAction } from "../src/status.mjs";
import { tambola, workspace, ROOT } from "./helpers.mjs";

const entry = () => JSON.parse(readFileSync(resolve(ROOT, "planned/voterlist.json"), "utf8"));
const bad = (e, o) => validatePlanned(e, o).map((p) => `${p.where}: ${p.problem}`);

test("voterlist: a short honest entry, Planned, no functions, key, address or limits; says nothing can be called; its facts are proven from the product's code", () => {
  const e = entry(); assert.deepEqual(bad(e), []);
  assert.equal(e.status, "Planned"); assert.equal(e.nothing_to_call, true); assert.match(e.summary, /^NO API YET/);
  for (const k of ["actions", "api", "keys", "limits", "off_switch", "do_not"]) assert.ok(!(k in e), k);
  assert.ok(e.facts.length >= 3); for (const f of e.facts) for (const ev of f.evidence) assert.equal(ev.repo, "voter-list");
  assert.match(e.what_exists, /It is live at voterlist\.townhall-records\.com/); assert.match(e.what_exists, /no other Townhall product folder was found/);
  assert.equal(validatePlannedAll(resolve(ROOT, "planned"), []).every((r) => r.ok), true);
});

test("the validator refuses a planned entry that carries functions, an address, a key or a live status, or that hides what is missing", () => {
  const e = entry();
  assert.ok(bad({ ...e, actions: [{ id: "x" }] }).some((p) => /^actions: a planned entry has no functions/.test(p)));
  assert.ok(bad({ ...e, api: { origin: "https://x.example" } }).some((p) => /^api: a planned entry has no functions/.test(p)));
  assert.ok(bad({ ...e, keys: [] }).some((p) => /^keys:/.test(p))); assert.ok(bad({ ...e, limits: {} }).some((p) => /^limits:/.test(p)));
  for (const status of ["Live", "Testing", "On", ""]) assert.ok(bad({ ...e, status }).some((p) => /^status:.*never Live or Testing/.test(p)), status);
  assert.ok(bad({ ...e, nothing_to_call: false }).some((p) => /^nothing_to_call/.test(p))); assert.ok(bad({ ...e, before_it_can_have_functions: [] }).some((p) => /^before_it_can_have_functions/.test(p)));
  assert.ok(bad({ ...e, no_api_because: "" }).some((p) => /^no_api_because/.test(p))); assert.ok(bad({ ...e, checked: { ...e.checked, commit: "nope" } }).some((p) => /^checked/.test(p)));
  assert.ok(bad({ ...e, schema_version: 2 }).some((p) => /^schema_version/.test(p))); assert.ok(bad(null).length === 1);
  assert.ok(bad({ ...e, summary: e.summary + " key cba_Zq8LmXv9RtPwYb4N2kHs" }).some((p) => /looks like it contains a key or secret/.test(p)));
  assert.ok(bad(e, { manifestCodes: ["voterlist"] }).some((p) => /already a real product with a manifest/.test(p)));
  const planted = entry(); planted.facts[0].evidence[0].marker = "this sentence is not in the product's code anywhere"; assert.ok(bad(planted).some((p) => /not proven/.test(p)));
});

test("the build shows a planned entry as 'no API yet' (page, llms.txt, status.json) and leaves it out of openapi.json, mcp-tools.json and the status products", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on", product_overrides: {} }); const plannedDir = resolve(ws.dir, "planned"); mkdirSync(plannedDir); writeFileSync(resolve(plannedDir, "voterlist.json"), JSON.stringify(entry()));
  const r = buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  assert.deepEqual(r.products, ["tambola"]); assert.equal(r.functions, 30, "a planned entry adds no function");
  const read = (rel) => readFileSync(resolve(ws.outDir, rel), "utf8");
  const index = read("index.html"); assert.match(index, /Planned: no API yet/); assert.match(index, /Nothing can be called yet/); assert.match(index, /planned\/voterlist\.html/);
  const page = read("planned/voterlist.html"); assert.match(page, /There is no API for an AI yet/); assert.ok(!/<h2>Functions/.test(page)); assert.match(page, /What has to be true before it gets functions/);
  const llms = read("llms.txt"); assert.match(llms, /## Planned: no API yet \(nothing to call\)/); assert.match(llms, /Voter List \(Townhall Records\) \[Planned\]/); assert.match(llms, /Do not try to call it/);
  assert.ok(!read("openapi.json").includes("voterlist")); assert.ok(!read("mcp-tools.json").includes("voterlist"));
  const status = JSON.parse(read("status.json")); assert.deepEqual(Object.keys(status.products), ["tambola"]); assert.deepEqual(status.planned, plannedStatus([entry()])); assert.equal(status.planned.voterlist.reads_allowed, false); assert.equal(status.planned.voterlist.writes_allowed, false);
  for (const kind of ["read", "write"]) { const d = decideAction(status, { product: "voterlist", action: "anything", kind }); assert.equal(d.allowed, false, kind); assert.equal(d.code, "product_not_registered", kind); }
  assert.equal(JSON.parse(read("planned/voterlist.json")).code, "voterlist");
});

test("a build with a bad planned entry FAILS (it is never published half-checked)", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); const plannedDir = resolve(ws.dir, "planned"); mkdirSync(plannedDir); writeFileSync(resolve(plannedDir, "voterlist.json"), JSON.stringify({ ...entry(), actions: [{ id: "fake" }] }));
  assert.throws(() => buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir }), (e) => e instanceof BuildError && /planned\/voterlist\.json: actions: a planned entry has no functions/.test(e.message));
  writeFileSync(resolve(plannedDir, "voterlist.json"), JSON.stringify(entry())); writeFileSync(resolve(plannedDir, "other.json"), JSON.stringify({ ...entry() }));
  assert.throws(() => buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir }), /the file must be named voterlist\.json/);
});

test("a build with no planned folder is unchanged (nothing planned, no section)", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  assert.ok(!readFileSync(resolve(ws.outDir, "index.html"), "utf8").includes("Planned: no API yet")); assert.equal(JSON.parse(readFileSync(resolve(ws.outDir, "status.json"), "utf8")).planned, undefined);
});

const dir = findRepo("voter-list");
test("voterlist: the product STILL has no API key, OpenAPI or MCP route (searched in its code at the commit named); if this fails, write a real manifest", { skip: dir ? false : "SKIPPED, NOT PROVEN: the voter-list folder is not on this computer" }, () => {
  const e = entry(); let out = "";
  try { out = execFileSync("git", ["-C", dir, "grep", "-niE", "openapi|\\bmcp\\b|x-api-key|get\\(.authorization", e.checked.commit, "--", "src", "functions", ":!src/vendor"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (err) { assert.equal(err.status, 1, `git grep failed: ${String(err.stderr).slice(0, 100)}`); }
  assert.equal(out.trim(), "", `Voter List now has something that looks like an API: ${out.slice(0, 200)}. The planned entry is out of date: read the product and write a real manifest.`);
  const handler = execFileSync("git", ["-C", dir, "show", `${e.checked.commit}:src/handler.ts`], { encoding: "utf8" });
  assert.match(handler, /route\("POST", "\/api\/auth\/start"/); assert.ok(!/api\/key|apikey|api-key/i.test(handler.replace(/RESEND_API_KEY/g, "")));
});
