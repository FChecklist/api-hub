// The live register: a product is Live only with a row in the owner's VERSIONS.csv; every product has an owner and a version slot; dist/version.json answers the Hub version.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT, tambola, workspace } from "./helpers.mjs";
import { loadRegister, registerProblems, statusFor } from "../src/register.mjs";
import { buildHub, BuildError } from "../src/build.mjs";
import { snapshotOf } from "../src/snapshot.mjs";

const manifests = () => readdirSync(resolve(ROOT, "manifests")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(resolve(ROOT, "manifests", f), "utf8")));
const reg = () => loadRegister();

test("every manifest has a register row with the owner, and the register has no row for a product that does not exist", () => {
  const codes = manifests().map((m) => m.code);
  assert.deepEqual(Object.keys(reg().products).sort(), [...codes].sort());
  for (const [c, e] of Object.entries(reg().products)) assert.equal(e.owner, "Rajat Agarwal", c);
  assert.deepEqual(registerProblems(reg(), manifests()), []);
});
test("a product is Live only when the register has its live version and date; the others are Testing", () => {
  for (const m of manifests()) {
    const e = reg().products[m.code]; const live = Boolean(e.live_version && e.live_date);
    assert.equal(m.status, live ? "Live" : "Testing", m.code); assert.equal(statusFor(m.code), m.status, m.code);
    if (live) { assert.match(e.live_version, /^\d+\.\d+\.\d+$/); assert.match(e.live_date, /^\d{4}-\d{2}-\d{2}$/); assert.ok(e.register_address); assert.equal(m.api.deployed, true, m.code + " is Live so its API must be deployed"); }
  }
  assert.deepEqual(manifests().filter((m) => m.status === "Live").map((m) => m.code).sort(), ["dpdp", "projexa"]);
});
test("a manifest marked Live with no register row, or a live row on a Testing manifest, is refused", () => {
  const m = tambola(); m.status = "Live"; m.api.deployed = true;
  assert.ok(registerProblems(reg(), [m]).some((p) => /Live but VERSIONS\.csv shows no live version/.test(p.problem)));
  const d = manifests().find((x) => x.code === "dpdp"); d.status = "Testing";
  assert.ok(registerProblems(reg(), [d]).some((p) => /still says Testing/.test(p.problem)));
  assert.ok(registerProblems(reg(), [{ ...tambola(), code: "nobody" }]).some((p) => /has no row/.test(p.problem)));
});
test("the register agrees with the owner's VERSIONS.csv (checked only when that file sits one folder up)", { skip: !existsSync(resolve(ROOT, "..", "VERSIONS.csv")) && "VERSIONS.csv is not next to the repo" }, () => {
  const csv = readFileSync(resolve(ROOT, "..", "VERSIONS.csv"), "utf8");
  for (const [c, e] of Object.entries(reg().products)) if (e.live_version) {
    const row = csv.split(/\r?\n/).find((l) => l.startsWith(e.register_address + ","));
    assert.ok(row, `${c}: no VERSIONS.csv row for ${e.register_address}`);
    assert.ok(row.split(",").includes(e.live_version) && row.split(",").includes(e.live_date), `${c}: version or date differs from VERSIONS.csv`);
  }
});
test("the snapshots follow the manifests", () => {
  for (const m of manifests()) assert.deepEqual(JSON.parse(readFileSync(resolve(ROOT, "snapshots", m.code + ".json"), "utf8")), JSON.parse(JSON.stringify(snapshotOf(m))), m.code);
});

// A workspace with a version file, a register and one product (the real products need their repos on the computer, so this does not use them).
function ws(manifest, register, version = { name: "veridian-api-hub", version: "9.9.9", released: "2026-01-01" }) {
  const w = workspace({ [manifest.code]: manifest }, { hub_mode: "on" });
  writeFileSync(resolve(w.dir, "register/live-register.json"), JSON.stringify(register));
  const versionPath = resolve(w.dir, "version.json"); if (version) writeFileSync(versionPath, JSON.stringify(version));
  return { ...w, versionPath };
}
const oneRow = (code, row) => ({ schema_version: 1, products: { [code]: { owner: "Rajat Agarwal", live_version: null, live_date: null, register_address: null, ...row } } });
const plain = () => { const m = tambola(); delete m.facts; return m; };
const build = (w) => buildHub({ manifestsDir: w.manifestsDir, controlsPath: w.controlsPath, outDir: w.outDir, versionPath: w.versionPath });

