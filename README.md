# API Hub (local; the owner's team deploys it)

One place where every product shows, in plain words, what an AI assistant may do with it.

Each product adds **one manifest file**. The build reads all manifests and writes a small static website into `dist/`:

| Output | What it is for |
|---|---|
| `dist/index.html` | The Hub page: one plain-words card per product, and "Connect your AI". |
| `dist/products/<code>.html` | One page per product: every function with its full Instruction Card. |
| `dist/llms.txt` | A short text guide for AI assistants. |
| `dist/openapi.json` | The functions as an OpenAPI description. |
| `dist/mcp-tools.json` | The same functions as an MCP-style tool list. |
| `dist/status.json` | The off-switch status file. The Hub reads it; the Tambola gateway reads it too (see below). |
| `dist/_headers` | Tells Cloudflare Pages never to cache `status.json`. |
| `dist/screens/<code>/<function>.svg` | An example picture of each function's screen. |
| `dist/manifests/<code>.json` | A copy of each manifest. |

**Nothing is deployed from this folder.** There is no network call, no key, no spend and no push in it. The owner's team uploads `dist/` by hand. The copy that is live today (https://veridian-api-hub.pages.dev, status Testing) is the build of commit `241c894`; everything committed after that (the money-flag rule, the honest off-switch sentence, the fairness line, the card test, link products, the DPDP product) is **not live until it is built and uploaded again**.

## Products

| Product | Functions | Status | How its manifest is made |
|---|---|---|---|
| Corporate Tambola (`tambola`) | 30 | Testing | Made by machine from the games gateway's own generated actions (`npm run convert:tambola`). |
| Veridian DPDP AI link (`dpdp`) | 12 | Testing | Paths, methods, levels, verbs, shapes, limits and error meanings are made by machine from the product's own `api-definition.ts` (`npm run convert:dpdp`). **The words of the instruction cards and the screens are hand-written** (flagged in the manifest's `source.notes`). |

## Use it

