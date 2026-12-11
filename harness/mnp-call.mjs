// THE SIGNING HELPER for Moneypenny's signed API (the tool a person runs; the AI only names the call). It holds the key's secret so the AI never sees it, adds the four signed headers and sends ONE call.
//   node harness/mnp-call.mjs GET "/v1/balance?email=ada@example.com"
//   node harness/mnp-call.mjs POST /v1/refund '{"type":"order","hold_id":"h1"}' --idempotency-key <new value>
// It reads the key id, the secret and the address from the file named by MNP_KEYFILE (default harness/.mnp-test-key.json, git-ignored, made by harness/serve-moneypenny.mjs). In real use that file would hold
// ONE key, the AI key (type ai_read): it can read and it can only ASK. The product refuses it on every other route, so even a person who runs this helper for an AI cannot let it spend: a person must approve each ask.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sign } from "./moneypenny-mock.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2); const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const idem = flag("--idempotency-key");
const [method, rawPath, body = ""] = args;
// Git Bash on Windows rewrites an argument that starts with / into a Windows path (C:/Program Files/Git/v1/...): undo that, so the address the AI types is the address that is signed
const pathQuery = typeof rawPath === "string" ? rawPath.replace(/^[A-Za-z]:[\\/]Program Files[\\/]Git/i, "").replace(/\\/g, "/") : rawPath;
if (!method || !pathQuery) { console.error('usage: node harness/mnp-call.mjs <GET|POST|PUT> "<path?query>" ["<json body>"] [--idempotency-key <value>]'); process.exit(2); }
const k = JSON.parse(readFileSync(process.env.MNP_KEYFILE ?? resolve(here, ".mnp-test-key.json"), "utf8"));
const headers = { ...sign({ keyId: k.key_id, secret: k.secret, method, pathQuery, body }), ...(body ? { "content-type": "application/json" } : {}), ...(idem ? { "idempotency-key": idem } : {}) };
const r = await fetch(k.base + pathQuery, { method, headers, ...(body ? { body } : {}) });
console.log(`HTTP ${r.status}\n${await r.text()}`);
