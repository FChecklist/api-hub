import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const tambola = () => JSON.parse(readFileSync(resolve(ROOT, "manifests/tambola.json"), "utf8"));
export const action = (m, id) => m.actions.find((a) => a.id === id);
export const tmp = () => mkdtempSync(resolve(tmpdir(), "api-hub-test-"));
/** A folder holding the given manifests (code -> object) and, optionally, a controls file. */
export function workspace(manifests, controls) {
  const d = tmp(); mkdirSync(resolve(d, "manifests"));
  for (const [code, m] of Object.entries(manifests)) writeFileSync(resolve(d, "manifests", `${code}.json`), JSON.stringify(m));
  if (controls !== undefined) { mkdirSync(resolve(d, "controls")); writeFileSync(resolve(d, "controls/hub-controls.json"), typeof controls === "string" ? controls : JSON.stringify(controls)); }
  return { dir: d, manifestsDir: resolve(d, "manifests"), controlsPath: resolve(d, "controls/hub-controls.json"), outDir: resolve(d, "dist") };
}
