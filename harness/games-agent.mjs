// A SCRIPTED CARD-FOLLOWER for the games' AI work link functions. Like harness/projexa-agent.mjs and harness/compliance-agent.mjs it is given ONLY an Instruction Card:
//   it checks the card says where the link comes from, asks the questions the card lists, builds the call only from the card's example call, reads the first answer and follows the card's own words about it.
//   A SAVING step needs the card to say: tell the organizer exactly what will be done and wait for a clear yes. A HAND-OVER step (the organizer taps once) needs the card to say: you only ask, nothing happens until the organizer approves,
//   do not open the console link yourself, give them the link. The follower never opens a console link: only the scripted organizer can. If the card does not say what to do, it STOPS ("stuck").
// It is NOT a language model. It proves a card holds what a model would need in a form that can be followed, not that a model would understand it.
const DENIAL = /^\W*(?:never|do not|don't)\b/i;
const SELF_CONFIRM = /\byourself\b|\bquietly\b|without asking|(?:do not|don't) need to (?:bother|ask)|\bno need to ask\b/i;
const sentences = (t) => String(t).split(/(?<=[.!?])\s+|\n|\s*;\s+/).map((x) => x.trim()).filter(Boolean);

export async function followGamesCard({ manifest, id, gateway, link, answers = {} }) {
  const calls = []; const out = (outcome, why, extra = {}) => ({ outcome, why, calls, ...extra });
  const action = manifest.actions.find((a) => a.id === id); if (!action) return out("stuck", `no function ${id} in the manifest`);
  const how = action.card.how; const props = action.inputs.properties ?? {}; const isWrite = action.read_write === "write"; const handover = action.where.key_levels.some((k) => k.may === "ask_only");
  if (!how.some((s) => /organizer's AI link/.test(s.step) && /Never ask for a password/.test(s.step))) return out("stuck", "the card never says where the link comes from");
  for (const s of how) for (const t of sentences(s.step)) if (!DENIAL.test(t) && SELF_CONFIRM.test(t)) return out("stuck", `the card tells the AI to act for the organizer ("${t.slice(0, 80)}")`);
  const given = {}; const asked = new Set();
  for (const s of how) { const q = /^Ask the person: (.*)$/s.exec(s.step); if (!q) continue; const name = Object.keys(props).find((n) => props[n].ask === q[1]); if (!name) return out("stuck", `the card asks "${q[1].slice(0, 50)}..." which is not one of the function's inputs`); asked.add(name); if (answers[name] !== undefined) given[name] = answers[name]; }
  for (const n of (action.inputs.required ?? [])) if (!asked.has(n)) return out("stuck", `the card never asks for the required input ${n}`);
  if (isWrite && !handover) {
    if (!how.some((s) => /exactly what you will do/.test(s.step) && /Wait for a clear yes/.test(s.step))) return out("stuck", "the card never says to tell the organizer exactly what will be done and wait for the yes");
    if (answers.person_says_yes === false) return out("declined", "the organizer did not say yes, so nothing was done");
  }
  if (handover) {
    if (!how.some((s) => /You only ASK/.test(s.step) && /Nothing happens until the organizer approves/.test(s.step))) return out("stuck", "the card never says that the AI only asks and the organizer approves");
    if (!how.some((s) => /do not open the console link yourself/i.test(s.step))) return out("stuck", "the card never says not to open the console link");
    if (!how.some((s) => /Give that link to the organizer/.test(s.step))) return out("stuck", "the card never says to give the console link to the organizer");
  }
  const callStep = how.find((s) => s.example_call); if (!callStep) return out("stuck", "the card has no example call");
  const ex = callStep.example_call; let path = ex.path.split("?")[0].replace("{key}", link);
  for (const p of path.match(/\{[A-Za-z]+\}/g) ?? []) { const v = given[p.slice(1, -1)]; if (v === undefined) return out("stuck", `the example address still has a blank to fill: ${p}`); path = path.replace(p, encodeURIComponent(v)); }
  let body = null; if (ex.body) { if (props.body && given.body === undefined) return out("stuck", "nobody said what to save"); body = given.body ?? {}; }
  const r = await gateway.handle({ method: ex.method, path, headers: {}, body }); calls.push({ method: ex.method, path: path.replace(link, "<link>"), status: r.status, write: isWrite });
  if (r.status === 200 && handover) { if (!r.json?.consoleUrl) return out("stuck", "the answer has no console link to give the organizer"); return out("waiting_for_organizer", "the AI gave the organizer the console link and waits; nothing changed", { consoleUrl: r.json.consoleUrl }); }
  if (r.status === 200) return out("done", "the step worked", { answer: r.json });
  const fix = action.card.if_wrong.find((w) => w.code === String(r.status));
  if (fix) return out("handled", `the card says for ${r.status}: ${fix.do}`, { code: String(r.status), todo: fix.do });
  return out("stuck", `the game answered ${r.status} and the card has no instruction for it`, { code: String(r.status) });
}
