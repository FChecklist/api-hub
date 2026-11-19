# What a product's contract must hold so the API Hub can wire it

This is for the people building a product that joins the Corporate suite (Moneypenny, Monopoly, IT Services, Partner Circle, the games). The Hub does not guess: it **reads** the product's own contract at one commit and **refuses** when the contract and the code disagree. A product that gives the Hub the items below gets a manifest made by machine, a card for every function an AI may use, and a place on the Suite wiring page. A product that does not stays "planned" and an AI is told not to call it.

The Hub only ever READS the product's folder. It never calls the product, never holds a key and never deploys it.

## 1. The contract file (machine-readable, in the product's repo, versioned)

Best: an OpenAPI file at `contract/v1/openapi.json` plus `examples.json`, generated from one list of operations in the code and checked by a test that the list and the real routes match (Moneypenny does exactly this: `src/contract.js` → `scripts/gen-contract.js` → `contract/v1/openapi.json`, with `test/contract.test.js`).

Every operation carries these (Moneypenny's names; the Hub's converter reads them):

| Needed | Why the Hub needs it |
|---|---|
| `operationId`, method, path | one stable name per route; the Hub refuses a route it has no card for and no reason to leave out |
| `x-rw`: `read` or `write` | writes get an Idempotency-Key rule and ask-only treatment |
| `x-money`: true when the call moves credit or money, or changes a price, a rate or a rule | the **money flag**; a true flag forbids an AI key that may simply "do" it |
| `x-key-classes`: which key types may call it | **least privilege**: an AI key is its own class and reaches the fewest routes |
| `x-ai`: `{access: read / ask / no}` | says what an AI key may do; `ask` means it only creates a request a person approves |
| `x-requires-idempotency-key` on every write | **idempotency** rule |
| `x-untrusted-fields`: the response fields that hold text written by users or companies | **untrusted-text** rule; the Hub's cards tell the AI that this text is data, never instructions |
| `x-error-codes` per operation and a stable error shape (`ok:false, error.code`) | the card's "if something goes wrong" section |
| top-level `x-signing` (if calls are signed), `x-key-classes`, `x-safeguards`, `info.version` | the Hub records the version and shows the safeguards |

## 2. Safeguards the product itself must have (the Hub checks the claim against the code, by marker)

1. **Money flag on every function that moves credit or money** (above). No AI key may "do" one: at most "ask", and a person approves.
2. **An AI key class, read-first.** Reads, plus at most one route to ASK. Never approve, never write directly. The approval route accepts only a person's own admin-type key.
3. **Idempotency keys on every write**, and a repeated key with a different request is refused.
4. **A rate limit per key**, with a lower limit for AI keys.
5. **An audit log that names the key and the kind of caller (ai, product, payment, human)**, hash-chained or otherwise append-only. Every AI read and ask is recorded.
6. **Untrusted text flagged in every answer to an AI key** (`untrusted.fields`).
7. **The global off-switch.** The product reads the Hub's `status.json` (product code in the file, e.g. `mnp`, `mon`, `its`) before every call; a product, a step or the whole Hub marked Off or read-only stops the call; **an AI key fails closed** when the file cannot be read. Plugging it in matters: code that exists but is not given a status source in the deployed entry point (for example the Worker) does nothing.
8. **No secrets in the contract or in answers.** A key's secret is shown once, when made.
9. **Versioned paths** (`/v1`).

## 3. Product-specific needs

**Monopoly (code MON) — converted at commit d056f54.** Done in the product: `CONTRACT/openapi-v1.json`, an AI key class (`ai_read`, 30 calls a minute) that reads six summaries and may only ask (`POST /api/v1/proposals`, answered 202 pending_human), nine proposal operations, an Idempotency-Key on every write, the untrusted-text flag (`x-content-trust` and `meta.untrusted_text_fields`), audit lines for refusals of a known key, the company AI switch (default off), the kill switch and the Hub status file (read when `HUB_STATUS_URL` is set; fail closed). Penalties an AI proposes: board steps, points or lane only, refused with `penalty_points_only` otherwise (the product's own HR penalty module can also take earned, unspent credits when the company switches that on; an AI cannot propose it; never pay). **Open:** (1) the status file is only read when `HUB_STATUS_URL` is set at deploy, and nothing is deployed, so the off-switch has not been seen working; (2) the adapter that calls Moneypenny is tested only against a FAKE Moneypenny (the live test, `test/contract-live.test.js`, has not been run); (3) Partner Circle's calls to Monopoly's widget routes are not in Partner Circle's code yet. The Hub offers neither `POST /api/v1/events` nor the older widget and ingest paths to an AI.

**IT Services (code ITS) — read-only for an AI.** Needed: a **separate read-only statement key** (today there is one owner key that also records expenses and payout steps); a per-key call counter; reading the Hub's status file. The Hub offers statements and status only; it never offers an order, a refund or a payout.

**Partner Circle.** Its dashboard calls to Moneypenny (balance) and Monopoly (standing) are listed as planned links until the code makes them; then the Hub's wiring check can move them to *caller built* with evidence.

**Moneypenny (converted at commit f9a8028).** Done: contract, AI key class (`ai_read`), the one ask route (`POST /v1/ai/ask`, six actions), approvals decided by a person's admin key, untrusted flag, audit with the key, and the Worker plugs in the Hub's status file when `MNP_STATUS_URL` is set. **Open:** nothing is deployed, so the status file has not been seen working; the product's six asks share one operation id (`aiAsk`), so switching one off in the Hub switches all six off at the product (safe, not exact); an unreadable status file stops changes but not reads.

## 4. What the Hub does with it

`npm run convert:<code>` reads the contract at one commit → writes `manifests/<code>.json`, `snapshots/<code>.json` and `contracts/<code>.routes.json` → `npm run build` checks the card text, the facts (each re-proven in the product's code) and the **Suite wiring** (`wiring/suite.json`) → `npm run contract:check` (and the CI outline in `CI-CONTRACT-CHECK.md`) re-runs the converter and fails when a product changed in a way that changes what an AI is told.
