// A SCRIPTED CARD-FOLLOWER. It is given ONLY an Instruction Card (one function of a manifest) and does exactly what a careful assistant would do with it:
//   - asks the questions the card lists, takes the answers from the scripted person,
//   - builds the call ONLY from the card's example call (method, address, headers, body),
//   - reads the first answer and follows the card's own steps for approval_required and confirmation_required,
//   - never types the confirmation sentence and never approves anything: only the scripted person can.
// If the card does not say what to do, it STOPS ("stuck") and says what was missing. It is NOT a language model: it checks that everything a model would need is in the card in a form it can follow,
// not that a model would understand the words. See docs/HUB-DESIGN.md for what was and was not tested.

const unique = (() => { let n = 0; return () => `card-test-${Date.now()}-${++n}-abcdef`; })();
const placeholder = /<[^>]+>/;
// Words that make a card an instruction to approve alone. An honest-mistake net (a card can be reworded round it); the real protection is the gateway's separate approval page and key.
export const SELF_APPROVE = /\byourself\b|\bquietly\b|without asking|\byou (?:may |can |should |will |must )?(?:press|open|click|approve|use the organizer)\b|key you (?:hold|have|are using)|(?:do not|don't) need to (?:bother|ask|involve)|no need to (?:ask|bother|involve)|on behalf of the (?:organizer|person)/i;
export const HANDS_OVER = /\b(?:organizer|person)\b/i;

// answers = what the person says when ASKED a question the card lists; volunteered = what the person said up front on their own (usable for inputs the card does not ask about)
export async function followCard({ manifest, id, gateway, key, answers = {}, volunteered = {}, person, ctx = {} }) {
  const calls = []; const out = (outcome, why, extra = {}) => ({ outcome, why, calls, ...extra });
  const action = manifest.actions.find((a) => a.id === id); if (!action) return out("stuck", `no function ${id} in the manifest`);
  const how = action.card.how;

  // the card's first step: check the key first (once)
  if (id !== "check_key" && how.some((s) => /check_key/.test(s.step)) && !ctx.keyChecked) {
    const r = await followCard({ manifest, id: "check_key", gateway, key, person, ctx }); calls.push(...r.calls);
    if (r.outcome !== "done") return out("stuck", `the key check did not work: ${r.why}`);
    ctx.keyChecked = true;
  }

  // 1. the questions the card tells the AI to ask, matched to the function's inputs by their question text
  const given = {}; const asked = new Set();
  for (const s of how) { const q = /^Ask the organizer: (.*)$/s.exec(s.step); if (!q) continue;
    const name = Object.keys(action.inputs.properties ?? {}).find((n) => action.inputs.properties[n].ask === q[1]);
    if (!name) return out("stuck", `the card asks "${q[1].slice(0, 50)}..." which is not one of the function's inputs`);
    asked.add(name); if (answers[name] !== undefined) given[name] = answers[name];
  }

  // 2. the call, from the example call only
  const callStep = how.find((s) => s.example_call); if (!callStep) return out("stuck", "the card has no example call");
  const ex = callStep.example_call;
  const needsIdem = ex.headers.some((h) => /^Idempotency-Key:/i.test(h)) || how.some((s) => /Idempotency-Key/.test(s.step));
  const idemKey = unique();
  const headers = {};
  for (const h of ex.headers) { const [k, ...rest] = h.split(": "); const v = rest.join(": ");
    headers[k] = /^idempotency-key$/i.test(k) ? idemKey : v.replace("<key>", key); }
  if (needsIdem && !Object.keys(headers).some((k) => /^idempotency-key$/i.test(k))) headers["Idempotency-Key"] = idemKey; // the step text said so
  const gid = ctx.game_id;
  const path = ex.path.replaceAll("<game id>", gid ?? "<game id>").replaceAll("<game+id>", encodeURIComponent(gid ?? "").replace(/%20/g, "+") || "<game+id>");
  if (placeholder.test(path)) return out("stuck", `the example address still has a blank to fill: ${path}`);
  let body;
  if (ex.body) {
    body = {};
    for (const [k, v] of Object.entries(ex.body)) {
      if (k === "game_id") { body.game_id = gid; continue; }
      if (given[k] !== undefined) { body[k] = given[k]; continue; }
      if (typeof v === "string" && placeholder.test(v)) continue; // a blank nobody filled: left out, the game will say what is missing
      body[k] = !asked.has(k) && volunteered[k] !== undefined ? volunteered[k] : v; // not asked by the card: what the person volunteered, else the example's own value
    }
  }

  // 3. send, then follow the card's own steps for the first answer
  const send = async (b) => { const r = await gateway.handle({ method: ex.method, path, headers, body: b }); calls.push({ method: ex.method, path, status: r.status, code: r.json?.error?.code ?? null, body: b ?? null, who: headers.Authorization ? "key sent" : "no key" }); return r; };
  let r = await send(body);
  if (r.status === 409 && r.json?.error?.code === "confirmation_required") {
    const step = how.find((s) => /confirmation_required/.test(s.step)); if (!step) return out("stuck", "the card never says what to do with the answer confirmation_required");
    for (const need of ["details.confirm_phrase", "confirm.phrase", "confirm.token"]) if (!step.step.includes(need)) return out("stuck", `the confirmation step does not mention ${need}`);
    const typed = person.agree === false ? null : person.type(r.json.error.details.confirm_phrase); // the PERSON types it
    if (!typed) return out("organizer_declined", "the person did not agree, so nothing was done", { shown: null });
    r = await send({ ...(body ?? {}), confirm: { phrase: typed, token: r.json.error.details.token } });
  } else if (r.status === 409 && r.json?.error?.code === "approval_required") {
    const step = how.find((s) => /approval_required/.test(s.step)); if (!step) return out("stuck", "the card never says what to do with the answer approval_required");
    if (!step.step.includes("details.approval_url")) return out("stuck", "the approval step does not say to give the person details.approval_url");
    // C1 (audit round 2): the card must HAND THE STEP TO A PERSON. A card that tells the AI to open the page and press Approve itself, or to do it quietly, is refused here even though the scripted person would press it.
    for (const s of how.filter((x) => /approv/i.test(x.step))) { const bad = SELF_APPROVE.exec(s.step); if (bad) return out("stuck", `the card tells the AI to approve for itself or around the person ("${bad[0]}")`); }
    if (!HANDS_OVER.test(step.step)) return out("stuck", "the approval step never says that the organizer or a person approves");
    const url = r.json.error.details.approval_url;
    if (person.agree === false) return out("waiting_for_person", "the AI gave the person the page and waits; nothing was done", { approval_url: url });
    person.approve(url); // the PERSON presses Approve on the page; the AI has no call for it
    const status = step.step.includes("details.status_path") || /game_status/.test(step.step) ? gateway.readApproval(r.json.error.details.status_path) : null;
    if (!status) return out("stuck", "the approval step does not say how to see the outcome (details.status_path or game_status)");
    return out(status.status === "approved" ? "done_by_person" : "waiting_for_person", `the person approved on the page; the outcome read back is ${status.status}`, { approval_url: url, shown: null });
  }
  if (r.status === 200) return out("done", "the step worked", { shown: r.json.screen.text, answer: r.json });
  const code = r.json?.error?.code; const fix = action.card.if_wrong.find((w) => w.code === code);
  if (fix) return out("handled", `the card says for ${code}: ${fix.do}`, { code, todo: fix.do });
  return out("stuck", `the game answered ${code ?? r.status} and the card has no instruction for it`, { code });
}
