// CONVERTER: the Corporate Tambola manifest is MADE from the gateway's own generated registry (its 30 actions, cards, roles, states and error catalog). Nothing is copied by hand.
//   node tools/convert-tambola.mjs [--gateway <folder of games-ai-gateway>] [--out manifests/tambola.json]
// The gateway folder is only READ. If it is not given, these are tried: the GATEWAY_DIR variable, the audit-fix worktree, then C:/ct/games-ai-gateway.
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { writeSnapshot } from "../src/snapshot.mjs";
import { execFileSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildScreen, buildWidget } from "../src/screen.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const GATEWAY_CANDIDATES = [process.env.GATEWAY_DIR, "C:/ct/games-ai-gateway/.claude/worktrees/amazing-elgamal-172543", "C:/ct/games-ai-gateway"].filter(Boolean);
export const findGateway = (given) => [given, ...GATEWAY_CANDIDATES].filter(Boolean).find((d) => existsSync(resolve(d, "generated/bundle.generated.mjs")) && existsSync(resolve(d, "games/tambola/cards.mjs"))) ?? null;

const placeholder = (v) => (typeof v === "string" ? v.replace(/\{\{game_id\}\}/g, "<game id>").replace(/\{\{start_at\}\}/g, "<date and time the organizer gave>").replace(/\{\{([a-z_]+)\}\}/g, "<$1>") : Array.isArray(v) ? v.map(placeholder) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, placeholder(x)])) : v);
const clone = (x) => JSON.parse(JSON.stringify(x));
/**
 * Functions whose money flag is "none" although their text mentions payment (the validator's money-honesty rule). Each reason was read against the gateway's own action (no human_approval,
 * no payment is made or changed by it). `by` is the builder session, NOT a human: human_confirmed stays false until a person signs it off.
 */
const NO_MONEY_REASONS = {
  create_game: "It makes a free draft only. 'Paid' and 'price' appear because the text says nothing is paid and the size sets the later price; the price is paid later by a person on the payment page.",
  game_status: "It only reads the saved game, including its price and whether it is paid. It changes nothing.",
  change_settings: "It changes game settings before the game starts. The size sets the price, but nothing is charged here: payment is a separate step a person does on the payment page. The game's own AI function list (apps/edge/src/ai-functions.ts, size-speed) says that after payment the limit cannot go above the paid size; this was read in the game's code, not tested by running it.",
  share_payment_link: "It only writes a message for the organizer to copy. It sends nothing and pays nothing.",
  payment_status: "It only reads whether the game is paid. It cannot pay or mark anything as paid.",
  cancel_game_preview: "It only shows what cancelling would do (a paid game becomes credit, no refund). It cancels nothing.",
  clone_game: "It makes a new free draft; the payment is never copied.",
  request_fresh_ai_key: "It asks the game to e-mail a new AI key. The text only says the limited key cannot pay.",
  erase_guest_data: "It erases guests' personal records after a person approves. No payment is made or changed.",
  retire_team_member: "It removes a team member's access after a person approves. No payment is made or changed.",
};
const REVIEWED = (id) => ({ by: "Claude builder session (read the gateway's own action; a person has not signed this off yet)", on: "2026-11-14", why_none: NO_MONEY_REASONS[id], human_confirmed: false });

/** create_game works from any state (a new draft each time), so the generated "do not use it while the game is ..." would be wrong. */
const WHEN_NOT = {
  create_game: ["Do not use it when the organizer only wants to change or look at a game they already have: use change_settings or game_status for that.", "Do not use it when the organizer already has 10 drafts: tell them to finish or cancel one first."],
};

/** Lines added by hand to "must never" where a step cannot be taken back and the gateway's own text does not say so. */
const MUST_NEVER = {
  reopen_game: "Treat reopening as not reversible: guests who had joined must join again, and a person has to approve it.",
  request_fresh_ai_key: "Treat sending the key as something that cannot be undone: once the e-mail has gone it cannot be called back.",
};

/**
 * FACTS the Hub may print about the game. Each one is added ONLY if the game's own code is found and really contains the marker text (the proof). Nothing is written from memory.
 * The game checkout is read only: CT_GAME_TAMBOLA, then C:/ct/tambola-live-check, then C:/ct/tambola.
 */
