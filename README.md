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
| `dist/planned/<code>.html` and `.json` | A short "no API yet" page for a product that has nothing for an AI to call (see `planned/`). |

**Tests.** `.github/workflows/test.yml` checks out the product repositories and runs the whole suite on every pull request.

**Nothing is deployed from this folder.** There is no network call, no key, no spend and no push in it. The owner's team uploads `dist/` by hand. The copy that is live today (https://veridian-api-hub.pages.dev, status Testing) is the build of commit `241c894`; everything committed after that (the money-flag rule, the honest off-switch sentence, the fairness line, the card test, link products, the DPDP product) is **not live until it is built and uploaded again**.

Version history is in [CHANGELOG.md](CHANGELOG.md) (current version in `version.json`).

## Products

| Product | Functions | Status | How its manifest is made |
|---|---|---|---|
| Corporate Tambola (`tambola`) | 30 | Testing | Made by machine from the games gateway's own generated actions (`npm run convert:tambola`). |
| Veridian DPDP AI link (`dpdp`) | 12 | Testing | Paths, methods, levels, verbs, shapes, limits and error meanings are made by machine from the product's own `api-definition.ts` (`npm run convert:dpdp`). **The words of the instruction cards and the screens are hand-written** (flagged in the manifest's `source.notes`). |
| PROJEXA AI work link (`projexa`) | 16 | Testing | The 16 functions are the product's own 16 MCP tools, read with bun from its TypeScript (`npm run convert:projexa`); every path, level, money flag and parameter name is made by machine, and the split into 40 direct and 79 ask-only changes is **computed** from them. **The words of the cards and screens, and the rule's choice of areas and field names, are written by hand** and the manifest says so. The service is in the compliance-tracker repository (not the PROJEXA app repository). Testing: the Hub did not call it. |
| Veridian AI OS, compliance (`compliance`) | 35 | Testing | Made by machine from the product's own OpenAPI and MCP tool list (`npm run convert:compliance`, needs bun). Two writes only. Cards and screens are by hand. |
| Bingo (`bingo`), Tic Tac Toe (`tictactoe`), Snakes and Ladders (`snakesladders`), Luck by Chance (`luckbychance`) | 23, 22, 23, 22 | Testing | One family, made from each game's own function list (`npm run convert:games`, needs bun). Keys are `cba_` and `cbh_`. Differences from Tambola are in each manifest's notes. |
| Lucky Draw (`luckydraw`) | 22 | Testing | Same family as the other games, made from its own function list (`npm run convert:games`, needs bun; the code is the GitHub repository `corporate-luckydraw`: clone it to `C:/ct/corporate-luckydraw` or set `CT_GAME_LUCKYDRAW`; without it the build stops because Lucky Draw facts cannot be proven). The Hub did not call it. |
| Partner Circle (`partner`) | 15 | Testing, **not deployed** | Made from the product's route table and key rules (`npm run convert:partner`). The AI never touches a payout. |
| Corporate Moneypenny (`moneypenny`) | 13 | Testing, deployed (health answered 28 Dec 2026; no signed call made by the Hub) | Made by machine from the product's own contract (`contract/v1/openapi.json`), its route table and its AI layer (`npm run convert:moneypenny`). Seven reads and six **ask-only** functions (spend, conversion, refund, payout, rate change, price change): an ask only queues a request, a person approves with an admin key. The AI key class reaches 7 reads and one ask route and nothing else. |
| IT Services (`itservices`) | 3 | Testing, deployed (read only) | Made by machine from the console's own route table (`npm run convert:itservices`). **Statements and status only**: the Hub offers no order, refund or payout. |
| Corporate Monopoly (`monopoly`) | 15 | Testing, **not deployed** | Made by machine from the product's own contract (`CONTRACT/openapi-v1.json`) and its AI API code (`npm run convert:monopoly`). Six reads and nine **ask-only** proposals (event, reward, rate card, target, penalty). A penalty takes board points or steps only, never pay. |
| Voter List, Townhall Records (`voterlist`) | none | Planned | **No API yet.** A planned entry in `planned/`, not a manifest. |
| Corporate Games console (`console`), Rajat Sir (`rajatsir`) | none | Planned | **No API yet.** Planned entries in `planned/`. Moneypenny and IT Services are registered in open pull request 3, not here. |

## Use it

You need Node 20 or newer (reading the DPDP product's TypeScript definition needs a Node that can import .ts files; this was built and tested on Node 26, and the DPDP tests skip loudly if the product folder is missing). There is nothing to install.

```bash
npm test                 # all tests
npm run validate         # check every manifest in manifests/
npm run build            # write dist/ (fails, and writes nothing, if a manifest is incomplete)
npm run convert:tambola  # re-make manifests/tambola.json from the gateway's own actions
npm run convert:dpdp     # re-make manifests/dpdp.json from the DPDP product's API definition
npm run convert:compliance  # re-make manifests/compliance.json from the compliance product's own OpenAPI and MCP list (needs bun)
npm run convert:games    # re-make the four other games' manifests from each game's own function list (needs bun)
npm run snapshot         # after a deliberate hand edit of a manifest: refresh snapshots/ and READ the git diff
npm run convert:partner  # re-make manifests/partner.json from Partner Circle's route table
npm run convert:projexa  # re-make manifests/projexa.json from the PROJEXA service's own tools (needs bun to read its TypeScript)
```

The converters only **read** the product folders. Give another folder with `--gateway <folder>` / `GATEWAY_DIR` (Tambola) or `--source <folder>` / `CT_DPDP` (DPDP) or `--source <folder>` / `CT_COMPLIANCE_TRACKER` (PROJEXA).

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

## PROJEXA: how its levels really work (read this before trusting the cards)

PROJEXA's link has two levels: **Level 0** reads, checks and asks (the person confirms each change on their own page), **Level 1** also applies changes **at once**. The product marks every function as level 1 (ordinary) or level 2 (deletes, approvals, money). **In the product's code (drizzle 0693, owner decision 2026-10-04) a Level 1 link applies level 2 functions directly too, with no confirmation step and no undo.** So the product itself does not keep an AI away from a delete or a money change. The Hub's cards do: `make_change` lists only the **40 ordinary changes** an AI may make directly (level 1, not marked money-sensitive by the product, not deleting or cancelling, no amount, rate, cost or price field, not attendance, time or pay, and only in areas the Hub's author judged to hold ordinary working records), and `propose_change` (the person opens a confirm link themself) is the only way for the other 79. That is an instruction to the AI, **not something the product enforces**: the manifest, the pages and the cards say so in plain words, and the two facts behind it (no confirmation step; a delete cannot be undone from there) cite markers in the product's code that the build re-checks. An OAuth connector gets a Level 1 link by default. The product has its own switch for direct changes (`direct_open` in get_context); whether it is on in the live product is not known to the Hub.

