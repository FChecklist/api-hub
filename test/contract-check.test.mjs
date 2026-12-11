// The CI contract check (tools/contract-check.mjs): a change in a product that changes the manifest must be seen, never silent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { compare, compareRoutes, normalise, checkOne, TARGETS, NOT_COVERED } from "../tools/contract-check.mjs";
import { ROOT } from "./helpers.mjs";

const mnp = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/moneypenny.json"), "utf8"));

test("the same manifest compares OK, and a manifest that only names a newer commit is COMMIT MOVED (not a failure)", () => {
  const a = mnp(); assert.equal(compare(a, mnp()).verdict, "OK");
  const b = mnp(); b.source.commit = "ffffffffffff"; for (const f of b.facts) for (const e of f.evidence) e.commit = "ffffffffffff";
  assert.equal(compare(a, b).verdict, "COMMIT MOVED");
});

test("a change that matters to an AI is DRIFT and names where: a card's words, a key level, a route, a limit, a dropped function", () => {
  const a = mnp();
  const w = mnp(); w.actions.find((x) => x.id === "ask_conversion").where.key_levels[0].may = "do";
  const r1 = compare(a, w); assert.equal(r1.verdict, "DRIFT"); assert.match(r1.detail, /actions/);
  const x = mnp(); x.actions.find((y) => y.id === "get_balance").where.api.path = "/v2/balance"; assert.equal(compare(a, x).verdict, "DRIFT");
  const y = mnp(); y.limits.per_key_per_minute = 5000; assert.equal(compare(a, y).verdict, "DRIFT");
  const z = mnp(); z.actions.pop(); assert.equal(compare(a, z).verdict, "DRIFT");
  const t = mnp(); t.actions[0].card.what += " Extra."; assert.equal(compare(a, t).verdict, "DRIFT");
});

test("normalise removes only the commit the manifest names, nothing else", () => {
  const n = normalise(mnp()); assert.equal(n.source.commit, undefined); assert.ok(n.actions.length > 0); assert.ok(n.facts.length > 0); assert.equal(n.facts[0].evidence[0].commit, undefined); assert.ok(n.facts[0].evidence[0].marker);
});

test("a product folder that is not on the machine is SKIPPED loudly, never OK", () => {
  const r = checkOne("moneypenny", { source: "C:/does/not/exist" });
  if (!existsSync("C:/ct/moneypenny/.git")) { assert.equal(r.verdict, "SKIPPED"); assert.match(r.detail, /did NOT run/); }
  const m2 = checkOne("monopoly", { source: "C:/does/not/exist" }); if (!existsSync("C:/ct/monopoly/.git")) assert.equal(m2.verdict, "SKIPPED");
});

test("the check covers every converter that has a --source and --out, and says what it does not cover", () => {
  for (const k of ["moneypenny", "itservices", "partner", "compliance", "dpdp", "projexa", "monopoly"]) assert.ok(TARGETS[k], k);
  for (const k of ["tambola", "bingo"]) assert.ok(NOT_COVERED[k], k);
});

test("against the real Monopoly folder the committed manifest is OK or only COMMIT MOVED", { skip: !existsSync("C:/ct/monopoly/.git") }, () => { const r = checkOne("monopoly"); assert.ok(["OK", "COMMIT MOVED"].includes(r.verdict), r.verdict + " " + r.detail); });

test("against the real Moneypenny folder the committed manifest is OK or only COMMIT MOVED (never DRIFT or REFUSED)", { skip: !existsSync("C:/ct/moneypenny/.git") }, () => {
  const r = checkOne("moneypenny"); assert.ok(["OK", "COMMIT MOVED"].includes(r.verdict), JSON.stringify(r));
});

test("audit fix: a change in the route table (contracts/*.routes.json) is DRIFT even when the manifest is identical", () => {
  const read = (c) => JSON.parse(readFileSync(resolve(ROOT, "contracts", `${c}.routes.json`), "utf8"));
  const a = read("moneypenny");
  const same = read("moneypenny"); same.commit = "ffffffffffff";
  assert.equal(compareRoutes(a, same), null, "a newer commit alone is not drift");
  const key = read("moneypenny"); key.routes[0].keys = [...key.routes[0].keys, "ai_read"];
  assert.match(compareRoutes(a, key), /differs/);
  const dropped = read("moneypenny"); dropped.routes.pop();
  assert.match(compareRoutes(a, dropped), /differs/);
  const reach = read("moneypenny"); reach.ai_reachable = [...reach.ai_reachable, "POST /v1/admin/x"];
  assert.match(compareRoutes(a, reach), /AI-reachable set or the version|differs/);
  const m = read("monopoly"); const n = read("monopoly"); n.routes[0].idempotency_key = !n.routes[0].idempotency_key;
  assert.match(compareRoutes(m, n), /differs/);
});

test("audit fix: the Suite wiring page shows 'both built' as NOT verified (it must not look as finished as 'verified')", () => {
  const built = resolve(ROOT, "dist/suite-wiring.html");
  if (!existsSync(built)) return; // the build writes it; the full suite builds first
  const html = readFileSync(built, "utf8");
  assert.match(html, /both built, NOT verified/);
  assert.doesNotMatch(html, /<span class="badge ">both built/);
});
