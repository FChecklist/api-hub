// THE HUB RE-CHECKS EVERY FACT. A fact (a sentence an AI may repeat, such as the fairness line) is only believed when each piece of its evidence can be found:
// the product's repository must be on this computer, the commit it names must exist, the file must be in that commit, and the file must contain the marker text.
// A fact whose repository the Hub does not know, or cannot find, is NOT PROVEN and stops the build. It is never skipped quietly (audit round 2, F4).
// Nothing here changes the repository: it only reads it (git cat-file / git show).
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

/** The product repositories whose code a fact may cite, by the name used in `evidence.repo`. Each is a list of folders to try; the first that exists is used. */
export const FACT_REPOS = {
  tambola: [process.env.CT_GAME_TAMBOLA, "C:/ct/tambola-live-check", "C:/ct/tambola"],
  "veridian-dpdp": [process.env.CT_DPDP, "C:/ct/veridian-dpdp"],
  "compliance-tracker": [process.env.CT_COMPLIANCE_TRACKER, "C:/ct/ct"],
  bingo: [process.env.CT_GAME_BINGO, "C:/ct/bingo"],
  tictactoe: [process.env.CT_GAME_TICTACTOE, "C:/ct/tictactoe"],
  snakesladders: [process.env.CT_GAME_SNAKESLADDERS, "C:/ct/snakesladders"],
  luckbychance: [process.env.CT_GAME_LUCKBYCHANCE, "C:/ct/luckbychance"],
  luckydraw: [process.env.CT_GAME_LUCKYDRAW, "C:/ct/luckydraw", "C:/ct/corporate-luckydraw"],
  "partner-circle": [process.env.CT_PARTNER_CIRCLE, "C:/ct/partner-circle"],
  "voter-list": [process.env.CT_VOTER_LIST, "C:/ct/voter-list"],
  moneypenny: [process.env.CT_MONEYPENNY, "C:/ct/moneypenny"],
  monopoly: [process.env.CT_MONOPOLY, "C:/ct/monopoly"],
  "itservices-console": [process.env.CT_ITSERVICES, "C:/ct/itservices-console"],
};
export const findRepo = (name) => (FACT_REPOS[name] ?? []).filter(Boolean).find((d) => existsSync(resolve(d, ".git"))) ?? null;

const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

/** Problems (plain words) with the evidence of one fact. An empty list means every marker was found in its file at its commit. */
export function checkFactEvidence(fact) {
  const problems = []; const cache = new Map();
  for (const e of fact?.evidence ?? []) {
    if (typeof e?.repo !== "string" || typeof e?.file !== "string" || typeof e?.commit !== "string" || typeof e?.marker !== "string") continue; // the schema reports a malformed entry
    if (!/^[0-9a-f]{7,40}$/.test(e.commit)) continue; // the schema reports a bad commit
    const what = `${e.repo}/${e.file} at ${e.commit}`;
    if (!FACT_REPOS[e.repo]) { problems.push(`not proven: the evidence names the repository '${e.repo}', which the Hub does not know how to check (known: ${Object.keys(FACT_REPOS).join(", ")}). A fact must cite a file the Hub can check.`); continue; }
    const dir = findRepo(e.repo);
    if (!dir) { problems.push(`not proven: the repository '${e.repo}' is not on this computer, so ${what} cannot be checked. Build on a computer that has it.`); continue; }
    let text;
    const key = `${dir}|${e.commit}|${e.file}`;
    if (cache.has(key)) text = cache.get(key);
    else {
      try { git(dir, "cat-file", "-e", `${e.commit}^{commit}`); } catch { problems.push(`not proven: the commit ${e.commit} is not in ${e.repo}`); cache.set(key, null); continue; }
      try { text = git(dir, "show", `${e.commit}:${e.file}`); } catch { text = null; }
      cache.set(key, text);
    }
    if (text === null) { problems.push(`not proven: ${what} does not exist`); continue; }
    if (text === undefined) continue;
    if (!text.includes(e.marker)) problems.push(`not proven: ${what} does not contain the marker text "${e.marker.slice(0, 60)}"`);
  }
  return problems;
}

/** A line for the validate command: which commits the facts were checked against. */
export function describeChecked(manifest) {
  const seen = new Set();
  for (const f of manifest?.facts ?? []) for (const e of f.evidence ?? []) seen.add(`${e.repo}@${e.commit}`);
  return [...seen];
}