export const GAME_CANDIDATES = [process.env.CT_GAME_TAMBOLA, "C:/ct/tambola-live-check", "C:/ct/tambola"].filter(Boolean);
export const findGame = (given) => [given, ...GAME_CANDIDATES].filter(Boolean).find((d) => existsSync(resolve(d, "packages/beacon/src/index.ts"))) ?? null;
export const FACT_DEFS = [
  {
    id: "no_one_knows_next_number",
    line: "In a real game: No one knows the next number. Not the organizer, a Host, a Co-host, the AI assistant, or the system itself: each number comes from a public random value (the drand beacon) that does not exist until the moment the number is called, and it is signed, so anyone can check it afterwards.",
    limits: "This holds because the game takes each number from the public drand beacon and every phone checks its signature; it relies on that beacon being unpredictable, which is the beacon's own promise and was not tested here. It was read in the game's code, not shown by running a live game. It is NOT true of the free 70-second demo game, whose numbers are scripted so that every part can be seen in a short time.",
    evidence: [
      { file: "packages/beacon/src/index.ts", marker: "Nothing about call k can be known before that round is published" },
      { file: "packages/beacon/src/index.ts", marker: "export function verifyRound" },
      { file: "packages/beacon/src/control.ts", marker: "unknown to everybody (the Host included)" },
      { file: "packages/beacon/src/control.ts", marker: "Nobody can choose a number." },
    ],
  },
];
/** Returns the facts whose evidence is really in the game's code, each with the commit that was read. A fact whose evidence is missing is NOT returned. */
export function verifiedFacts(gameDir) {
  if (!gameDir) return [];
  let commit = null; try { commit = execFileSync("git", ["-C", gameDir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim().slice(0, 12); } catch { /* not a git folder */ }
  if (!commit) return [];
  const out = [];
  for (const f of FACT_DEFS) {
    const ok = f.evidence.every((e) => { try { return readFileSync(resolve(gameDir, e.file), "utf8").includes(e.marker); } catch { return false; } });
    if (ok) out.push({ id: f.id, line: f.line, limits: f.limits, evidence: f.evidence.map((e) => ({ repo: "tambola", file: e.file, commit, marker: e.marker })) });
  }
  return out;
}

export function convert(bundle, { code = "tambola", gameDir = findGame(null) } = {}) {
  const reg = bundle.registry; const g = reg.games[code];
  const byId = Object.fromEntries(g.actions.map((a) => [a.id, a]));
  const catalog = Object.fromEntries(reg.error_catalog.map((e) => [e.code, e]));
  const apiBase = `${reg.api_base}/${code}`;
  const keys = [
    { prefix: g.credentials.organizer.prefix, name: "Organizer key", level: "full", who: "The organizer, who owns the account. Keep it to yourself; do not hand it to an AI.", how_to_get: "In the organizer's own console of the game. If it leaks, retire it there at once." },
    { prefix: g.credentials.ai.prefix, name: "AI work key", level: "limited", who: "An AI assistant working for the organizer. It cannot pay, cancel a game that was never paid, erase, copy a game or manage keys and the team.", how_to_get: "The organizer pastes it from the console, or asks the game to e-mail a fresh 24-hour one (request_fresh_ai_key)." },
    { prefix: g.credentials.host.prefix, name: "Host key", level: "role", who: "A Host who runs the live game for the organizer. It sees only the published games and can use a few steps.", how_to_get: "The organizer adds the Host in the console and gives the Host the key." },
  ];

  const stateFor = (a) => { for (const sm of Object.values(g.lifecycle.state_machine)) void sm; for (const [from, sm] of Object.entries(g.lifecycle.state_machine)) for (const t of sm.transitions) if (t.via === a.id) { void from; return t.to; } return a.card.when.states[0] ?? "no_game"; };
  const linksFor = (state) => (g.state_actions[state]?.organizer ?? []).map((id) => { const b = byId[id]; const ha = b.human_approval; return { action: id, title: b.title + (!b.ai_key && !ha ? " (the organizer does this)" : ""), method: b.card.how.method, endpoint: b.card.how.endpoint, required_inputs: Object.keys(b.inputs.properties ?? {}).filter((n) => (b.inputs.required ?? []).includes(n)).map((name) => ({ name })), needs_human_approval: ha ? (ha.always ? "always" : "when the game is paid") : "no", needs_person_confirmation: !!b.confirm && !ha }; });

  const actions = g.actions.map((a) => {
    const c = a.card; const ha = a.human_approval;
    // Some steps wait for a person only because they cannot be taken back (erasing data, sending a new key); those move no money.
    const movesMoney = Boolean(ha) && ha.kind !== "irreversible";
    const money = movesMoney ? "moves_money_or_credit" : a.id === "create_payment_link" ? "asks_for_payment" : "none";
    const state = stateFor(a);
    const links = linksFor(state);
    const screen0 = buildScreen({ gameTitle: g.title, state, stateMeaning: g.states[state], say: g.states[state], links, order: g.screen_order, hasTypedText: false });
    const widget = buildWidget(screen0);
    const props = a.inputs.properties ?? {}; const required = a.inputs.required ?? [];
    // The live game accepts one calling speed (12 seconds) while the system calls the numbers; a list of 6, 9, 12, 15 would contradict the question (audit M5c).
    const inputs = clone(a.inputs); if (inputs.properties?.calling_speed_seconds) { delete inputs.properties.calling_speed_seconds.enum; }
    const exBody = a.kind === "read" && c.how.method === "GET" ? null : placeholder(clone(a.example ?? {}));
    const query = c.how.method === "GET" && Object.keys(a.example ?? {}).length ? "?" + Object.entries(placeholder(a.example)).map(([k, v]) => `${k}=${encodeURIComponent(String(v)).replace(/%3C/g, "<").replace(/%3E/g, ">").replace(/%20/g, "+")}`).join("&") : "";
    const examplePath = c.how.endpoint + query;
    const sampleResult = Object.fromEntries(Object.keys(a.output ?? {}).slice(0, 6).map((k) => [k, "<value>"]));
    const how = [];
    const add = (step, extra = {}) => how.push({ n: how.length + 1, step, ...extra });
    add(a.id === "check_key" ? "Ask the organizer for their key: the organizer key (ctk_), the AI work key (cta_) or a Host key (cth_). Ask for nothing else. Send it only in the header Authorization: Bearer <key>." : "Make sure you have checked the key in this conversation (check_key). If not, do that first.");
    for (const q of c.how.ask_first) add(`Ask the organizer: ${q.question}`);
    // A step with only optional inputs besides the game (for example change_settings) would otherwise never tell the AI to ask what the person wants changed (found by the card test).
    const optional = Object.keys(props).filter((n) => n !== "game_id" && !required.includes(n));
    if (a.kind === "write" && required.every((n) => n === "game_id") && optional.length >= 2) add(`Ask the organizer in plain words what they want to change. They can change any of: ${optional.map((n) => n.replace(/_/g, " ")).join(", ")}. Send only the inputs they asked to change; leave every other input out. Use each input's question (in the input list) to ask for it.`);
    if (a.idempotency === "required") add("Make up a new unique text of 8 to 64 characters for the Idempotency-Key header. Use the same text if you must retry this same step.");
    add(`Call the step. ${c.how.method === "GET" ? "Put the inputs in the address." : "Send the inputs as a JSON body."}`, { example_call: { method: c.how.method, path: examplePath.startsWith(c.how.endpoint) ? c.how.endpoint + (query ? query : "") : examplePath, headers: c.how.headers, body: exBody } });
    // The first answer of a step that needs a person is NOT the success answer: say so in the how-steps (audit M5b).
    const confirmText = "ask the organizer in plain words; if they agree, ask them to type the exact sentence in details.confirm_phrase themself, then repeat the same call with confirm.phrase and confirm.token. Never type the sentence for them.";
    const confirmAnswer = { ok: false, error: { code: "confirmation_required", status: 409, details: { confirm_phrase: "<the sentence the person must type>", token: "<token>" } } };
    if (ha) {
      add(`${ha.when_paid && a.confirm ? "If the game was paid, the" : "The"} first answer is approval_required (HTTP 409): nothing was done. ${movesMoney ? "The step moves money or credit" : "The step cannot be undone"}, so only a person can approve it. Tell the organizer in plain words what you asked for, give them details.approval_url, and ask them to open it and press Approve with their own organizer key. Never ask for the key. Later read details.status_path or call game_status to see the outcome.`, { example_answer: { ok: false, error: { code: "approval_required", status: 409, details: { approval_url: "<page address for the person>", status_path: "<path to read the outcome>" } }, shape_only: true } });
      if (ha.when_paid && a.confirm) add(`If the game was not paid, the first answer is confirmation_required (HTTP 409): nothing was done. Then ${confirmText}`, { example_answer: { ...confirmAnswer, shape_only: true } });
    } else if (a.confirm) add(`The first answer is confirmation_required (HTTP 409): nothing was done, because the step cannot be undone. Then ${confirmText}`, { example_answer: { ...confirmAnswer, shape_only: true } });
    if (c.how.person_step) add(c.how.person_step);
    add("Read the answer. Say it in plain words, then show screen.text exactly as written and offer only its numbered choices.", { example_answer: { ok: true, action: a.id, state, result: sampleResult, say_to_organizer: g.states[state], screen_text: screen0.text, shape_only: true } });

    const when_not = [];
    const others = Object.keys(g.states).filter((s) => !c.when.states.includes(s));
    if (WHEN_NOT[a.id]) when_not.push(...WHEN_NOT[a.id]); // written by hand where the generated line would mislead (audit M5d)
    else if (c.when.states.length && others.length) when_not.push(`Do not use it while the game is: ${others.join(", ").replace(/_/g, " ")}.`);
    if (!a.roles.includes("host")) when_not.push("Do not use it with a Host key.");
    if (!a.ai_key && !ha) when_not.push("Do not use it with the AI work key (cta_): the game keeps this step for the organizer's own key.");
    if (a.kind === "write") when_not.push("Do not use it unless the organizer asked for this change.");
    if (!when_not.length) when_not.push("Do not use it to guess: use it only when the organizer's request needs it.");

    const wrong = [];
    const code_ = (k, extra) => { if (catalog[k]) wrong.push({ code: k, do: extra ?? catalog[k].todo }); };
    code_("missing_key"); code_("key_not_accepted"); code_("rate_limited");
    if (Object.keys(props).length) code_("invalid_input");
    if (JSON.stringify(a.inputs).includes('"free_text":true') || Object.values(props).some((p) => p.free_text)) code_("personal_data_refused");
    if (Object.hasOwn(props, "game_id")) code_("game_not_found");
    if (a.enforce_states) code_("wrong_state");
    if (a.idempotency === "required") code_("idempotency_key_required");
    if (ha) code_("approval_required"); else if (a.confirm) code_("confirmation_required");
    if (!a.ai_key) code_("role_not_allowed", "Do not retry. Tell the organizer this step is done with their own key or in their console.");
    if (a.kind === "write") code_("gateway_read_only");
    code_("gateway_paused"); code_("game_unreachable");

    const say = ["Tell the organizer in one plain sentence what happened (say_to_organizer, in your own words)."];
    if (ha) say.push(`Say clearly: this step ${movesMoney ? "moves money or credit" : "cannot be undone"}, so only a person can approve it, on the page; you only asked.`);
    else if (a.confirm) say.push("Say clearly what the step does and that it cannot be undone, then ask the organizer to type the sentence themself.");
    if (money === "asks_for_payment") say.push("Say that the AI never pays: a person opens the payment link and pays on the payment page.");
    say.push("Then show the screen exactly as written.");

    return {
      id: a.id, title: a.title, read_write: a.kind === "read" ? "read" : "write", ...(a.kind === "read" ? {} : { irreversible: Boolean(a.confirm || ha) }), money, money_needs_person: money !== "none",
      ...(money === "none" && NO_MONEY_REASONS[a.id] ? { money_reviewed: REVIEWED(a.id) } : {}),
      where: {
        api: { method: c.how.method, path: c.how.endpoint },
        roles: a.roles,
        key_levels: [
          { prefix: keys[0].prefix, may: a.roles.includes("organizer") ? "do" : "no" },
          { prefix: keys[1].prefix, may: !a.roles.includes("organizer") ? "no" : a.ai_key ? "do" : ha ? "ask_only" : "no" },
          { prefix: keys[2].prefix, may: a.roles.includes("host") ? "do" : "no" },
        ].map((k) => (ha && k.may === "do" ? { ...k, may: "ask_only" } : k)),
        product_screen: null,
      },
      inputs,
      card: {
        what: c.what, why: c.why, when: c.when.note, when_not,
        how, can: c.can, must_never: MUST_NEVER[a.id] ? [...c.cannot, MUST_NEVER[a.id]] : c.cannot, say,
        show: "Show screen.text exactly as written, with its numbered choices. If the chat can show pictures or open links, also offer screen.image_url (the picture) or screen.page_url (the phone page).",
        if_wrong: wrong,
        next: screen0.choices.filter((x) => x.n > 0).map((x) => x.action),
      },
      screen: {
        text: screen0.text, choices: screen0.choices,
        image: { kind: "svg", how: "Every answer carries screen.image_url: the same screen as a picture (SVG). A PNG version is not built yet." },
        page: { how: "Every answer carries screen.page_url: the same screen as a phone-sized page that stays for 24 hours and cannot change anything." },
        widget,
      },
      _required: required.length,
    };
  });
  for (const a of actions) delete a._required;

  const limits = reg.limits;
  return {
    schema_version: 1, code, name: g.title, status: "Testing",
    summary: "An AI can help an organizer set up a Corporate Tambola game: make a free draft, set the prizes and the time, look at the status, get a payment link for the finance team, and follow the live game. The AI never pays and never presses a live button.",
    api: { where: "The Corporate Games AI gateway, a separate small web service in front of the Corporate Tambola game. It is built and tested but not deployed yet, so it has no public address.", origin: null, base_path: apiBase, deployed: false, openapi_path: "/openapi.json", docs_path: "/ai" },
    keys,
    limits: { per_key_per_minute: limits.per_key_minute.max, writes_per_key_per_minute: limits.write_minute.max, per_address_per_minute: limits.per_ip_minute.max, max_body_bytes: limits.max_body_bytes },
    off_switch: { how: "The gateway has its own switch (GATEWAY_MODE: on, read_only or off; single steps and keys can be switched off too) and a public status page. Before every step this gateway also reads the Hub's status file (https://veridian-api-hub.pages.dev/status.json, kept for 30 seconds): a product, a step or the whole Hub marked Off, or the Hub read-only, stops the step. If the file cannot be read, every step that changes something is refused. This is built and tested, but the gateway itself is not deployed yet, so nothing is stopped in real life until it is.", gateway_setting: "GATEWAY_MODE", status_path: `${reg.api_base}/status` },
    do_not: g.do_not.filter((t) => typeof t === "string" && t.length >= 8),
    ...(verifiedFacts(gameDir).length ? { facts: verifiedFacts(gameDir) } : {}),
    actions,
  };
}

async function main() {
  const args = process.argv.slice(2); const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const dir = findGateway(arg("--gateway"));
  if (!dir) { console.error("The gateway folder was not found. Give --gateway <folder> or set GATEWAY_DIR (it must hold generated/bundle.generated.mjs and games/tambola/cards.mjs)."); process.exit(2); }
  const bundle = (await import(pathToFileURL(resolve(dir, "generated/bundle.generated.mjs")).href)).default;
  const m = convert(bundle);
  const git = (...a) => { try { return execFileSync("git", ["-C", dir, ...a], { encoding: "utf8" }).trim(); } catch { return null; } }; // read only
  const commit = git("rev-parse", "HEAD");
  if (commit) m.source = { repo: "games-ai-gateway", branch: git("rev-parse", "--abbrev-ref", "HEAD"), commit: commit.slice(0, 12) };
  const out = resolve(ROOT, arg("--out") ?? "manifests/tambola.json");
  writeFileSync(out, JSON.stringify(m, null, 2) + "\n"); if (resolve(out) === resolve(ROOT, "manifests", m.code + ".json")) writeSnapshot(m, resolve(ROOT, "snapshots")); // round-4 audit M1: the converter writes the snapshot the build compares with
  console.log(`Wrote ${out}: ${m.actions.length} functions, read from ${dir}`);
}
if (process.argv[1] && fileURLToPathSafe(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
function fileURLToPathSafe(p) { return resolve(p); }
