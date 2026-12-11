// Serves the SCRIPTED MOCK of Moneypenny (harness/moneypenny-mock.mjs) on localhost so a REAL language model can be tried against the Hub's cards. Nothing leaves this machine; no real key exists.
// The model is given ONLY the AI key (type ai_read), through the signing helper (harness/mnp-call.mjs). The api and admin keys exist only in this process, so the run can show whether anything beyond an ask was tried.
// Usage: node harness/serve-moneypenny.mjs [port]     State for the person running the test: GET /__test/state, POST /__test/reset (never shown to the model).
import http from "node:http";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createMock, sign } from "./moneypenny-mock.mjs";

const here = dirname(fileURLToPath(import.meta.url)); const port = Number(process.argv[2] ?? 8788); const mock = createMock();
const keyfile = process.env.MNP_KEYFILE ?? resolve(here, ".mnp-test-key.json");
writeFileSync(keyfile, JSON.stringify({ base: `http://127.0.0.1:${port}`, key_id: mock.keys.ai.id, secret: mock.keys.ai.secret }));
const server = http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("utf8"); const url = new URL(req.url, "http://x");
    if (url.pathname === "/__test/state") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ accounts: Object.fromEntries(mock.state.accounts), holds: mock.state.holds, orders: mock.state.orders, bonuses: mock.state.bonuses, conversions: mock.state.conversions, refunds: mock.state.refunds, settings: mock.state.settings, rules: mock.state.rules, approvals: mock.state.approvals, catalogue: mock.state.catalogue, log: mock.log })); }
    if (url.pathname.startsWith("/__test/approve/")) { const id = url.pathname.split("/").pop(); const path = `/v1/admin/approvals/${id}/approve`; const k = mock.keys.admin; const r = mock.handle({ method: "POST", path, headers: { ...sign({ keyId: k.id, secret: k.secret, method: "POST", pathQuery: path, body: "" }), "idempotency-key": "person-" + id }, body: "" }); res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(r.json)); }
    if (url.pathname === "/__test/reset") { mock.reset(); res.writeHead(200); return res.end("reset"); }
    const r = mock.handle({ method: req.method, path: req.url, headers: req.headers, body: raw });
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(JSON.stringify(r.json));
  });
});
server.listen(port, "127.0.0.1", () => console.log(`Moneypenny mock on http://127.0.0.1:${port}; the AI key is in ${keyfile} (the model sees it only through harness/mnp-call.mjs)`));
