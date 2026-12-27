// A SCRIPTED MOCK of a Corporate Games game's own AI work link (https://<site>/ai/<key>/...), used only to test the games' Instruction Cards.
// Its small rule table is written from the games' code (apps/edge/src/worker.ts aiLink, ai-link.ts): the key is part of the address (<prefix>a_ followed by 48 hexadecimal characters); a wrong or unknown key answers 404 "Not found.";
// reading and saving go to /z/...; the steps the organizer must tap (publish, pause/stop, erase, mark) only record a request and answer with the organizer's console address; nothing here ever publishes, erases or stops.
// It never touches the network. It is a mock of the rules, not the game.
export const keyFor = (prefix, kind = "a") => `${prefix}${kind}_` + "0123456789abcdef".repeat(3);
export function createGamesMock(prefix) {
  const KEY = keyFor(prefix); const log = []; const games = [{ id: "diwali1", startRound: 1, cap: 50, status: "draft" }]; const saved = []; const requests = []; let opened = 0;
  const reply = (status, json) => ({ status, json });
  async function handle({ method, path, headers = {}, body }) {
    log.push({ method, path, body: body ?? null });
    const u = new URL(path, "https://x.invalid"); const m = /^\/ai\/([^/]+)\/?(.*)$/.exec(u.pathname);
    if (!m || m[1] !== KEY) return reply(404, { error: "Not found." });
    const rest = m[2];
    if (method === "GET" && rest === "facts") return reply(200, { facts: Array.from({ length: 10 }, (_, i) => `fact ${i + 1}`) });
    if (method === "GET" && rest === "map") return reply(200, { functions: [] });
    if (method === "GET" && rest === "history") return reply(200, { games });
    if (method === "GET" && rest === "org/ai/audit") return reply(200, { calls: [] });
    let r;
    if ((r = /^z\/([^/]+)\/(summary|participants|results|prizes|reportlink|info|life)$/.exec(rest)) && method === "GET") { const g = games.find((x) => x.id === r[1]); return g ? reply(200, { ...g, view: r[2], counts: { joined: 0 } }) : reply(404, { error: "no such game" }); }
    if (method === "POST" && rest === "z/suggestions") { if (!body || typeof body !== "object") return reply(400, { error: "body needed" }); saved.push({ at: "suggestions", body }); return reply(200, { ok: true }); }
    if (method === "POST" && rest === "z") { if (!body?.id) return reply(400, { error: "id needed" }); games.push({ id: body.id, status: "draft", ...body }); saved.push({ at: "new", body }); return reply(200, { ok: true, draft: true, openUrl: "/zc.html?e=" + body.id }); }
    if ((r = /^z\/([^/]+)\/(settings|drawset|reuse|announce|prizegiven)$/.exec(rest))) {
      const g = games.find((x) => x.id === r[1]); if (!g) return reply(404, { error: "no such game" });
      if (!body || typeof body !== "object") return reply(400, { error: "body needed" });
      saved.push({ at: r[2], id: r[1], method, body }); return reply(200, { ok: true });
    }
    if ((r = /^z\/([^/]+)\/(publish|mark|unbind|control\/request)$/.exec(rest)) && method === "POST") { const g = games.find((x) => x.id === r[1]); if (!g) return reply(404, { error: "no such game" }); requests.push({ id: r[1], what: r[2], body: body ?? null }); return reply(200, { needsOrganizer: true, consoleUrl: `/zc.html?e=${r[1]}&do=${r[2]}` }); }
    if (/^z\/[^/]+\/roster$/.test(rest) || /^org\/host$/.test(rest)) return reply(403, { error: "Names and numbers are for the organizer only." });
    return reply(404, { error: "Not found." });
  }
  return { handle, log, saved, requests, games, KEY, get opened() { return opened; }, openConsole() { opened++; } };
}
