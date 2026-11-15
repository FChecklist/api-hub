// node tools/snapshot.mjs  (npm run snapshot): write snapshots/<code>.json for every manifest, from the manifest as it is now.
// The converters do this for their own manifest. Use this when you changed a manifest by hand ON PURPOSE, then READ the git diff of snapshots/ before committing: that diff is the review.
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { writeSnapshot } from "../src/snapshot.mjs";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let n = 0;
for (const f of readdirSync(resolve(ROOT, "manifests")).filter((x) => x.endsWith(".json")).sort()) { writeSnapshot(JSON.parse(readFileSync(resolve(ROOT, "manifests", f), "utf8")), resolve(ROOT, "snapshots")); n++; }
console.log(`Wrote ${n} snapshot(s) into snapshots/. Read the git diff before you commit.`);
