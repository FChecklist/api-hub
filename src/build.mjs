// THE BUILD: reads every manifest in manifests/, FAILS if any is incomplete, and writes the static Hub into dist/ (nothing else, nothing sent anywhere):
//   index.html (Hub page), products/<code>.html (one page per product), screens/<code>/<function>.svg, llms.txt, openapi.json, mcp-tools.json, status.json, manifests/<code>.json
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, renameSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { validateAll, ROOT } from "./validate.mjs";
import { findSecrets } from "./secrets.mjs";
import { computeStatus } from "./status.mjs";
import { hubPage, productPage, llmsTxt, openapi, mcpTools, exampleSvg, plannedPage } from "./render.mjs";
import { validatePlannedAll, plannedStatus } from "./planned.mjs";
import { suiteProblems, suiteJson, suiteHtml } from "./suite.mjs";
import { page } from "./render.mjs";
import { loadRegister, registerProblems } from "./register.mjs";

export class BuildError extends Error { constructor(problems) { super(`The Hub was not built: ${problems.length} problem(s)\n` + problems.map((p) => `  - ${p.file}: ${p.where}: ${p.problem}`).join("\n")); this.problems = problems; } }

/** Every file under a folder is read; each secret-looking text is reported as a problem. */
export function scanDir(dir, base = dir) {
  const leaks = [];
  for (const n of readdirSync(dir)) {
    const p = resolve(dir, n);
    if (statSync(p).isDirectory()) leaks.push(...scanDir(p, base));
    else for (const name of findSecrets(readFileSync(p, "utf8"))) leaks.push({ file: "dist/" + p.slice(base.length + 1).replaceAll("\\", "/"), where: "(output)", problem: `looks like it contains a key or secret (${name})` });
  }
  return leaks;
}

