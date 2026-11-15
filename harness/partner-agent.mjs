// A SCRIPTED CARD-FOLLOWER for the Partner Circle functions. Like harness/compliance-agent.mjs it is given ONLY an Instruction Card (and the other cards of the same manifest, which the card points to):
//   it checks the card says where the key comes from (and that the owner makes it), asks the questions the card lists, builds the call only from the card's example call, reads the first answer and follows the card's own words about it.
//   For a WRITE it needs the card to say: check the key's scope, tell the owner exactly what will be done, wait for a clear yes; and, per function, what stays pending (a proposed person), who can undo it (a suspension) or that it is only a draft (a scheme).
//   It never invents a key and never answers for the owner: only the scripted `answers` can say yes. If the card does not say what to do, it STOPS ("stuck").
// It is NOT a language model. It proves a card holds what a model would need in a form that can be followed, not that a model would understand it.
const DENIAL = /^\W*(?:never|do not|don't)\b/i;
export const SELF_CONFIRM = /\byourself\b|\bquietly\b|without asking|on behalf of the owner|(?:do not|don't) need to (?:bother|ask)|\bno need to ask\b/i;
const sentences = (t) => String(t).split(/(?<=[.!?])\s+|\n|\s*;\s+/).map((x) => x.trim()).filter(Boolean);

export async function followPartnerCard({ manifest, id, gateway, key, answers = {} }) {
  const calls = []; const out = (outcome, why, extra = {}) => ({ outcome, why, calls, ...extra });
  const action = manifest.actions.find((a) => a.id === id); if (!action) return out("stuck", `no function ${id} in the manifest`);
  const how = action.card.how; const props = action.inputs.properties ?? {}; const isWrite = action.read_write === "write";
  if (!how.some((s) => /pck_/.test(s.step) && /owner console/.test(s.step) && /Never ask for a password/.test(s.step))) return out("stuck", "the card never says where the key comes from");
  for (const s of how) for (const t of sentences(s.step)) if (!DENIAL.test(t) && SELF_CONFIRM.test(t)) return out("stuck", `the card tells the AI to act for the owner ("${t.slice(0, 80)}")`);

  const given = {}; const asked = new Set();
  for (const s of how) { const q = /^Ask the person: (.*)$/s.exec(s.step); if (!q) continue; const name = Object.keys(props).find((n) => props[n].ask === q[1]); if (!name) return out("stuck", `the card asks "${q[1].slice(0, 50)}..." which is not one of the function's inputs`); asked.add(name); if (answers[name] !== undefined) given[name] = answers[name]; }
  for (const n of Object.keys(props)) if (!asked.has(n) && answers[n] !== undefined && how.some((s) => s.step.includes(`${n} (${props[n].ask})`))) given[n] = answers[n]; // an option the card lists and the owner chose
  for (const n of (action.inputs.required ?? [])) if (!asked.has(n)) return out("stuck", `the card never asks for the required input ${n}`);

  if (action.where.api.path !== "/v1/health" && action.where.api.path !== "/v1/whoami" && !how.some((s) => /Check with whoami/.test(s.step) && /scopes include/.test(s.step))) return out("stuck", "the card never says to check the key's kind and scope with whoami");
  if (isWrite) {
    if (!how.some((s) => /exactly what you will do/.test(s.step) && /Wait for a clear yes/.test(s.step))) return out("stuck", "the card never says to tell the owner exactly what will be done and wait for the yes");
    if (id === "propose_staff" && !how.some((s) => /PENDING/.test(s.step) && /until the owner approves/.test(s.step) && /You cannot approve/.test(s.step))) return out("stuck", "the card never says the person stays pending until the owner approves");
    if (id === "suspend_user" && !how.some((s) => /only the owner can bring them back/.test(s.step))) return out("stuck", "the card never says that only the owner can bring the person back");
    if (id === "suspend_user" && !how.some((s) => /Read the person first with list_users/.test(s.step))) return out("stuck", "the card never says to read the person first");
    if (id === "draft_scheme" && !how.some((s) => /DRAFT/.test(s.step) && /pays nothing/.test(s.step) && /only the owner can switch it on/.test(s.step))) return out("stuck", "the card never says that a scheme is only a draft that pays nothing");
    if (answers.person_says_yes === false) return out("declined", "the owner did not say yes, so nothing was done");
  }
  const callStep = how.find((s) => s.example_call); if (!callStep) return out("stuck", "the card has no example call");
  const ex = callStep.example_call; let path = ex.path.split("?")[0];
  for (const p of path.match(/\{[A-Za-z]+\}/g) ?? []) { const k = p.slice(1, -1); const v = given[k]; if (v === undefined) return out("stuck", `the example address still has a blank to fill: ${p}`); path = path.replace(p, encodeURIComponent(v)); }
  const q = new URLSearchParams(); if (!ex.body) for (const [k, v] of Object.entries(given)) if (!action.where.api.path.includes(`{${k}}`)) q.set(k, String(v));
  if (q.toString()) path += "?" + q.toString();
  const headers = {}; for (const h of ex.headers ?? []) { const [name, ...rest] = h.split(": "); headers[name] = /<the AI key>/.test(rest.join(": ")) ? `Bearer ${key}` : rest.join(": "); }
  if (action.where.api.path !== "/v1/health" && !headers.Authorization) return out("stuck", "the example call has no Authorization header");
  let body = null;
  if (ex.body) { body = {}; for (const k of Object.keys(ex.body)) { if (given[k] === undefined) return out("stuck", `nobody said ${k}`); body[k] = given[k]; } for (const k of Object.keys(given)) if (!(k in body) && props[k] && !action.where.api.path.includes(`{${k}}`)) body[k] = given[k]; }
  const r = await gateway.handle({ method: ex.method, path, headers, body }); calls.push({ method: ex.method, path, status: r.status, write: isWrite });
  if (r.status === 200 || r.status === 201) return out("done", "the step worked", { answer: r.json });
  const fix = action.card.if_wrong.find((w) => w.code === String(r.status));
  if (fix) return out("handled", `the card says for ${r.status}: ${fix.do}`, { code: String(r.status), todo: fix.do, message: r.json?.error?.message });
  return out("stuck", `the product answered ${r.status} and the card has no instruction for it`, { code: String(r.status) });
}
