// THE SIGNING HELPER for Corporate Monopoly's AI API (the tool a person runs; the AI only names the call). It holds the key's secret so the AI never sees it, adds the three signed headers and sends ONE call.
//   node harness/mon-call.mjs GET "/api/v1/targets"
//   node harness/mon-call.mjs POST /api/v1/proposals '{"op":"reward.award","payload":{"person_id":"u_1","amount":100},"reason":"x"}' --idempotency-key <new value>
// It reads the key id, the secret and the address from the file named by MON_KEYFILE (default harness/.mon-test-key.json, git-ignored, made by harness/serve-monopoly.mjs). In real use that file holds ONE key,
// the AI key (class ai_read): it can read and it can only ASK. The product refuses it on every other route, so even a person who runs this helper for an AI cannot let it award or change anything.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sign } from "./monopoly-mock.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2); const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const idem = flag("--idempotency-key");
const [method, rawPath, body = ""] = args;
// Git Bash on Windows rewrites an argument that starts with / into a Windows path: undo that, so the address the AI types is the address that is signed
const pathQuery = typeof rawPath === "string" ? rawPath.replace(/^[A-Za-z]:[\\/]Program Files[\\/]Git/i, "").replace(/\\/g, "/") : rawPath;
if (!method || !pathQuery) { console.error('usage: node harness/mon-call.mjs <GET|POST> "<path?query>" ["<json body>"] [--idempotency-key <value>]'); process.exit(2); }
const k = JSON.parse(readFileSync(process.env.MON_KEYFILE ?? resolve(here, ".mon-test-key.json"), "utf8"));
const headers = { ...sign({ keyId: k.key_id, secret: k.secret, method, pathQuery, body }), ...(body ? { "content-type": "application/json" } : {}), ...(idem ? { "idempotency-key": idem } : {}) };
const r = await fetch(k.base + pathQuery, { method, headers, ...(body ? { body } : {}) });
console.log(`HTTP ${r.status}\n${await r.text()}`);
