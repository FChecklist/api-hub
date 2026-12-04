// THE LIVE REGISTER (register/live-register.json): who owns each product and which version the owner's VERSIONS.csv shows live.
// Rule: a product is Live only when it has a live_version and live_date here. The converters take the status from here, and the build refuses a Live manifest without a row.
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const REGISTER_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "..", "register", "live-register.json");
export function loadRegister(path = REGISTER_PATH) {
  if (!existsSync(path)) return null;
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return undefined; } // undefined: present but unreadable
}
const isLive = (e) => Boolean(e && typeof e.live_version === "string" && e.live_version && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(e.live_date ?? ""));
/** The status a converter writes: Live only when the register has a live version and date for the code. */
export const statusFor = (code, reg = loadRegister()) => (isLive(reg?.products?.[code]) ? "Live" : "Testing");

/** Problems (plain words) between the manifests and the register. */
export function registerProblems(reg, manifests) {
  const out = []; const bad = (where, problem) => out.push({ where, problem });
  if (reg === undefined) return [{ where: "register/live-register.json", problem: "cannot be read: restore it from git" }];
  if (reg === null) return [];
  for (const m of manifests) {
    const e = reg.products?.[m.code];
    if (!e) { bad(`register ${m.code}`, "has no row: add the product with its owner (live_version null when it is not live)"); continue; }
    if (typeof e.owner !== "string" || e.owner.length < 3) bad(`register ${m.code}`, "owner is missing");
    if (m.status === "Live" && !isLive(e)) bad(`register ${m.code}`, "the manifest says Live but VERSIONS.csv shows no live version and date for it: a product is Live only with a register row");
    if (isLive(e) && !e.register_address) bad(`register ${m.code}`, "a live version needs register_address (the VERSIONS.csv row it came from)");
    if (m.status === "Testing" && isLive(e)) bad(`register ${m.code}`, "VERSIONS.csv shows it live but the manifest still says Testing: run the converter again");
  }
  return out;
}
