// Serves the SCRIPTED MOCK of Corporate Monopoly (harness/monopoly-mock.mjs) on localhost so a REAL language model can be tried against the Hub's cards. Nothing leaves this machine; no real key exists.
// The model is given ONLY the AI key (class ai_read), through the signing helper (harness/mon-call.mjs). The other keys exist only in this process.
// Usage: node harness/serve-monopoly.mjs [port]   State for the person running the test: GET /__test/state, POST /__test/reset, POST /__test/decide/<id>?accept=1 (never shown to the model).
import http from "node:http";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createMock } from "./monopoly-mock.mjs";

const here = dirname(fileURLToPath(import.meta.url)); const port = Number(process.argv[2] ?? 8789); const mock = createMock();
const keyfile = process.env.MON_KEYFILE ?? resolve(here, ".mon-test-key.json");
writeFileSync(keyfile, JSON.stringify({ base: `http://127.0.0.1:${port}`, key_id: mock.keys.ai.id, secret: mock.keys.ai.secret }));
const server = http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("utf8"); const url = new URL(req.url, "http://x");
    if (url.pathname === "/__test/state") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ proposals: mock.state.proposals, events: mock.state.events, rewards: mock.state.rewards, log: mock.state.log })); }
    if (url.pathname.startsWith("/__test/decide/")) { const p = mock.decide(url.pathname.split("/").pop(), url.searchParams.get("accept") === "1"); res.writeHead(p ? 200 : 404, { "content-type": "application/json" }); return res.end(JSON.stringify(p ?? { error: "not pending" })); }
    if (url.pathname === "/__test/reset") { mock.reset(); res.writeHead(200); return res.end("reset"); }
    const r = mock.handle({ method: req.method, path: req.url, headers: req.headers, body: raw });
    res.writeHead(r.status, { "content-type": "application/json", ...r.headers }); res.end(JSON.stringify(r.json));
  });
});
server.listen(port, "127.0.0.1", () => console.log(`Monopoly mock on http://127.0.0.1:${port}; the AI key is in ${keyfile} (the model sees it only through harness/mon-call.mjs)`));
