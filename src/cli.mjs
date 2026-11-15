// node src/cli.mjs validate | build
import { resolve } from "node:path";
import { validateAll, ROOT } from "./validate.mjs";
import { describeChecked } from "./facts.mjs";
import { buildHub, BuildError } from "./build.mjs";
import { validatePlannedAll } from "./planned.mjs";

const cmd = process.argv[2];
if (cmd === "validate") {
  let bad = 0;
  for (const r of validateAll(undefined, { snapshotsDir: resolve(ROOT, "snapshots") })) {
    if (r.ok) console.log(`OK    ${r.file}${describeChecked(r.manifest).length ? `   (facts re-checked in the product code: ${describeChecked(r.manifest).join(", ")})` : ""}`);
    else { bad++; console.log(`FAIL  ${r.file}`); for (const p of r.problems) console.log(`        ${p.where}: ${p.problem}`); }
  }
  const codes = validateAll().map((r) => r.manifest?.code).filter(Boolean);
  for (const r of validatePlannedAll(undefined, codes)) {
    if (r.ok) console.log(`OK    planned/${r.file}   (no API yet: no functions, nothing to call)`);
    else { bad++; console.log(`FAIL  planned/${r.file}`); for (const p of r.problems) console.log(`        ${p.where}: ${p.problem}`); }
  }
  process.exit(bad ? 1 : 0);
} else if (cmd === "build") {
  try { const r = buildHub(); console.log(`Built ${r.functions} functions of ${r.products.length} product(s) into ${r.outDir}. Hub mode: ${r.status.hub.mode}.`); }
  catch (e) { if (e instanceof BuildError) { console.error(e.message); process.exit(1); } throw e; }
} else { console.error("Usage: node src/cli.mjs validate | build"); process.exit(2); }