test("the build writes dist/version.json with the Hub version, and status.json and the Hub page carry the owner and live version", () => {
  const w = ws(plain(), oneRow("tambola", {}));
  build(w);
  const v = JSON.parse(readFileSync(resolve(w.outDir, "version.json"), "utf8"));
  assert.equal(v.version, "9.9.9"); assert.equal(v.name, "veridian-api-hub"); assert.deepEqual(v.live, []);
  const st = JSON.parse(readFileSync(resolve(w.outDir, "status.json"), "utf8")).products.tambola;
  assert.equal(st.owner, "Rajat Agarwal"); assert.equal(st.live_version, null);
  assert.match(readFileSync(resolve(w.outDir, "_headers"), "utf8"), /\/version\.json\s+Cache-Control: no-cache/);
  assert.match(readFileSync(resolve(w.outDir, "index.html"), "utf8"), /Owner: Rajat Agarwal\. Live version: none/);
});
test("the build fails when version.json is missing, and when a Live manifest has no live row", () => {
  const a = ws(plain(), oneRow("tambola", {}), null);
  assert.throws(() => build(a), (e) => e instanceof BuildError && /version\.json/.test(e.message));
  const m = plain(); m.status = "Live"; m.api.deployed = true;
  const b = ws(m, oneRow("tambola", {}));
  assert.throws(() => build(b), (e) => e instanceof BuildError && /Live but VERSIONS\.csv shows no live version/.test(e.message));
});
test("version.json, package.json and the top of CHANGELOG.md all say 0.2.0", () => {
  const v = JSON.parse(readFileSync(resolve(ROOT, "version.json"), "utf8")); const p = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  assert.equal(v.version, "0.2.0"); assert.equal(p.version, v.version); assert.equal(v.released, "2026-12-04");
  assert.match(readFileSync(resolve(ROOT, "CHANGELOG.md"), "utf8"), /^# Changelog\s+## 0\.2\.0 - 2026-12-04/);
});

test("openapi.json info.version is the Hub version from version.json (a built test Hub, and the code that makes it)", () => {
  const w = ws(plain(), oneRow("tambola", {}));
  build(w);
  assert.equal(JSON.parse(readFileSync(resolve(w.outDir, "openapi.json"), "utf8")).info.version, "9.9.9");
  const real = JSON.parse(readFileSync(resolve(ROOT, "version.json"), "utf8")).version;
  assert.doesNotMatch(readFileSync(resolve(ROOT, "src/render.mjs"), "utf8"), /title: "API Hub", version: "\d/, "render.mjs must not hold a version number");
  assert.match(real, /^\d+\.\d+\.\d+$/);
});
test("the build fails with a clear error when register/live-register.json is missing, even for a Live manifest", () => {
  const m = plain(); m.status = "Live"; m.api.deployed = true;
  const w = ws(m, oneRow("tambola", { live_version: "1.0.0", live_date: "2026-01-01", register_address: "x.example.com" }));
  rmSync(resolve(w.dir, "register/live-register.json"));
  assert.throws(() => build(w), (e) => e instanceof BuildError && /live-register\.json/.test(e.message) && /is missing/.test(e.message));
});
test("README and the design doc do not call a Live product Testing (dpdp and projexa are Live 0.2.2 in the register)", () => {
  const reg = loadRegister(); const text = readFileSync(resolve(ROOT, "README.md"), "utf8") + "\n" + readFileSync(resolve(ROOT, "docs/HUB-DESIGN.md"), "utf8");
  for (const code of ["dpdp", "projexa"]) assert.ok(reg.products[code].live_version, code + " must be live in the register");
  assert.doesNotMatch(text, /\(`dpdp`\) \| \d+ \| Testing/); assert.doesNotMatch(text, /\(`projexa`\) \| \d+ \| Testing/);
  assert.doesNotMatch(text, /Done as Testing/); assert.doesNotMatch(text, /projexa\.json`, 16 functions, Testing/); assert.doesNotMatch(text, /Testing: the Hub did not call it/);
  assert.match(text, /register\/live-register\.json/);
});
