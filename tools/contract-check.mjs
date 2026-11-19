// THE CONTRACT CHECK: run the Hub's converter against a product's code and compare the result with the manifest the Hub has committed.
//   node tools/contract-check.mjs [--product moneypenny] [--source <product folder>] [--all]
// A product's builder (or CI in the product's repository, see docs/CI-CONTRACT-CHECK.md) runs this, so that a change in the product that matters to an AI can NOT break its manifest silently:
//   OK            the converter's fresh answer is the committed manifest (apart from the commit it read).
//   COMMIT MOVED  only the commit the manifest names is older: nothing that matters to an AI changed. Re-run the converter when convenient. Not a failure.
//   DRIFT         the product changed in a way that changes the manifest (a route, a key type, a word the converter reads). FAILS: re-run the converter and read the diff of manifests/ and snapshots/.
//   REFUSED       the converter refused (a new route with no card and no reason, a read key reaching more, a write without an Idempotency-Key ...). FAILS: a person must read the change first.
//   SKIPPED       the product folder is not on this machine (said loudly, never quiet).
// Exit code 0 only when nothing is DRIFT or REFUSED. It reads the product and writes only to a temporary folder.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const TARGETS = {
  moneypenny: { converter: "convert-moneypenny.mjs", folders: [process.env.CT_MONEYPENNY, "C:/ct/moneypenny"] },
  itservices: { converter: "convert-itservices.mjs", folders: [process.env.CT_ITSERVICES, "C:/ct/itservices-console"] },
  partner: { converter: "convert-partner.mjs", folders: [process.env.CT_PARTNER_CIRCLE, "C:/ct/partner-circle"] },
  compliance: { converter: "convert-compliance.mjs", folders: [process.env.CT_COMPLIANCE_TRACKER, "C:/ct/ct"] },
  dpdp: { converter: "convert-dpdp.mjs", folders: [process.env.CT_DPDP, "C:/ct/veridian-dpdp"] },
  projexa: { converter: "convert-projexa.mjs", folders: [process.env.CT_PROJEXA, "C:/ct/projexa"] },
  monopoly: { converter: "convert-monopoly.mjs", folders: [process.env.CT_MONOPOLY, "C:/ct/monopoly"] },
};
export const NOT_COVERED = { tambola: "its drift test (test/convert.test.mjs) covers it; its converter takes other arguments", bingo: "the four games are converted together: use npm run convert:games and the drift test in test/games.test.mjs" };;

/** The manifest without the parts that only say which commit was read, so a newer commit that changed nothing that matters compares equal. */
export function normalise(m) {
  const c = JSON.parse(JSON.stringify(m));
  if (c.source) { delete c.source.commit; delete c.source.branch; delete c.source.notes; } // the notes say whether the folder had uncommitted changes when it was read: that is the state of one machine, not of the contract
  for (const f of c.facts ?? []) for (const e of f.evidence ?? []) delete e.commit;
  return c;
}
export function compare(committed, fresh) {
  const a = JSON.stringify(normalise(committed)); const b = JSON.stringify(normalise(fresh));
  if (a === b) return { verdict: committed.source?.commit === fresh.source?.commit ? "OK" : "COMMIT MOVED", detail: committed.source?.commit === fresh.source?.commit ? "" : `the manifest names ${committed.source?.commit}, the product is at ${fresh.source?.commit}; nothing that matters to an AI changed` };
  const diff = []; const isObj = (v) => v !== null && typeof v === "object";
  const walk = (x, y, p) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (isObj(x) && isObj(y) && Array.isArray(x) === Array.isArray(y)) {
      if (Array.isArray(x)) { const id = (v) => (isObj(v) && (v.id ?? v.code ?? v.n) !== undefined ? String(v.id ?? v.code ?? v.n) : null); const byKey = x.every((v) => id(v) !== null) && y.every((v) => id(v) !== null);
        if (byKey) { const ys = new Map(y.map((v) => [id(v), v])); const xs = new Map(x.map((v) => [id(v), v])); for (const k of new Set([...xs.keys(), ...ys.keys()])) walk(xs.get(k), ys.get(k), `${p}[${k}]`); return; }
        for (let i = 0; i < Math.max(x.length, y.length); i++) walk(x[i], y[i], `${p}[${i}]`); return; }
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], p ? `${p}.${k}` : k); return;
    }
    diff.push(p || "(root)");
  };
  walk(normalise(committed), normalise(fresh), "");
  return { verdict: "DRIFT", detail: `the manifest differs from what the converter now makes at: ${diff.slice(0, 8).join(", ")}${diff.length > 8 ? ` (and ${diff.length - 8} more)` : ""}` };
}

