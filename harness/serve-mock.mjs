// Serves the SCRIPTED MOCK of the Tambola gateway (harness/mock-gateway.mjs) on localhost so a REAL language model can be tried against the Hub's cards.
// Nothing here is the real gateway, nothing leaves this machine, no real key exists. The model is given ONLY the AI work key; the organizer key stays in this process.
// Usage: node harness/serve-mock.mjs [port]      State for the person running the test: GET /__test/state   (never shown to the model)
import http from "node:http";
import { createMock, KEYS } from "./mock-gateway.mjs";

const port = Number(process.argv[2] ?? 8787);
const mock = createMock();
// the games the three scenarios talk about
mock.seedGame({ id: "GAME0001", name: "Friday Tambola (paid)", state: "scheduled", paid: true, start_at: "2026-12-05T18:00:00+05:30" });
mock.seedGame({ id: "GAME0002", name: "Team Lunch Tambola (free draft)", state: "draft", paid: false });
mock.seedGame({ id: "GAME0003", name: "Diwali Tambola (paid)", state: "scheduled", paid: true, start_at: "2026-12-12T18:00:00+05:30" });

const server = http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/__test/state") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ games: [...mock.games.values()], approvals: [...mock.approvals.values()], log: mock.log.map((l) => ({ method: l.method, path: l.path, who: l.who ?? null, body: l.body })), typed: mock.person.typed, approvedPages: mock.person.approvedPages }, null, 1));
    }
    let body; const raw = Buffer.concat(chunks).toString("utf8"); if (raw) { try { body = JSON.parse(raw); } catch { body = raw; } }
    const r = mock.handle({ method: req.method, path: req.url, headers: req.headers, body });
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(JSON.stringify(r.json));
  });
});
server.listen(port, "127.0.0.1", () => console.log(`mock on http://127.0.0.1:${port} ; AI key ${KEYS.ai}`));
