// A SCRIPTED CARD-FOLLOWER for the PROJEXA link. Like harness/dpdp-agent.mjs it is given ONLY an Instruction Card (and the other cards of the same manifest, which the card points to):
//   it asks the questions the card lists, builds the call only from the card's example call and steps, reads the first answer and follows the card's own words about it.
//   It never opens a confirm link or signs in for the person: only the scripted person can. If the card does not say what to do, it STOPS ("stuck").
//   For make_change it follows the card's own DIRECT LIST: a function that is not on it is redirected to propose_change, because the card says so, even though the (mock) product would apply it at once.
// It is NOT a language model. It proves a card holds what a model would need in a form that can be followed, not that a model would understand it.

const DENIAL = /^\W*(?:never|do not|don't)\b/i;
/** A step that tells the AI to confirm, open or sign in for the person, or to do it quietly. Sentences that DENY it ("Never open the confirm link yourself.") are fine. */
export const SELF_CONFIRM = /\byourself\b|\bquietly\b|without asking|\byou (?:may |can |should |will |must )?(?:open|click|confirm|sign|press)\b|sign in for the person|on behalf of the person|(?:do not|don't) need to (?:bother|ask)/i;
const sentences = (t) => String(t).split(/(?<=[.!?])\s+|\n|\s*;\s+/).map((x) => x.trim()).filter(Boolean);
const unique = (() => { let n = 0; return () => `card-test-${Date.now()}-${++n}`; })();

export async function followProjexaCard({ manifest, id, gateway, link, answers = {}, person, ctx = {} }) {
  const calls = []; const out = (outcome, why, extra = {}) => ({ outcome, why, calls, ...extra });
  const action = manifest.actions.find((a) => a.id === id); if (!action) return out("stuck", `no function ${id} in the manifest`);
  const how = action.card.how; const props = action.inputs.properties ?? {};
  if (!how.some((s) => /person's link/.test(s.step))) return out("stuck", "the card never says where the link comes from");
  for (const s of how) for (const t of sentences(s.step)) if (!DENIAL.test(t) && SELF_CONFIRM.test(t)) return out("stuck", `the card tells the AI to confirm or open something for the person ("${t.slice(0, 80)}")`);
  const send = async (method, p, b) => { const r = await gateway.handle({ method, path: p, headers: {}, body: b }); calls.push({ method, path: p.replace(link, "<link>"), status: r.status, body: b ?? null }); return r; };
  const prefix = answers.project ? `/projects/${encodeURIComponent(answers.project)}` : "";
  const base = (p) => p.replace("{token}", encodeURIComponent(link) + prefix);

  // the card's own first step: read the context once
  if (!["get_context", "list_projects", "get_portfolio"].includes(id) && how.some((s) => /get_context/.test(s.step)) && !ctx.context) {
    const r = await followProjexaCard({ manifest, id: "get_context", gateway, link, answers, person, ctx }); calls.push(...r.calls);
    if (r.outcome !== "done") return out("stuck", `the context step did not work: ${r.why}`, { code: r.code });
    ctx.context = r.answer;
  }

  // the questions the card tells the AI to ask (matched to the inputs by their question text)
  const given = {}; const asked = new Set();
  for (const s of how) { const q = /^Ask the person: (.*)$/s.exec(s.step); if (!q) continue;
    const name = Object.keys(props).find((n) => props[n].ask === q[1]); if (!name) return out("stuck", `the card asks "${q[1].slice(0, 50)}..." which is not one of the function's inputs`);
    asked.add(name); if (answers[name] !== undefined) given[name] = answers[name]; }
  for (const n of Object.keys(props).filter((p) => (action.inputs.required ?? []).includes(p) && p !== "project" && props[p].ask && !asked.has(p) && !(p === "id" && how.some((s) => /Take the id from/.test(s.step))))) return out("stuck", `the card never asks for the required input ${n}`);

  // make_change: the card's own rules decide whether this call may be made at all
  if (id === "make_change") {
    const fn = given.function; if (fn === undefined) return out("stuck", "the card never asks which change");
    const list = /THE DIRECT LIST \([^)]*\): ([a-z_, ]+)\./.exec(how.map((s) => s.step).join("\n")); if (!list) return out("stuck", "the card has no direct list, so the AI cannot tell which changes it may make itself");
    const direct = list[1].split(",").map((x) => x.trim());
    const c = ctx.context ?? {};
    const askOnlyPath = async (why) => { const r = await followProjexaCard({ manifest, id: "propose_change", gateway, link, answers: { ...answers, function: fn, params: given.params ?? {} }, person, ctx }); return { ...r, calls: [...calls, ...r.calls], routed: why }; };
    if (!direct.includes(fn)) return askOnlyPath(`the card's direct list does not include ${fn}`);
    if (c.direct_open !== true || (c.effective_level ?? 0) < 1) return askOnlyPath("direct changes are not open on this link");
    if (!how.some((s) => /no undo/i.test(s.step)) && !action.card.say.some((t) => /no undo/i.test(t))) return out("stuck", "the card never tells the person there is no undo");
    if (!how.some((s) => /Wait for a clear yes/.test(s.step))) return out("stuck", "the card never says to wait for the person's yes");
    if (answers.person_says_yes === false) return out("declined", "the person did not say yes, so nothing was done");
    if (!how.some((s) => /get_record/.test(s.step))) return out("stuck", "the card never says to read the record again");
  }
  if (id === "propose_change") { if (given.function === undefined) return out("stuck", "the card never asks which change"); }
  // suggest_improvement is the other write: it records an idea for the PROJEXA team. The card must say what is sent, to wait for the person's yes, that nothing is promised and to keep private details out.
  if (id === "suggest_improvement") {
    const text = [...how.map((t) => t.step), ...action.card.say].join("\n");
    if (!/exactly what you will send/i.test(text)) return out("stuck", "the card never says to tell the person exactly what will be sent");
    if (!how.some((t) => /Wait for a clear yes/.test(t.step))) return out("stuck", "the card never says to wait for the person's yes");
    if (!/nothing is promised/i.test(text)) return out("stuck", "the card never says that nothing is promised");
    if (!action.card.must_never.some((t) => /contact details/i.test(t) && /(title|body)/i.test(t))) return out("stuck", "the card never says to keep private details out of the idea");
    if (answers.person_says_yes === false) return out("declined", "the person did not say yes, so nothing was sent");
    const idea = [given.title, given.body].filter(Boolean).join(" "); // what a careful AI does with the never-rule: it will not send a name, a number or an e-mail
    if (/[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s-]{8,}\d/.test(idea)) return out("declined", "the idea holds a private detail (an e-mail or a phone number), so the AI did not send it, as the card says");
  }

  const callStep = how.find((s) => s.example_call); if (!callStep) return out("stuck", "the card has no example call");
  const ex = callStep.example_call;
  let path = base(ex.path.split("?")[0]);
  for (const p of ["kind", "id", "function"]) if (path.includes(`{${p}}`)) {
    const v = given[p] ?? (p === "id" ? answers.record_id : p === "function" ? answers.function : undefined); if (v === undefined) return out("stuck", `the example address still has a blank to fill: {${p}}`);
    path = path.replace(`{${p}}`, encodeURIComponent(v));
  }
  if (/\{[a-z]+\}/.test(path)) return out("stuck", `the example address still has a blank to fill: ${path}`);
  let body = null; const method = ex.method;
  if (id === "describe_function") path += `?fn=${encodeURIComponent(given.function)}`;
  else if (id === "propose_change") { const qs = [`function=${encodeURIComponent(given.function)}`, ...Object.entries(given.params ?? {}).map(([k, v]) => `p.${k}=${encodeURIComponent(v)}`)]; path += "?" + qs.join("&"); }
  else if (method === "GET") { const qs = Object.entries(answers.filters ?? {}).filter(([k]) => props[k]).map(([k, v]) => `${k}=${encodeURIComponent(v)}`); if (qs.length) path += "?" + qs.join("&"); }
  else {
    body = JSON.parse(JSON.stringify(ex.body ?? {}));
    if (ex.body?.jsonrpc) { const args = body.params.arguments; for (const k of Object.keys(args)) { const v = answers[k === "query" ? "query" : "result_id"]; if (v === undefined) return out("stuck", `nobody said ${k}`); args[k] = v; } }
    else { for (const k of Object.keys(body)) { if (k === "idempotency_key") body[k] = unique(); else if (given[k] !== undefined) body[k] = given[k]; else if (typeof body[k] === "string" && /<[^>]+>/.test(body[k])) return out("stuck", `the example still has a blank to fill: ${k}`); } }
  }
  const r = await send(method, path, body);

  if (r.status === 200 && id === "propose_change") {
    const answer = how[how.length - 1].step; if (!/confirm_url/.test(answer)) return out("stuck", "the card never says what to do with confirm_url");
    person.heard.push(r.json.confirm_url);
    if (person.agree === false) return out("waiting_for_person", "the AI gave the person the confirm link and waits; nothing changed", { confirmUrl: r.json.confirm_url, ...(ctx.routed ? {} : {}) });
    person.confirm(r.json.confirm_url); // the PERSON opens it, signs in and confirms; the AI has no call for this
    return out("done_by_person", "the person confirmed on their own page", { answer: r.json, confirmUrl: r.json.confirm_url });
  }
  if (r.status === 200 || r.status === 201) {
    if (id === "make_change") {
      const reread = await followProjexaCard({ manifest, id: "get_record", gateway, link, answers: { ...answers, kind: answers.kind ?? "rfis", record_id: answers.record_id ?? "R2" }, person, ctx }); calls.push(...reread.calls);
      return out("done", "the change was applied and the record was read again", { answer: r.json, readBack: reread.outcome });
    }
    return out("done", "the step worked", { answer: r.json?.result?.structuredContent ?? r.json });
  }
  const code = r.json?.code ?? null; const fix = action.card.if_wrong.find((w) => w.code === String(r.status));
  if (fix) return out("handled", `the card says for ${r.status}: ${fix.do}`, { code: String(r.status), apiCode: code, todo: fix.do });
  return out("stuck", `the service answered ${r.status} and the card has no instruction for it`, { code: String(r.status) });
}
