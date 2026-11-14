// THE BUILD: reads every manifest in manifests/, FAILS if any is incomplete, and writes the static Hub into dist/ (nothing else, nothing sent anywhere):
//   index.html (Hub page), products/<code>.html (one page per product), screens/<code>/<function>.svg, llms.txt, openapi.json, mcp-tools.json, status.json, manifests/<code>.json
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { validateAll, ROOT } from "./validate.mjs";
import { computeStatus } from "./status.mjs";
import { hubPage, productPage, llmsTxt, openapi, mcpTools, exampleSvg } from "./render.mjs";

export class BuildError extends Error { constructor(problems) { super(`The Hub was not built: ${problems.length} problem(s)\n` + problems.map((p) => `  - ${p.file}: ${p.where}: ${p.problem}`).join("\n")); this.problems = problems; } }

export function buildHub({ manifestsDir = resolve(ROOT, "manifests"), controlsPath = resolve(ROOT, "controls/hub-controls.json"), outDir = resolve(ROOT, "dist") } = {}) {
  const results = validateAll(manifestsDir);
  const problems = results.flatMap((r) => r.problems.map((p) => ({ file: r.file, ...p })));
  if (problems.length) throw new BuildError(problems);
  let controls = {};
  if (existsSync(controlsPath)) { try { controls = JSON.parse(readFileSync(controlsPath, "utf8")); } catch { controls = { hub_mode: "unreadable" }; } } // an unreadable control file switches the Hub OFF (fail safe)
  const manifests = results.map((r) => r.manifest);
  const status = computeStatus(manifests, controls);
  const items = manifests.map((m) => ({ m, st: status.products[m.code] }));

  rmSync(outDir, { recursive: true, force: true });
  const w = (rel, text) => { const f = resolve(outDir, rel); mkdirSync(resolve(f, ".."), { recursive: true }); writeFileSync(f, typeof text === "string" ? text : JSON.stringify(text, null, 2) + "\n"); };
  w("index.html", hubPage(items, status));
  for (const { m, st } of items) {
    w(`products/${m.code}.html`, productPage(m, st));
    w(`manifests/${m.code}.json`, m);
    for (const a of m.actions) w(`screens/${m.code}/${a.id}.svg`, exampleSvg(a));
  }
  w("llms.txt", llmsTxt(items, status));
  w("openapi.json", openapi(items, status));
  w("mcp-tools.json", mcpTools(items, status));
  w("status.json", status);
  return { products: manifests.map((m) => m.code), functions: manifests.reduce((n, m) => n + m.actions.length, 0), status, outDir };
}
