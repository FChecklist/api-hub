// ROUND-4 AUDIT M1: the committed snapshot of each product (functions, read/write, who may do it, money flag, irreversible, money reviews, deployed) is compared with the manifest on every build, so a hand edit that the
// converters' drift tests would catch (only when the product folders are on the machine) is caught WITHOUT the folders. Also: a machine-written money review may only name a converter's reviewer, and deployed:true needs a proof.
// These are the auditor's own plants (P2, P6, P11 and friends) run against the real manifests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { validateManifest, validateAll, MACHINE_REVIEWERS } from "../src/validate.mjs";
import { snapshotOf, readSnapshot, writeSnapshot } from "../src/snapshot.mjs";
import { buildHub, BuildError } from "../src/build.mjs";
import { workspace, tambola, ROOT } from "./helpers.mjs";

const CODES = ["tambola", "dpdp", "projexa", "compliance", "bingo", "tictactoe", "snakesladders", "luckbychance", "luckydraw", "partner", "moneypenny", "itservices", "monopoly"];
const SNAPS = resolve(ROOT, "snapshots");
const load = (code) => JSON.parse(readFileSync(resolve(ROOT, `manifests/${code}.json`), "utf8"));
const check = (m, snapshot) => validateManifest(m, undefined, { snapshot }).problems.map((p) => `${p.where}: ${p.problem}`);
const snapOf = (code) => readSnapshot(SNAPS, code);

test("every manifest has a committed snapshot, the snapshot is not stale, and the real Hub validates with snapshots on", () => {
  assert.deepEqual(readdirSync(SNAPS).map((f) => f.replace(/\.json$/, "")).sort(), [...CODES].sort());
  for (const c of CODES) { assert.deepEqual(snapOf(c), snapshotOf(load(c)), `${c}: the snapshot is stale: run the converter or npm run snapshot`); assert.deepEqual(check(load(c), snapOf(c)), [], c); }
  const results = validateAll(resolve(ROOT, "manifests"), { snapshotsDir: SNAPS }); assert.ok(results.every((r) => r.ok), JSON.stringify(results.filter((r) => !r.ok).map((r) => [r.file, r.problems])));
});

test("P2: a hand-added approve_payout with money none and a self-written review is refused (not in the snapshot), whoever wrote the review", () => {
  const m = load("partner"); const a = JSON.parse(JSON.stringify(m.actions.find((x) => x.id === "list_payouts"))); a.id = "approve_payout"; a.title = "Approve a payout"; a.read_write = "write"; a.irreversible = false;
  a.money_reviewed = { by: "Hub converter rule (not a human)", on: "2026-11-15", why_none: "It only records a note and moves no money at all.", human_confirmed: false }; m.actions.push(a);
  assert.ok(check(m, snapOf("partner")).some((p) => /function approve_payout: is not in the snapshot: a function was added by hand/.test(p)));
  const b = load("partner"); const c = JSON.parse(JSON.stringify(a)); c.money_reviewed.by = "Priya Sharma"; b.actions.push(c); assert.ok(check(b, snapOf("partner")).some((p) => /money_reviewed names "Priya Sharma" but no human signed it/.test(p)), "a name with no human sign-off is refused outright");
});

test("a money review can be kept only if a converter wrote it: a changed or hand-written review is refused even with a reviewer name the machine uses", () => {
  const m = load("bingo"); const a = m.actions.find((x) => x.id === "size_speed"); a.money_reviewed.why_none = "It is fine and nothing is paid, honest, nothing at all."; assert.ok(check(m, snapOf("bingo")).some((p) => /money_reviewed differs from the one the converter wrote/.test(p)));
  const t = load("tambola"); const withReview = t.actions.filter((x) => x.money_reviewed); assert.ok(withReview.length >= 8); assert.ok(withReview.every((x) => MACHINE_REVIEWERS.includes(x.money_reviewed.by)), "the existing reviews all name a machine reviewer, none a person");
  const h = load("bingo"); const s = h.actions.find((x) => x.id === "size_speed"); s.money_reviewed = { by: "Asha Rao", on: "2026-11-16", why_none: "Asha Rao read it and it takes no payment itself.", human_confirmed: true }; assert.ok(check(h, snapOf("bingo")).some((p) => /money_reviewed differs/.test(p)), "even a signed review must come with a snapshot that shows it");
});