You need Node 20 or newer (reading the DPDP product's TypeScript definition needs a Node that can import .ts files; this was built and tested on Node 26, and the DPDP tests skip loudly if the product folder is missing). There is nothing to install.

```bash
npm test                 # all tests
npm run validate         # check every manifest in manifests/
npm run build            # write dist/ (fails, and writes nothing, if a manifest is incomplete)
npm run convert:tambola  # re-make manifests/tambola.json from the gateway's own actions
npm run convert:dpdp     # re-make manifests/dpdp.json from the DPDP product's API definition
```

The converters only **read** the product folders. Give another folder with `--gateway <folder>` / `GATEWAY_DIR` (Tambola) or `--source <folder>` / `CT_DPDP` (DPDP).

## What the build refuses

The build stops, names the product, the function and the missing field, and writes nothing, when any function lacks:

- a card field (what, why, when, when not, how, can, must never, what to say, what to show, if wrong, next),
- numbered how-steps with an example call and an example answer,
- its four-part screen (text with numbered choices, a picture, a phone page, a widget),
- the read/write flag, the money flag, or where its API lives and which key levels may use it.

It also refuses a money step that does not need a person, a key that may "do" a step that moves money, a product marked Live that is not deployed, anything that looks like a key or secret, and the words "we", "our" and "us" or a dollar sign in a card.

**Money honesty (audit M6).** A function whose money flag is `none` but whose id, title, text or inputs mention payment (pay, refund, credit, fee, price and so on) is refused unless it carries `money_reviewed` with a named reviewer, a date and the reason no money moves. A card sentence that says an AI may pay or approve alone is refused (a sentence that denies it is fine). Every Tambola review today was written by the builder session and has `human_confirmed: false`: **no human has signed any of them yet.**

**These money text checks are nets for honest mistakes, not controls (audit round 2, M6a and C1).** A card can be reworded round them. The real protection is the gateway (approval on a separate page behind a different key; for Tambola the converter takes the money flag from the gateway). A new product whose functions say money is "none" must be read by the owner before it is published.

**Facts.** A line an AI may repeat (for example the fairness line) must carry evidence: a file, the commit that was read and a marker text. The converter writes it only if it finds the marker in the product's own code, and the validator refuses "we", "100%", "certified", "guaranteed" and "cheat-proof".

Anything that looks like a key or secret (sixteen shapes, see `src/secrets.mjs`) stops the build, both in a manifest and in anything the build writes into `dist/`. The build writes into `dist.tmp` first and swaps it in only when everything is clean, so a failed build leaves the old `dist/` as it was.

## Products that use a link instead of a key

A product can use `api.auth: "link_token"`: the credential is the long link the person pastes, and its token is part of the address (the DPDP link). Then the Hub page says so, `llms.txt` has a "Credential" line, `openapi.json` has `token` as a path parameter and no bearer key, and `mcp-tools.json` marks the tool `auth: link_token`. Key kinds are named `level0`, `level1` ... for a link with an authority level. Everything says the link is never to be shown, saved or sent anywhere else.

## The off-switch

The owner edits `controls/hub-controls.json`, then runs the build and uploads `dist/`. The result is `dist/status.json`.

- `hub_mode`: `on`, `read_only` (looking works, every change is refused) or `off` (everything is refused).
- `product_overrides.<code>.status`: set `"Off"` to switch one product off. Its card shows **Off** and its functions disappear from `openapi.json`, `mcp-tools.json` and `llms.txt`.
- `product_overrides.<code>.disabled_actions`: switch single functions off. They are left out of `openapi.json`, `mcp-tools.json` and `llms.txt` and show Off on the product page.

A gateway asks `decideAction(status, { product, action, kind })` from `src/status.mjs` before it does anything. It **fails safe**: a status file that cannot be read refuses every change, and a `hub_mode` nobody can read counts as off.

**Who reads the file today:**

- **Corporate Tambola gateway: yes, in code, on the audit-fix branch** (`claude/amazing-elgamal-172543`, commit `fac3ef8` and the ones before it, in `games-ai-gateway`). It reads `HUB_STATUS_URL` (default `https://veridian-api-hub.pages.dev/status.json`) and refuses a step with `503 hub_refused` when the product, the step or the whole Hub is Off, or the Hub is read-only. It keeps the answer for 30 seconds (5 seconds after a failed read), never reuses an old answer, and refuses changes when the file cannot be read (looking still works). A test that plants an Off fails if the wiring is removed, and a test compares the gateway's copy of the rules with this folder's `decideAction`. **That branch is local only: it is not merged, pushed or deployed, so the live gateway does not read the file until the owner's team deploys it.**
- **Round 2 (audit G1 to G3), gateway commit `6d10df7`, still local:** the approval page asks the Hub when it is shown and again just before the step runs; the gateway never prints a product name from the status file; the status address must be https, with no redirects and a 64 KB cap. After every Hub deploy, open `status.json` and check `hub.mode`.
- **Veridian DPDP link: no.** The product's service does not read the file. Marking DPDP Off in the Hub changes this site only; the product page says so in plain words. To stop the service itself the person revokes their link, or the product's owner switches the service off in its own hosting.

## The card test

`harness/` holds a scripted **mock of the games gateway** and a scripted **card follower** that is given only an Instruction Card and does what a careful assistant would do with it. `test/cards.test.mjs` runs it on 9 Tambola functions, including both money ones (`create_payment_link`, `cancel_game`/`reopen_game`) and the steps that need a typed sentence, and a deliberately broken card that must fail. No real model is called and nothing is spent. See [docs/HUB-DESIGN.md](docs/HUB-DESIGN.md) for exactly what that does and does not prove. The DPDP cards have **no** such test.

The same test now also covers the DPDP link (`test/dpdp-cards.test.mjs`): four reads (get_context, list_jobs, get_job, get_register) and both writes (edit_control, draft_change), with ten broken cards that must fail. Six of the 12 DPDP cards and 21 Tambola cards are not covered. No real model was run.

The status of every second-audit finding (D1 to D4, F2 to F4, G1 to G4, M6a, C1, S1) is in the table at the end of [docs/HUB-DESIGN.md](docs/HUB-DESIGN.md).

## Folder map

| Folder | Holds |
|---|---|
| `manifests/` | one `<code>.json` per product (Corporate Tambola, Veridian DPDP link) |
| `schema/` | the manifest schema |
| `src/` | validator, status rules, page and file writers, build, command line |
| `tools/` | converters that make a manifest from a product's own definition |
| `harness/` | the scripted mock gateway and card follower used by the card test |
| `controls/` | the owner's off-switch settings |
| `test/` | the tests |
| `docs/HUB-DESIGN.md` | how it works, the checklist for the next product and the audit fix table |

## What is not built yet

See the end of [docs/HUB-DESIGN.md](docs/HUB-DESIGN.md), which also holds the table of what the independent audit found and what is fixed or not fixed.
