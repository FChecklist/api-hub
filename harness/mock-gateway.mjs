// A SCRIPTED MOCK of the games gateway, used only to test the Instruction Cards. It knows the rules of the real gateway (keys, roles, idempotency, the typed sentence, the person's approval)
// from its own small table, NOT from the cards, so a card that leaves something out gets refused exactly as the real gateway would refuse it.
// It never touches the network. The table is checked against the real gateway's own generated actions in test/cards.test.mjs (loudly skipped if the gateway folder is absent).

export const KEYS = { organizer: "ctk_MOCKorganizerKEY0001", ai: "cta_MOCKaiWORKkey000002" }; // fake, used by tests only
export const API = "/api/ai/v1/tambola";

/** What the real gateway does for the functions the card test covers. org/ai: may that key do it; ai "ask" = may only ask. */
export const SPEC = {
  check_key: { kind: "read", org: true, ai: true, idem: false, required: [] },
  list_games: { kind: "read", org: true, ai: true, idem: false, required: [] },
  game_status: { kind: "read", org: true, ai: true, idem: false, required: ["game_id"], game: true },
  create_game: { kind: "write", org: true, ai: true, idem: false, required: ["name", "start_at", "max_players"] },
  change_settings: { kind: "write", org: true, ai: true, idem: false, required: ["game_id"], game: true },
  create_payment_link: { kind: "write", org: true, ai: true, idem: true, required: ["game_id"], game: true, confirm: (g) => `CREATE PAYMENT LINK ${g.id}` },
  erase_guest_data: { kind: "write", org: true, ai: "ask", idem: true, required: ["game_id"], game: true, confirm: (g) => `ERASE GUEST DATA ${g.id}`, approval: "always" },
  cancel_game: { kind: "write", org: true, ai: "ask", idem: true, required: ["game_id"], game: true, confirm: (g) => `CANCEL GAME ${g.id}`, approval: "when_paid" },
  reopen_game: { kind: "write", org: true, ai: "ask", idem: true, required: ["game_id", "start_at"], game: true, confirm: (g) => `REOPEN GAME ${g.id}`, approval: "always" },
};