/** The route table without the commit it was read at. Returns a sentence when the two differ, else null. */
export function compareRoutes(committed, fresh) {
  const strip = (r) => { const c = JSON.parse(JSON.stringify(r)); delete c.commit; return c; };
  if (JSON.stringify(strip(committed)) === JSON.stringify(strip(fresh))) return null;
  const key = (r) => (r.method && r.path ? `${r.method} ${r.path}` : null);
  const a = new Map((committed.routes ?? []).map((r) => [key(r), JSON.stringify(r)])); const b = new Map((fresh.routes ?? []).map((r) => [key(r), JSON.stringify(r)]));
  const changed = [...new Set([...a.keys(), ...b.keys()])].filter((k) => k && a.get(k) !== b.get(k));
  return `contracts/${committed.repo ?? "?"}.routes.json differs from what the converter now reads${changed.length ? ` at: ${changed.slice(0, 6).join(", ")}${changed.length > 6 ? ` (and ${changed.length - 6} more)` : ""}` : " (not in the route list: the AI-reachable set or the version)"}`;
}

export function checkOne(code, { source = null } = {}) {
  const t = TARGETS[code]; if (!t) return { code, verdict: "SKIPPED", detail: NOT_COVERED[code] ?? "no converter is registered for it" };
  const dir = [source, ...t.folders].filter(Boolean).find((d) => existsSync(resolve(d, ".git")));
  if (!dir) return { code, verdict: "SKIPPED", detail: `the product folder is not on this machine (looked in ${t.folders.filter(Boolean).join(", ")}): this check did NOT run` };
  const tmp = mkdtempSync(resolve(tmpdir(), "contract-check-")); const out = resolve(tmp, `${code}.json`);
  try {
    try { execFileSync("node", [resolve(ROOT, "tools", t.converter), "--source", dir, "--out", out], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], cwd: ROOT }); }
    catch (e) { return { code, verdict: "REFUSED", detail: String(e.stderr || e.message).trim().split("\n")[0].slice(0, 300) }; }
    const fresh = JSON.parse(readFileSync(out, "utf8")); const committed = JSON.parse(readFileSync(resolve(ROOT, "manifests", `${code}.json`), "utf8"));
    const r = compare(committed, fresh);
    // the route table the Suite wiring check reads (contracts/<code>.routes.json) is checked too: a change there with an identical manifest is still drift
    const freshRoutes = out.replace(/\.json$/, ".routes.json"); const committedRoutes = resolve(ROOT, "contracts", `${code}.routes.json`);
    if (r.verdict !== "DRIFT" && existsSync(freshRoutes) && existsSync(committedRoutes)) {
      const rr = compareRoutes(JSON.parse(readFileSync(committedRoutes, "utf8")), JSON.parse(readFileSync(freshRoutes, "utf8")));
      if (rr) return { code, verdict: "DRIFT", detail: rr };
    }
    return { code, ...r };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

async function main() {
  const args = process.argv.slice(2); const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const codes = arg("--product") ? [arg("--product")] : args.includes("--all") ? [...Object.keys(TARGETS), ...Object.keys(NOT_COVERED)] : Object.keys(TARGETS);
  let failed = false;
  for (const code of codes) { const r = checkOne(code, { source: arg("--source") }); console.log(`${r.verdict.padEnd(13)} ${code}${r.detail ? "  " + r.detail : ""}`); if (r.verdict === "DRIFT" || r.verdict === "REFUSED") failed = true; }
  if (failed) console.error("\nThe contract check FAILED: a product changed in a way that changes what an AI is told. Read the change, run the converter (npm run convert:<code>), read the diff of manifests/ and snapshots/, and commit it.");
  process.exit(failed ? 1 : 0);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