export function buildHub({ manifestsDir = resolve(ROOT, "manifests"), plannedDir = resolve(manifestsDir, "..", "planned"), wiringPath = resolve(manifestsDir, "..", "wiring", "suite.json"), contractsDir = resolve(manifestsDir, "..", "contracts"), controlsPath = resolve(ROOT, "controls/hub-controls.json"), outDir = resolve(ROOT, "dist"), registerPath = resolve(manifestsDir, "..", "register", "live-register.json"), versionPath = resolve(ROOT, "version.json") } = {}) {
  const results = validateAll(manifestsDir, { snapshotsDir: resolve(manifestsDir, "..", "snapshots") === resolve(ROOT, "snapshots") || existsSync(resolve(manifestsDir, "..", "snapshots")) ? resolve(manifestsDir, "..", "snapshots") : null });
  const problems = results.flatMap((r) => r.problems.map((p) => ({ file: r.file, ...p })));
  const plannedResults = validatePlannedAll(plannedDir, results.map((r) => r.manifest?.code).filter(Boolean));
  problems.push(...plannedResults.flatMap((r) => r.problems.map((p) => ({ file: "planned/" + r.file, ...p }))));
  // THE SUITE (wiring/suite.json): the safeguard rules for the credit suite's members, and the wiring checked against the manifests and the route inventories. A repo without the file has no suite.
  let wiring = null;
  if (existsSync(wiringPath)) {
    try { wiring = JSON.parse(readFileSync(wiringPath, "utf8")); } catch { problems.push({ file: "wiring/suite.json", where: "(file)", problem: "is not readable JSON" }); }
    if (wiring) problems.push(...suiteProblems(wiring, { manifests: results.map((r) => r.manifest).filter(Boolean), planned: plannedResults.map((r) => r.entry).filter(Boolean), contractsDir }));
  }
  // THE LIVE REGISTER (register/live-register.json): a Live product needs a row with a live version and date; a missing file stops the build.
  const register = loadRegister(registerPath);
  if (register === null) throw new BuildError([{ file: "register/live-register.json", where: "(file)", problem: "is missing: the Hub cannot say which products are Live without it. Restore it from git; the build does not guess" }]);
  problems.push(...registerProblems(register, results.map((r) => r.manifest).filter(Boolean)).map((p) => ({ file: "register/live-register.json", ...p })));
  if (problems.length) throw new BuildError(problems);
  const planned = plannedResults.map((r) => r.entry);
  // The owner's control file must exist: a missing one is a build error (it would silently mean "on"). An unreadable one switches the Hub OFF (fail safe).
  if (!existsSync(controlsPath)) throw new BuildError([{ file: "controls/hub-controls.json", where: "(file)", problem: "is missing. Copy it back from git: the off-switch cannot be built without it" }]);
  let controls; try { controls = JSON.parse(readFileSync(controlsPath, "utf8")); } catch { controls = { hub_mode: "unreadable" }; }
  const manifests = results.map((r) => r.manifest);
  const status = computeStatus(manifests, controls);
  for (const [code, p] of Object.entries(status.products)) { const e = register?.products?.[p.alias_of ?? code]; if (e) { p.owner = e.owner; p.live_version = e.live_version ?? null; p.live_date = e.live_date ?? null; } }
  if (planned.length) status.planned = plannedStatus(planned);
  const items = manifests.map((m) => ({ m, st: status.products[m.code] }));

  // Write into a temporary folder, check it, and only then swap it in: a failed or crashed build never leaves a half-written site (and never touches the old one).
  const tmpDir = outDir + ".tmp";
  rmSync(tmpDir, { recursive: true, force: true });
  const w = (rel, text) => { const f = resolve(tmpDir, rel); mkdirSync(resolve(f, ".."), { recursive: true }); writeFileSync(f, typeof text === "string" ? text : JSON.stringify(text, null, 2) + "\n"); };
  w("index.html", hubPage(items, status, { planned, suite: Boolean(wiring) }));
  if (wiring) { const sj = suiteJson(wiring, { manifests, planned, contractsDir }); w("suite-wiring.json", sj); w("suite-wiring.html", suiteHtml(sj, page)); }
  for (const e of planned) { w(`planned/${e.code}.html`, plannedPage(e)); w(`planned/${e.code}.json`, e); }
  for (const { m, st } of items) {
    w(`products/${m.code}.html`, productPage(m, st));
    w(`manifests/${m.code}.json`, m);
    for (const a of m.actions) w(`screens/${m.code}/${a.id}.svg`, exampleSvg(a));
  }
  w("llms.txt", llmsTxt(items, status, planned, { suite: Boolean(wiring) }));
  // The Hub version is read once, before openapi.json, so both files carry the same number.
  if (!existsSync(versionPath)) throw new BuildError([{ file: "version.json", where: "(file)", problem: "is missing: /version.json cannot be built without it" }]);
  const ver = JSON.parse(readFileSync(versionPath, "utf8"));
  w("openapi.json", openapi(items, status, ver.version));
  w("mcp-tools.json", mcpTools(items, status));
  w("status.json", status);
  // /version.json: which version of the Hub this is (copied from the repo's version.json; a test keeps it equal to package.json).
  w("version.json", { name: ver.name, version: ver.version, released: ver.released ?? null, products: manifests.length, live: Object.entries(status.products).filter(([, p]) => !p.alias_of && p.status === "Live").map(([c]) => c).sort() });
  // For Cloudflare Pages: the off-switch file must never be held in a cache.
  w("_headers", "/status.json\n  Cache-Control: no-cache\n/version.json\n  Cache-Control: no-cache\n/*\n  X-Content-Type-Options: nosniff\n");
  // Safety net: nothing the build wrote may look like a key or secret, whatever a renderer added.
  const leaks = scanDir(tmpDir);
  if (leaks.length) { rmSync(tmpDir, { recursive: true, force: true }); throw new BuildError(leaks); }
  rmSync(outDir, { recursive: true, force: true });
  renameSync(tmpDir, outDir);
  return { products: manifests.map((m) => m.code), functions: manifests.reduce((n, m) => n + m.actions.length, 0), status, outDir };
}