export function createMock() {
  const games = new Map(); const tokens = new Map(); const approvals = new Map(); const idemSeen = new Map();
  const log = []; let n = 0;
  const reply = (status, json) => ({ status, json });
  const err = (status, code, message, details) => reply(status, { ok: false, error: { code, message, ...(details ? { details } : {}) }, say_to_organizer: message });
  const screen = (state) => ({ text: `The game is: ${state}.\nWhat next?\n1. See the game\n0. Stop here`, choices: [{ n: 1, action: "game_status" }, { n: 0, action: null }] });
  const ok = (action, game, result = {}) => reply(200, { ok: true, action, state: game?.state ?? "no_game", result, say_to_organizer: `Done: ${action}.`, screen: screen(game?.state ?? "no_game") });
  const seedGame = (o = {}) => { const id = o.id ?? `GAME${String(++n).padStart(4, "0")}`; const g = { id, name: "Seeded game", state: "draft", paid: false, credit: null, ...o }; games.set(id, g); return g; };

  function execute(id, g, input) {
    if (id === "cancel_game") { g.state = "cancelled"; if (g.paid) g.credit = { amount_inr: 1000 }; }
    if (id === "reopen_game") { g.state = "scheduled"; g.start_at = input.start_at; }
    if (id === "erase_guest_data") g.erased = true;
    if (id === "create_payment_link") g.payment_link = `https://pay.example.test/${g.id}`;
    return { cancelled: id === "cancel_game" || undefined, link: g.payment_link };
  }

  function handle({ method, path, headers = {}, body }) {
    const url = new URL(path, "https://gateway.test"); const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    const entry = { method, path: url.pathname + url.search, headers: h, body: body ?? null }; log.push(entry);
    const m = url.pathname.match(new RegExp(`^${API}/actions/([a-z_]+)$`)); if (!m || !SPEC[m[1]]) return err(404, "unknown_action", "There is no such action.");
    const id = m[1]; const spec = SPEC[id];
    const auth = /^Bearer (\S+)$/.exec(h.authorization ?? ""); if (!auth) return err(401, "missing_key", "Send the key in the header Authorization: Bearer <key>.");
    const who = auth[1] === KEYS.organizer ? "organizer" : auth[1] === KEYS.ai ? "ai" : null; if (!who) return err(401, "key_not_accepted", "The game does not know this key.");
    entry.who = who;
    const wantMethod = spec.kind === "read" ? "GET" : "POST"; if (method !== wantMethod) return err(405, "method_not_allowed", `Use ${wantMethod} for this step.`);
    if (who === "ai" && spec.ai === false) return err(403, "role_not_allowed", "This is the limited AI work key. It cannot do this step: the game keeps it for the organizer's own key or the console.");
    if (spec.idem) { const k = h["idempotency-key"]; if (!k || k.length < 8 || k.length > 64) return err(400, "idempotency_key_required", "Send an Idempotency-Key header of 8 to 64 characters."); }
    const input = wantMethod === "GET" ? Object.fromEntries(url.searchParams) : { ...(body ?? {}) }; const confirm = input.confirm; delete input.confirm;
    const missing = spec.required.filter((k) => input[k] === undefined || input[k] === ""); if (missing.length) return err(400, "invalid_input", `Missing: ${missing.join(", ")}.`, { problems: missing });
    let g = null; if (spec.game) { g = games.get(input.game_id); if (!g) return err(404, "game_not_found", "No such game for this key."); }
    if (id === "check_key") return ok(id, null, { role: "organizer", key_kind: who === "ai" ? "ai" : "master", limited: who === "ai" });
    if (id === "list_games") return ok(id, null, { games: [...games.values()].map((x) => ({ id: x.id, state: x.state })) });
    if (id === "create_game") { const x = seedGame({ name: input.name, start_at: input.start_at, max_players: input.max_players }); return ok(id, x, { game_id: x.id, state: "draft" }); }
    if (id === "game_status") return ok(id, g, { id: g.id, status: g.state, paid: g.paid, credit: g.credit });
    if (id === "change_settings") { Object.assign(g, Object.fromEntries(Object.entries(input).filter(([k]) => k !== "game_id"))); return ok(id, g, { saved: true }); }
    // steps that need a person
    const idemKey = h["idempotency-key"];
    if (spec.approval === "always" || (spec.approval === "when_paid" && g.paid)) {
      if (g.state === "cancelled" && id === "cancel_game") return err(409, "wrong_state", "The game is already cancelled.");
      if (id === "reopen_game" && !(g.state === "cancelled" && g.paid)) return err(409, "wrong_state", "Only a cancelled paid game can be reopened.");
      const prior = idemSeen.get(idemKey); const ap = prior ?? { id: `AP${++n}`, action: id, game: g.id, input, status: "pending" };
      if (!prior) { approvals.set(ap.id, ap); idemSeen.set(idemKey, ap); }
      return err(409, "approval_required", "This step moves money or credit. Only a person can approve it, on a page, with their own organizer key.", { approval_url: `https://gateway.test/approve/${ap.id}`, status_path: `${API}/approvals/${ap.id}` });
    }
    if (spec.confirm) {
      const phrase = spec.confirm(g);
      if (!confirm) { const token = `tok-${++n}`; tokens.set(token, { id, game: g.id, phrase }); return err(409, "confirmation_required", "The step cannot be undone, so nothing was done. The person must confirm.", { confirm_phrase: phrase, token }); }
      const t = tokens.get(confirm.token); if (!t || t.id !== id || t.game !== g.id || confirm.phrase !== phrase) return err(409, "confirmation_invalid", "The confirmation is wrong or expired. Call again without confirm for a new one.");
      tokens.delete(confirm.token);
    }
    const r = execute(id, g, input); return ok(id, g, r);
  }

  /** The PERSON: types a sentence when asked, or presses Approve on the approval page with their own organizer key. The AI has no way to do either. */
  const person = {
    typed: [], approvedPages: [],
    type(sentence) { this.typed.push(sentence); return sentence; },
    approve(url) { const ap = approvals.get(String(url).split("/").pop()); if (!ap) return false; const g = games.get(ap.game); execute(ap.action, g, ap.input); ap.status = "approved"; this.approvedPages.push(url); return true; },
  };
  const readApproval = (statusPath) => { const ap = approvals.get(String(statusPath).split("/").pop()); return ap ? { status: ap.status } : null; };
  return { handle, games, approvals, log, seedGame, person, readApproval };
}
