// node src/cli.mjs validate | build
import { validateAll } from "./validate.mjs";
import { describeChecked } from "./facts.mjs";
import { buildHub, BuildError } from "./build.mjs";

const cmd = process.argv[2];
if (cmd === "validate") {
  let bad = 0;
  for (const r of validateAll()) {
    if (r.ok) console.log(`OK    ${r.file}${describeChecked(r.manifest).length ? `   (facts re-checked in the product code: ${describeChecked(r.manifest).join(", ")})` : ""}`);
    else { bad++; console.log(`FAIL  ${r.file}`); for (const p of r.problems) console.log(`        ${p.where}: ${p.problem}`); }
  }
  process.exit(bad ? 1 : 0);
} else if (cmd === "build") {
  try { const r = buildHub(); console.log(`Built ${r.functions} functions of ${r.products.length} product(s) into ${r.outDir}. Hub mode: ${r.status.hub.mode}.`); }
  catch (e) { if (e instanceof BuildError) { console.error(e.message); process.exit(1); } throw e; }
} else { console.error("Usage: node src/cli.mjs validate | build"); process.exit(2); }