**OWNER DECISION, OPEN:** the product lets a Level 1 link (the kind a connector gets by default) apply any change at once, claims and change orders included; the Hub only advises an AI not to, and the `make_change` card is the most prominent warning on the page. When a link is made, the person should choose only the functions the AI needs. See `docs/HUB-DESIGN.md` ("OWNER DECISION"). The short direct list is checked on every build against a committed list and a committed copy of the product's registry (`src/projexa-direct.mjs`, `tools/projexa-direct-allowed.json`, `tools/projexa-registry.snapshot.json`), with no bun needed.

PROJEXA is tested like DPDP: `test/projexa-cards.test.mjs` follows all 16 functions against a scripted mock (the reads, check_change, suggest_improvement, propose_change, where the AI never opens the link, and make_change, where a delete, a money change and attendance are sent to propose_change although the mock would apply them at once), with 21 broken cards that must fail. `test/projexa.test.mjs` re-converts the product and compares it with the committed manifest (drift), checks that no delete, money, attendance or Level 2 function can be on the direct list, and that a hand edit of the list is reported. It skips loudly when the product folder or bun is missing.

## Suite wiring (Moneypenny, Monopoly, IT Services, Partner Circle, the games)

The page `suite-wiring.html` and the file `suite-wiring.json` in `dist/` say **who calls whom** (games and products to Moneypenny, Moneypenny to IT Services, Partner Circle and Moneypenny and Monopoly to each other), the contract file and version of each link, and a **status per link**: planned, callee built, caller built, both built, verified. Anything above *callee built* must name evidence that the build re-checks in the caller's code. Nothing is verified end to end yet: the links are written down, not run.

The build refuses the suite (`src/suite.mjs`, tested in `test/suite.test.mjs`) when a credit product breaks one of these rules: a money flag on every function that moves credits; the AI key is least privilege (limited, never full, reads `do`, writes `ask_only`); credit spend, conversion, payout, refund, rate-card and price changes are **ask-only** with a person's approval; an Idempotency-Key on every write; rate limits; a per-key audit trail; the untrusted-text rule (text a product returns is data, never an instruction: every card says so); the global off-switch (`dist/status.json`) honoured; no secret in a manifest; and, for Monopoly, the **wage-law** rule (a penalty card must say points only, never pay or wages). A member whose safeguard is *missing* cannot be Live. `npm run contract:check` re-runs each converter against the product's code and fails when the product changed in a way that changes its manifest; see [docs/CI-CONTRACT-CHECK.md](docs/CI-CONTRACT-CHECK.md). What each product still has to build is in [docs/PRODUCT-CONTRACT-NEEDS.md](docs/PRODUCT-CONTRACT-NEEDS.md).

**The off-switch reaches a product under the product's own name.** A product that calls itself `mnp` or `mon` and numbers its steps its own way (`getBalance`, `proposals.create:reward.award`) is listed in `dist/status.json` under that code too (manifest field `api.status_code`) and each switched-off step carries the product's own id (`where.api.operation_id`).

## Folder map

| Folder | Holds |
|---|---|
| `manifests/` | one `<code>.json` per product (twelve today) |
| `wiring/` | `suite.json`: the Suite wiring (who calls whom, versions, contract links, status per link, the safeguards of each member) |
| `contracts/` | `<code>.routes.json`: every route a product has at one commit, with the key classes that may use it and whether it needs an Idempotency-Key; the build checks the wiring against it |
| `snapshots/` | a small committed record of each manifest (functions, who may do them, money flags, reviews, deployed); the build compares every manifest with it (`npm run snapshot` after a deliberate hand change) |
| `planned/` | a short "no API yet" entry for a product with nothing to call (Voter List) |
| `schema/` | the manifest schema |
| `src/` | validator, status rules, page and file writers, build, command line, the PROJEXA direct-list check |
| `tools/` | converters that make a manifest from a product's own definition; the PROJEXA registry copy and the committed list of allowed direct changes |
| `harness/` | the scripted mock gateway and card follower used by the card test; the scripted mocks of Moneypenny and Monopoly with their signing helpers (`mnp-call.mjs`, `mon-call.mjs`) for the real-model runs |
| `controls/` | the owner's off-switch settings |
| `test/` | the tests |
| `docs/HUB-DESIGN.md` | how it works, the checklist for the next product and the audit fix table |

## What is not built yet

See the end of [docs/HUB-DESIGN.md](docs/HUB-DESIGN.md), which also holds the table of what the independent audit found and what is fixed or not fixed.