test("P6: Bingo erase changed from ask_only to do is refused; so are a changed money flag, irreversible flag, method, path and a removed function", () => {
  const m = load("bingo"); m.actions.find((x) => x.id === "erase").where.key_levels[0].may = "do"; assert.ok(check(m, snapOf("bingo")).some((p) => /function erase: who may do it is \["cba_:do"\] but the snapshot says \["cba_:ask_only"\]/.test(p)));
  const t = tambola(); t.actions.find((x) => x.id === "cancel_game").money = "none"; assert.ok(check(t, snapOf("tambola")).some((p) => /function cancel_game: money is "none"/.test(p)));
  const i = load("bingo"); i.actions.find((x) => x.id === "erase").irreversible = false; assert.ok(check(i, snapOf("bingo")).some((p) => /function erase: irreversible is false but the snapshot says true/.test(p)));
  const p = load("partner"); p.actions.find((x) => x.id === "suspend_user").where.api.path = "/v1/admin/users/{id}/erase"; assert.ok(check(p, snapOf("partner")).some((q) => /function suspend_user: path is/.test(q)));
  const r = load("partner"); r.actions = r.actions.filter((x) => x.id !== "queue"); assert.ok(check(r, snapOf("partner")).some((q) => /function queue: is in the snapshot but not in the manifest/.test(q)));
  const k = load("partner"); k.keys[0].level = "full"; assert.ok(check(k, snapOf("partner")).some((q) => /^keys: differ from the snapshot/.test(q)));
});

test("P11: api.deployed true with no proof is refused; with a proof it is still refused until the snapshot shows it; with both it passes; a proof without the claim is refused", () => {
  const m = load("partner"); m.api.deployed = true; assert.ok(check(m, snapOf("partner")).some((p) => /api\.deployed: is true but api\.deployed_proof is missing/.test(p)));
  m.api.deployed_proof = { checked_on: "2026-11-16", url: "https://partner.example.invalid/v1/health", http_status: 200, how: "The owner opened the address and saw /v1/health answer ok.", by: "the owner" }; m.api.origin = "https://partner.example.invalid";
  assert.ok(check(m, snapOf("partner")).some((p) => /api\.deployed: is true but the snapshot says false/.test(p)), "the snapshot still says not deployed");
  assert.deepEqual(check(m, snapshotOf(m)), [], "with a proof and a refreshed snapshot it is accepted");
  const n = load("partner"); n.api.deployed_proof = { checked_on: "2026-11-16", how: "The owner opened the address and saw it answer." }; assert.ok(check(n, snapOf("partner")).some((p) => /api\.deployed_proof: is given but api\.deployed is not true/.test(p)));
  const thin = load("partner"); thin.api.deployed = true; thin.api.deployed_proof = { checked_on: "2026-11-16", how: "yes" }; assert.ok(check(thin, snapshotOf(thin)).some((p) => /api.deployed_proof.how: is too short/.test(p)));
});

test("a build with the repo's own snapshots fails when a manifest was edited by hand, and passes once the snapshot is refreshed (the diff of snapshots/ is the review)", () => {
  const ws = workspace({ tambola: tambola() }, { hub_mode: "on", product_overrides: {} }); const snaps = resolve(ws.dir, "snapshots"); mkdirSync(snaps); writeSnapshot(tambola(), snaps);
  const go = () => buildHub({ manifestsDir: ws.manifestsDir, controlsPath: ws.controlsPath, outDir: ws.outDir });
  go(); // unchanged: fine
  const edited = tambola(); edited.actions.find((x) => x.id === "game_status").where.key_levels[0].may = "no"; // a hand edit on a copy:
  const ws2 = workspace({ tambola: edited }, { hub_mode: "on", product_overrides: {} }); mkdirSync(resolve(ws2.dir, "snapshots")); writeSnapshot(tambola(), resolve(ws2.dir, "snapshots"));
  assert.throws(() => buildHub({ manifestsDir: ws2.manifestsDir, controlsPath: ws2.controlsPath, outDir: ws2.outDir }), (e) => e instanceof BuildError && /function game_status: who may do it is/.test(e.message));
  writeSnapshot(edited, resolve(ws2.dir, "snapshots")); buildHub({ manifestsDir: ws2.manifestsDir, controlsPath: ws2.controlsPath, outDir: ws2.outDir });
  const ws3 = workspace({ tambola: tambola() }, { hub_mode: "on", product_overrides: {} }); mkdirSync(resolve(ws3.dir, "snapshots")); // snapshots folder present but no file for the product
  assert.throws(() => buildHub({ manifestsDir: ws3.manifestsDir, controlsPath: ws3.controlsPath, outDir: ws3.outDir }), /there is no snapshot for tambola/);
});

test("the converters write the snapshot beside the manifest (so a converter run and a hand edit are told apart)", () => {
  for (const f of ["tambola", "dpdp", "projexa", "compliance", "games", "partner"]) assert.match(readFileSync(resolve(ROOT, `tools/convert-${f}.mjs`), "utf8"), /writeSnapshot\(m, resolve\(ROOT, "snapshots"\)\)/, f);
});
