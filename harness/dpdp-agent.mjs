// A SCRIPTED CARD-FOLLOWER for a LINK product (the DPDP link). Like harness/card-agent.mjs it is given ONLY an Instruction Card (and the other cards of the same manifest, which the card points to):
//   it asks the questions the card lists, builds the call only from the card's example call and steps, reads the first answer and follows the card's own words about it,
//   and never confirms a draft or undoes an edit itself: only the scripted person can. If the card does not say what to do, it STOPS ("stuck").
// It is NOT a language model. It proves a card holds what a model would need in a form that can be followed, not that a model would understand it.

const DENIAL = /^\W*(?:never|do not|don't)\b/i;
/** A step that tells the AI to confirm, open or sign in for the person, or to do it quietly. Sentences that DENY it ("Never open the link yourself.") are fine. */
export const SELF_CONFIRM = /\byourself\b|\bquietly\b|without asking|\byou (?:may |can |should |will |must )?(?:open|click|confirm|sign|press)\b|sign in for the person|on behalf of the person|(?:do not|don't) need to (?:bother|ask)/i;
const sentences = (t) => String(t).split(/(?<=[.!?])\s+|\n|\s*;\s+/).map((x) => x.trim()).filter(Boolean);

export async function followLinkCard({ manifest, id, gateway, link, answers = {}, person, ctx = {} }) {
  const calls = []; const out = (outcome, why, extra = {}) => ({ outcome, why, calls, ...extra });
  const action = manifest.actions.find((a) => a.id === id); if (!action) return out("stuck", `no function ${id} in the manifest`);
  const how = action.card.how; const props = action.inputs.properties ?? {};
  if (!how.some((s) => /person's link/.test(s.step))) return out("stuck", "the card never says where the link comes from");
  for (const s of how) for (const t of sentences(s.step)) if (!DENIAL.test(t) && SELF_CONFIRM.test(t)) return out("stuck", `the card tells the AI to confirm or open something for the person ("${t.slice(0, 80)}")`);

  // the card's own first step: read the context once
  if (id !== "get_context" && how.some((s) => /get_context/.test(s.step)) && !ctx.context) {
    const r = await followLinkCard({ manifest, id: "get_context", gateway, link, person, ctx }); calls.push(...r.calls);
    if (r.outcome !== "done") return out("stuck", `the context step did not work: ${r.why}`);
    ctx.context = r.answer;
  }

  // the questions the card tells the AI to ask (matched to the inputs by their question text)
  const given = {}; const asked = new Set();
  for (const s of how) { const q = /^Ask the person: (.*)$/s.exec(s.step); if (!q) continue;
    const name = Object.keys(props).find((n) => props[n].ask === q[1]); if (!name) return out("stuck", `the card asks "${q[1].slice(0, 50)}..." which is not one of the function's inputs`);
    asked.add(name); if (answers[name] !== undefined) given[name] = answers[name]; }
  // the filters the card lists (a step that starts "Use only the filters")
  const filterStep = how.find((s) => /^Use only the filters/.test(s.step)); const listed = new Set(filterStep ? [...filterStep.step.split("The filters are:")[1].matchAll(/(?:^|; )(\w+) \(/g)].map((x) => x[1]) : []);

  const callStep = how.find((s) => s.example_call); if (!callStep) return out("stuck", "the card has no example call");
  const ex = callStep.example_call;
  let path = ex.path.split("?")[0].replace("{token}", encodeURIComponent(link));
  const send = async (method, p, b) => { const r = await gateway.handle({ method, path: p, headers: {}, body: b }); calls.push({ method, path: p.replace(link, "<link>"), status: r.status, body: b ?? null }); return r; };

  // path parameters: the control's id comes from list_jobs when the card says so
  let jobId;
  if (path.includes("{id}") || (ex.body && "job_id" in ex.body)) {
    if (answers.control === undefined) return out("stuck", "nobody said which control");
    if (!how.some((s) => /list_jobs/.test(s.step))) return out("stuck", "the card never says how to find the control's id (list_jobs)");
    const listPath = manifest.actions.find((a) => a.id === "list_jobs").where.api.path.replace("{token}", encodeURIComponent(link));
    const lr = await send("GET", listPath); if (lr.status !== 200) return out("stuck", `list_jobs answered ${lr.status}`);
    const hit = lr.json.items.filter((j) => j.what.toLowerCase().includes(String(answers.control).toLowerCase())); if (hit.length !== 1) return out("stuck", "the control could not be told apart");
    jobId = hit[0].id;
  }
  for (const p of ["id", "code", "kind"]) if (path.includes(`{${p}}`)) {
    const v = p === "id" ? jobId : given[p]; if (v === undefined) return out("stuck", `the example address still has a blank to fill: {${p}}`);
    path = path.replace(`{${p}}`, encodeURIComponent(v));
  }
  if (/\{[a-z]+\}/.test(path)) return out("stuck", `the example address still has a blank to fill: ${path}`);

  let body; const method = ex.method;
  if (method === "GET") { const qs = Object.entries(answers.filters ?? {}).filter(([k]) => listed.has(k)).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&"); if (qs) path += "?" + qs; }
  else {
    body = {}; for (const k of Object.keys(ex.body ?? {})) {
      if (k === "verb") { if (!asked.has("verb") || given.verb === undefined) return out("stuck", "the card never asks which kind of change"); body.verb = given.verb; }
      else if (k === "job_id") body.job_id = jobId;
      else if (k === "value") { body.value = given.value ?? {}; for (const key of Object.keys(body.value)) if (!how.some((s) => s.step.includes(`"${key}"`))) return out("stuck", `the card never says the value needs "${key}"`); }
    }
  }
  const r = await send(method, path, body);

  if (r.status === 200) return out("done", "the step worked", { answer: r.json });
  if (r.status === 201) {
    const answer = how[how.length - 1].step;
    if (id === "edit_control") {
      if (!/undoUrl/.test(answer) || !/24 hours/.test(`${answer} ${action.card.what}`)) return out("stuck", "the card never says what to do with undoUrl");
      person.heard.push(r.json.undoUrl); return out("done", "recorded as the person's own edit; the person was given the undo link", { answer: r.json });
    }
    if (id === "draft_change") {
      if (!/confirmUrl/.test(answer)) return out("stuck", "the card never says what to do with confirmUrl");
      person.heard.push(r.json.confirmUrl);
      if (person.agree === false) return out("waiting_for_person", "the AI gave the person the link and waits; nothing changed", { confirmUrl: r.json.confirmUrl });
      person.confirm(r.json.confirmUrl); // the PERSON opens it, signs in and confirms; the AI has no call for this
      return out("done_by_person", "the person confirmed on their own page", { answer: r.json });
    }
    return out("done", "recorded", { answer: r.json });
  }
  const fix = action.card.if_wrong.find((w) => w.code === String(r.status));
  if (fix) return out("handled", `the card says for ${r.status}: ${fix.do}`, { code: String(r.status), todo: fix.do });
  return out("stuck", `the service answered ${r.status} and the card has no instruction for it`, { code: String(r.status) });
}
