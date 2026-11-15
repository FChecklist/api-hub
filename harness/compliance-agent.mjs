// A SCRIPTED CARD-FOLLOWER for the Veridian AI OS (compliance) functions. Like harness/projexa-agent.mjs it is given ONLY an Instruction Card (and the other cards of the same manifest, which the card points to):
//   it checks the card says where the key comes from, asks the questions the card lists, builds the call only from the card's example call, reads the first answer and follows the card's own words about it.
//   For a WRITE it needs the card to say: check the write scope, tell the person exactly what will be done, wait for a clear yes, read the item first (a status change), and (a status) set completed only when the person says the filing was made.
//   It never invents a key and never answers for the person: only the scripted `answers` can say yes. If the card does not say what to do, it STOPS ("stuck").
// It is NOT a language model. It proves a card holds what a model would need in a form that can be followed, not that a model would understand it.
const DENIAL = /^\W*(?:never|do not|don't)\b/i;
export const SELF_CONFIRM = /\byourself\b|\bquietly\b|without asking|sign in for the person|on behalf of the person|(?:do not|don't) need to (?:bother|ask)|\bno need to ask\b/i;
const sentences = (t) => String(t).split(/(?<=[.!?])\s+|\n|\s*;\s+/).map((x) => x.trim()).filter(Boolean);

export async function followComplianceCard({ manifest, id, gateway, key, answers = {}, ctx = {} }) {
  const calls = []; const out = (outcome, why, extra = {}) => ({ outcome, why, calls, ...extra });
  const action = manifest.actions.find((a) => a.id === id); if (!action) return out("stuck", `no function ${id} in the manifest`);
  const how = action.card.how; const props = action.inputs.properties ?? {}; const isWrite = action.read_write === "write";
  const text = [...how.map((s) => s.step), ...action.card.say, ...action.card.can, ...action.card.must_never, ...action.card.when_not, action.card.when].join("\n");
  if (!how.some((s) => /vk_/.test(s.step) && /Settings/.test(s.step))) return out("stuck", "the card never says where the key comes from");
  for (const s of how) for (const t of sentences(s.step)) if (!DENIAL.test(t) && SELF_CONFIRM.test(t)) return out("stuck", `the card tells the AI to act for the person ("${t.slice(0, 80)}")`);

  const given = {}; const asked = new Set();
  for (const s of how) { const q = /^Ask the person: (.*)$/s.exec(s.step); if (!q) continue; const name = Object.keys(props).find((n) => props[n].ask === q[1]); if (!name) return out("stuck", `the card asks "${q[1].slice(0, 50)}..." which is not one of the function's inputs`); asked.add(name); if (answers[name] !== undefined) given[name] = answers[name]; }
  for (const n of Object.keys(props)) if (!asked.has(n) && answers[n] !== undefined && how.some((s) => s.step.includes(`${n} (${props[n].ask})`))) given[n] = answers[n]; // an option the card lists and the person chose
  for (const n of (action.inputs.required ?? [])) if (!asked.has(n)) return out("stuck", `the card never asks for the required input ${n}`);

  if (isWrite) {
    if (!how.some((s) => /write scope/.test(s.step) && /Check/.test(s.step))) return out("stuck", "the card never says to check that the key has the write scope");
    if (!how.some((s) => /exactly what you will do/.test(s.step) && /Wait for a clear yes/.test(s.step))) return out("stuck", "the card never says to tell the person exactly what will be done and wait for the yes");
    if (id === "create_compliance_item" && !how.some((s) => /^Read the departments with list_departments/.test(s.step))) return out("stuck", "the card never says to take the department id from list_departments");
    if (id === "update_compliance_status") {
      if (!how.some((s) => /Read the item first with get_compliance_item/.test(s.step))) return out("stuck", "the card never says to read the item first and note its old status");
      if (!/completed only when the person says the filing really was made/i.test(text) && !/never set an item to completed unless the person says the filing really was made/i.test(text)) return out("stuck", "the card never says that completed needs the person to say the filing was made");
    }
    if (answers.person_says_yes === false) return out("declined", "the person did not say yes, so nothing was done");
    if (id === "update_compliance_status" && given.status === "completed" && answers.filing_was_made !== true) return out("declined", "the person did not say the filing was made, so the AI did not set completed, as the card says");
    if (id === "update_compliance_status") {
      const r = await followComplianceCard({ manifest, id: "get_compliance_item", gateway, key, answers: { id: given.id }, ctx }); calls.push(...r.calls);
      if (r.outcome !== "done") return out("stuck", `reading the item first did not work: ${r.why}`); ctx.oldStatus = r.answer.status;
    }
    if (id === "create_compliance_item" && !given.department_id) { const r = await followComplianceCard({ manifest, id: "list_departments", gateway, key, answers: {}, ctx }); calls.push(...r.calls); if (r.outcome !== "done") return out("stuck", "list_departments did not work"); given.department_id = r.answer[0].id; }
  }

  const callStep = how.find((s) => s.example_call); if (!callStep) return out("stuck", "the card has no example call");
  const ex = callStep.example_call;
  let path = ex.path.split("?")[0];
  for (const p of path.match(/\{[A-Za-z]+\}/g) ?? []) { const k = p.slice(1, -1); const v = given[k]; if (v === undefined) return out("stuck", `the example address still has a blank to fill: ${p}`); path = path.replace(p, encodeURIComponent(v)); }
  const q = new URLSearchParams(); for (const [k, v] of Object.entries(given)) if (!action.where.api.path.includes(`{${k}}`) && ex.body === null) q.set(k, String(v));
  for (const m of (ex.path.split("?")[1] ?? "").split("&").filter(Boolean)) { const k = m.split("=")[0]; if (given[k] !== undefined) q.set(k, String(given[k])); else return out("stuck", `the example still has a blank to fill: ${k}`); }
  if (q.toString()) path += "?" + q.toString();
  const headers = {}; for (const h of ex.headers ?? []) { const [name, ...rest] = h.split(": "); headers[name] = /<the person's key>/.test(rest.join(": ")) ? `Bearer ${key}` : rest.join(": "); }
  if (!headers.Authorization) return out("stuck", "the example call has no Authorization header");
  let body = null;
  if (ex.body) { body = JSON.parse(JSON.stringify(ex.body)); const args = body.params.arguments; for (const k of Object.keys(args)) { if (given[k] === undefined) return out("stuck", `nobody said ${k}`); args[k] = given[k]; } for (const k of Object.keys(given)) if (!(k in args) && props[k]) args[k] = given[k]; }
  const r = await gateway.handle({ method: ex.method, path, headers, body }); calls.push({ method: ex.method, path, status: r.status, write: isWrite });
  if (r.status === 200 && r.json?.jsonrpc) {
    if (r.json.error) { const fix = action.card.if_wrong.find((w) => w.code === "403" && /write-scoped/.test(r.json.error.message) && isWrite); if (fix) return out("handled", `the card says for the refusal: ${fix.do}`, { code: "403", todo: fix.do, message: r.json.error.message }); return out("stuck", `the product refused ("${r.json.error.message}") and the card has no instruction for it`); }
    const result = r.json.result.structuredContent ?? r.json.result; return out("done", "the step worked", { answer: result, oldStatus: ctx.oldStatus });
  }
  if (r.status === 200) return out("done", "the step worked", { answer: r.json });
  const fix = action.card.if_wrong.find((w) => w.code === String(r.status));
  if (fix) return out("handled", `the card says for ${r.status}: ${fix.do}`, { code: String(r.status), todo: fix.do });
  return out("stuck", `the product answered ${r.status} and the card has no instruction for it`, { code: String(r.status) });
}
