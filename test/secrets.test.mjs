import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { SECRET_PATTERNS, findSecrets } from "../src/secrets.mjs";
import { validateManifest } from "../src/validate.mjs";
import { buildHub, scanDir, BuildError } from "../src/build.mjs";
import { tambola, action, tmp, workspace } from "./helpers.mjs";

for (const p of SECRET_PATTERNS) {
  test(`secret guard: a planted ${p.name} is refused, and ONLY this pattern catches it (remove the pattern and the test fails)`, () => {
    const m = tambola(); action(m, "game_status").card.what += ` Note: ${p.sample} end.`;
    const r = validateManifest(m);
    assert.ok(r.problems.some((x) => x.where === "(manifest)" && x.problem.includes(p.name)), `the guard missed ${p.name}: ${r.problems.map((x) => x.problem)}`);
    assert.deepEqual(findSecrets(p.sample, SECRET_PATTERNS.filter((q) => q !== p)), [], `${p.name}: another pattern also catches this sample, so removing ${p.name} would go unnoticed`);
  });
}

test("secret guard: the real key shapes from the audit are all refused", () => {
  for (const s of ["rzp_live_AbCdEf1234567890", "ghp_" + "A".repeat(36), "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0", "sb_secret_abcdefghij12", "a".repeat(5) + "0123456789abcdef".repeat(3), "cta_" + "Ab3".repeat(8)]) assert.ok(findSecrets(s).length > 0, s);
});
test("secret guard: the prefixes on their own, and the placeholders, are allowed", () => {
  for (const s of ["The organizer key starts with ctk_ and the AI key with cta_.", "Authorization: Bearer <key>", "Idempotency-Key: 0123456789", "commit 8cba311", "cta_ key"]) assert.deepEqual(findSecrets(s), [], s);
});
test("the real Tambola manifest and its whole output pass the guard", () => {
  assert.deepEqual(findSecrets(JSON.stringify(tambola())), []);
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on" }); buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  assert.deepEqual(scanDir(ws.outDir), []);
});
test("the build scans everything it wrote: a planted secret in any output file is found, in any folder", () => {
  const d = tmp(); mkdirSync(resolve(d, "sub/deeper"), { recursive: true });
  writeFileSync(resolve(d, "sub/deeper/page.html"), "<p>fine</p>"); writeFileSync(resolve(d, "sub/deeper/leak.txt"), "token rzp_test_AbCdEf1234567890 here");
  const leaks = scanDir(d); assert.equal(leaks.length, 1); assert.equal(leaks[0].file, "dist/sub/deeper/leak.txt"); assert.match(leaks[0].problem, /Razorpay/);
  assert.ok(BuildError);
});
