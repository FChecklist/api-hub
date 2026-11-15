// THE SNAPSHOT: a small committed record of what matters most in each manifest (round-4 audit M1): which functions exist, whether each reads or writes, who may do it (the key levels), the money flag, whether it is irreversible,
// the money reviews (who, why), and whether the product says it is deployed. The converters write it when they write a manifest (and `npm run snapshot` writes it for a hand change). The BUILD compares every manifest with its snapshot,
// so a hand edit of any of those things (an added "approve" function, a key level changed from ask_only to do, a money flag, a self-written review, deployed:true) makes the build fail until a person runs the snapshot step and the change shows up
// in the git diff of snapshots/. It is a TRIPWIRE for careless or sneaky hand edits, not proof that the numbers are right: whoever runs `npm run snapshot` blesses the manifest as it is, and that diff is the thing to read.
// It needs no product folder, so it holds on a machine that does not have them (the drift tests, which compare with the product itself, skip there).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export const snapshotOf = (m) => ({
  code: m.code, status: m.status,
  api: { auth: m.api?.auth ?? "bearer_key", origin: m.api?.origin ?? null, base_path: m.api?.base_path ?? null, deployed: m.api?.deployed === true, deployed_proof: m.api?.deployed_proof ?? null },
  keys: (m.keys ?? []).map((k) => `${k.prefix}:${k.level}`),
  actions: (m.actions ?? []).map((a) => ({
    id: a.id, read_write: a.read_write, method: a.where?.api?.method, path: a.where?.api?.path,
    may: (a.where?.key_levels ?? []).map((k) => `${k.prefix}:${k.may}`), money: a.money, money_needs_person: a.money_needs_person, irreversible: a.irreversible === true,
    ...(a.money_reviewed ? { money_reviewed: { by: a.money_reviewed.by, human_confirmed: a.money_reviewed.human_confirmed === true, why_none: a.money_reviewed.why_none } } : {}),
  })),
});

export const snapshotPath = (dir, code) => resolve(dir, `${code}.json`);
export function writeSnapshot(m, dir) { mkdirSync(dir, { recursive: true }); writeFileSync(snapshotPath(dir, m.code), JSON.stringify(snapshotOf(m), null, 2) + "\n"); }
export function readSnapshot(dir, code) { const f = snapshotPath(dir, code); if (!existsSync(f)) return null; try { return JSON.parse(readFileSync(f, "utf8")); } catch { return undefined; } }

/** The differences (plain words) between a manifest and its snapshot. An empty list means they agree. */
export function snapshotProblems(m, snap) {
  const out = []; const bad = (where, problem) => out.push({ where, problem });
  if (snap === null) return [{ where: "snapshots", problem: `there is no snapshot for ${m?.code}: run the converter, or npm run snapshot, and read the new file before committing it` }];
  if (snap === undefined) return [{ where: "snapshots", problem: `the snapshot for ${m?.code} cannot be read: restore it from git` }];
  const now = snapshotOf(m); const fix = "if this change is meant, run the converter or npm run snapshot and read the change in snapshots/ before committing";
  for (const k of ["code", "status"]) if (snap[k] !== now[k]) bad(k, `is ${JSON.stringify(now[k])} but the snapshot says ${JSON.stringify(snap[k])}: ${fix}`);
  for (const k of ["auth", "origin", "base_path", "deployed"]) if (snap.api?.[k] !== now.api[k]) bad(`api.${k}`, `is ${JSON.stringify(now.api[k])} but the snapshot says ${JSON.stringify(snap.api?.[k])}: ${fix}`);
  if (JSON.stringify(snap.api?.deployed_proof ?? null) !== JSON.stringify(now.api.deployed_proof)) bad("api.deployed_proof", `differs from the snapshot: ${fix}`);
  if (JSON.stringify(snap.keys) !== JSON.stringify(now.keys)) bad("keys", `differ from the snapshot (${JSON.stringify(now.keys)} against ${JSON.stringify(snap.keys)}): ${fix}`);
  const before = new Map((snap.actions ?? []).map((a) => [a.id, a])); const after = new Map(now.actions.map((a) => [a.id, a]));
  for (const id of after.keys()) if (!before.has(id)) bad(`function ${id}`, `is not in the snapshot: a function was added by hand (a converter would have written the snapshot too). ${fix}`);
  for (const id of before.keys()) if (!after.has(id)) bad(`function ${id}`, `is in the snapshot but not in the manifest: a function was removed. ${fix}`);
  for (const [id, a] of after) {
    const b = before.get(id); if (!b) continue;
    for (const k of ["read_write", "method", "path", "money", "money_needs_person", "irreversible"]) if (a[k] !== b[k]) bad(`function ${id}`, `${k} is ${JSON.stringify(a[k])} but the snapshot says ${JSON.stringify(b[k])}: ${fix}`);
    if (JSON.stringify(a.may) !== JSON.stringify(b.may)) bad(`function ${id}`, `who may do it is ${JSON.stringify(a.may)} but the snapshot says ${JSON.stringify(b.may)}: ${fix}`);
    if (JSON.stringify(a.money_reviewed ?? null) !== JSON.stringify(b.money_reviewed ?? null)) bad(`function ${id}`, `money_reviewed differs from the one the converter wrote (a review may only come from a converter, not be written by hand): ${fix}`);
  }
  return out;
}
