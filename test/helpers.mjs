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
  // The build needs the live register. This one has a row per product: Live manifests get a made-up live version (these tests are not about the register).
  mkdirSync(resolve(d, "register"));
  writeFileSync(resolve(d, "register/live-register.json"), JSON.stringify({ schema_version: 1, products: Object.fromEntries(Object.entries(manifests).map(([code, m]) => [code, { owner: "Test Owner", live_version: m?.status === "Live" ? "1.0.0" : null, live_date: m?.status === "Live" ? "2026-01-01" : null, register_address: m?.status === "Live" ? "test.example.com" : null }])) }));
  if (controls !== undefined) { mkdirSync(resolve(d, "controls")); writeFileSync(resolve(d, "controls/hub-controls.json"), typeof controls === "string" ? controls : JSON.stringify(controls)); }
  return { dir: d, manifestsDir: resolve(d, "manifests"), controlsPath: resolve(d, "controls/hub-controls.json"), outDir: resolve(d, "dist") };
}
