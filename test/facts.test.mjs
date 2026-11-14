// The fairness line "No one knows the next number" is in the manifest ONLY because the game's own code proves it, and the manifest cites the file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { validateManifest } from "../src/validate.mjs";
import { buildHub } from "../src/build.mjs";
import { verifiedFacts, FACT_DEFS, findGame } from "../tools/convert-tambola.mjs";
import { tambola, workspace, tmp } from "./helpers.mjs";

const game = findGame(null);
const skip = game ? false : "SKIPPED, NOT PROVEN: the Tambola game folder is not on this computer, so the fairness line was not checked against the game's code";
const problems = (m) => validateManifest(m).problems.map((p) => `${p.where}: ${p.problem}`);

test("the manifest carries the fairness line with its evidence", () => {
  const f = tambola().facts?.find((x) => x.id === "no_one_knows_next_number");
  assert.ok(f, "the fact is missing"); assert.match(f.line, /^No one knows the next number\./); assert.ok(f.evidence.length >= 3); assert.match(f.limits, /not shown by running a live game/);
  for (const e of f.evidence) { assert.match(e.commit, /^[0-9a-f]{12}$/); assert.match(e.file, /^packages\/beacon\/src\//); assert.ok(e.marker.length >= 10); }
});
test("every marker the manifest cites is really in the game's own file (re-checked now)", { skip }, () => {
  for (const e of tambola().facts[0].evidence) assert.ok(readFileSync(resolve(game, e.file), "utf8").includes(e.marker), `${e.file} does not contain: ${e.marker}`);
});
test("the converter refuses to write the fact when the proof is not in the game's code", () => {
  const d = tmp(); execFileSync("git", ["init", "-q", d]); execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t.test", "commit", "-q", "--allow-empty", "-m", "x"]);
  assert.deepEqual(verifiedFacts(d), [], "an empty game folder proves nothing");
  mkdirSync(resolve(d, "packages/beacon/src"), { recursive: true });
  writeFileSync(resolve(d, "packages/beacon/src/index.ts"), "// random numbers, trust us");
  writeFileSync(resolve(d, "packages/beacon/src/control.ts"), "// the Host picks the next number");
  assert.deepEqual(verifiedFacts(d), [], "files without the markers prove nothing");
  assert.deepEqual(verifiedFacts(null), []);
  writeFileSync(resolve(d, "packages/beacon/src/index.ts"), FACT_DEFS[0].evidence.filter((e) => e.file.endsWith("index.ts")).map((e) => "// " + e.marker).join("\n"));
  writeFileSync(resolve(d, "packages/beacon/src/control.ts"), FACT_DEFS[0].evidence.filter((e) => e.file.endsWith("control.ts")).map((e) => "// " + e.marker).join("\n"));
  const got = verifiedFacts(d); assert.equal(got.length, 1); assert.equal(got[0].id, "no_one_knows_next_number");
});
test("the validator refuses a fact with no evidence, a bad commit, 'we/us', or a promise nobody can keep", () => {
  const base = () => tambola();
  let m = base(); m.facts[0].evidence = []; assert.ok(problems(m).some((p) => p.includes("evidence")));
  m = base(); m.facts[0].evidence[0].commit = "nothex"; assert.ok(problems(m).length > 0);
  m = base(); m.facts[0].line += " We checked it."; assert.ok(problems(m).some((p) => p.includes("fact no_one_knows_next_number") && p.includes("we")));
  for (const word of ["It is 100% fair.", "It is certified.", "It is cheat-proof.", "We guarantee it."]) { m = base(); m.facts[0].limits += " " + word; assert.ok(problems(m).some((p) => p.includes("promise nobody can keep")), word); }
  m = base(); delete m.facts[0].limits; assert.ok(problems(m).length > 0);
});
test("the page and llms.txt print the line and cite the files; nothing promises more than the code proves", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  const page = readFileSync(resolve(ws.outDir, "products/tambola.html"), "utf8"); const llms = readFileSync(resolve(ws.outDir, "llms.txt"), "utf8");
  assert.match(page, /No one knows the next number\./); assert.match(page, /packages\/beacon\/src\/index\.ts/); assert.match(page, /packages\/beacon\/src\/control\.ts/); assert.match(page, /commit c[0-9a-f]{11}/);
  assert.match(llms, /You may say \(proven in the product's own code/); assert.match(llms, /No one knows the next number\./);
  const promise = /\b100 ?%|\b(certified|cheat-?proof|unhackable|guaranteed)\b/i; // the do_not rule that DENIES these words is allowed; the fact itself may not use them
  assert.doesNotMatch(JSON.stringify(tambola().facts), promise); assert.doesNotMatch(llms.split("\n").filter((l) => l.startsWith("You may say")).join("\n"), promise);
  assert.doesNotMatch(page.slice(page.indexOf("What the product's own code proves")), promise);
});
