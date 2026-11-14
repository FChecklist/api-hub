# How the API Hub works (plain words)

## The idea

Each product keeps its own working API. The Hub does not replace it. The Hub is a **shop window and a rule book**: one page per product that tells an AI assistant, in plain words, what it may do, what it must never do, and exactly how, step by step.

The Hub is a static website made from small files called **manifests**. Add a manifest, run the build, and the product appears on the Hub page, in `openapi.json`, in `llms.txt` and in the tool list. The build tool itself never changes.

## A manifest

One JSON file per product in `manifests/<code>.json`. The shape is in `schema/manifest.schema.json`. It holds:

- **code, name, status**: status is `Live`, `Testing` or `Off`. A product can be Live only when its API is deployed and has an https address.
- **summary**: two plain sentences for the Hub card.
- **api**: where the product's API lives, and whether it is deployed.
- **keys**: the key kinds (a short prefix, who holds it, how to get it). Never a real key.
- **limits**: how many calls a minute per key, per address, how big a request may be.
- **off_switch**: how the product itself is switched off.
- **do_not**: rules for every function of the product.
- **actions**: the functions. Each one has:
  - `read_write` (`read` or `write`) and `money` (`none`, `asks_for_payment`, `moves_money_or_credit`) and `money_needs_person`;
  - `where`: the API method and path, the roles, and for each key kind whether it may `do` the step, only `ask_only` (a person approves) or `no`;
  - `inputs`: what it needs, each with a plain question to ask the person;
  - `card`: the **Instruction Card**: what, why, when, when not, how (numbered steps with an example call and an example answer), can, must never, what to say, what to show, if something goes wrong, what comes next;
  - `screen`: the **four-part screen**: text with numbered choices (at most 6, plus 0 to stop), a picture (SVG), a phone page, and a widget (a card with buttons).

The card and screen shapes are the ones already built in the games gateway (`src/screen.mjs` is a copy of its screen rules).

## Money

An AI never moves money or credit alone. A function that moves money is marked `moves_money_or_credit`, needs a person (`money_needs_person: true`), and no key may `do` it: the AI only asks, and a person approves on a page with their own key. A function that only asks for payment (a payment link) is marked `asks_for_payment`; the payment itself happens on the payment page, by a person. The validator enforces all of this.

## The build

`npm run build` does this, in order:

1. Reads every file in `manifests/`.
2. Validates each one (schema, then the extra rules). If anything is wrong, it prints each problem as "product, function, field" and **stops without writing anything**.
3. Reads the owner's `controls/hub-controls.json` and works out `status.json`.
4. Writes everything into `dist.tmp`, **scans every written file for anything that looks like a key or secret**, and only then swaps it in as `dist/`. A failed build leaves the old `dist/` as it was.

The secret guard (`src/secrets.mjs`) knows these shapes: Razorpay keys (`rzp_`), GitHub tokens (`ghp_` and kin), JWTs, Supabase keys (`sb_`), the games' own keys (`ctk_`, `cta_`, `cth_` followed by 16 or more letters or digits), Bearer tokens, `sk-` and AWS keys, any 40 or more hex characters, and a prefix followed by 32 or more hex characters. Each shape has a fake sample, and a test plants it. The prefixes on their own (`ctk_`) are fine.

Every step that involves money starts, in `mcp-tools.json` and in the OpenAPI summary and description, with the same sentence: "Moves money or credit: you only ask; a person approves on a page. Never do it alone."

A function switched off in the controls is left out of `openapi.json`, `mcp-tools.json` and `llms.txt` (which lists it under "Switched off in the Hub") and shows **Off** on the product page. `dist/_headers` tells Cloudflare Pages never to cache `status.json`.

## The off-switch

Two layers, both visible in `dist/status.json`:

- **The Hub's mode**: `on`, `read_only`, `off`.
- **Per product**: its status (Off hides it and refuses everything of it) and a list of switched-off functions.

Gateways read the file. The check lives in `src/status.mjs` (`decideAction`), a few lines with no dependencies that a gateway can copy. The rules fail safe: if the file cannot be read, changes are refused; if the mode cannot be read, the Hub counts as off. Reading still works for a person looking.

The off-switch **does not stop a product that never reads the file**. Wiring each gateway to the status file is part of the checklist below. **The Tambola gateway is not connected to it yet**: switching Tambola off in the Hub changes the Hub's pages and files, but does not stop the gateway. Today the gateway's own switch is the only one that works, and the Hub page and the Tambola manifest say so in plain words.

A status file that has been changed by hand into something odd (a mode or status nobody knows, a missing list) is refused, never allowed and never a crash. A **missing** `controls/hub-controls.json` stops the build with an error, because it would otherwise silently mean "on".

## Checklist: adding the next product

Do these in order. The build and the tests tell you when one is missing.

1. **Manifest.** Make `manifests/<code>.json`. If the product already has a list of its own actions, write a small converter in `tools/` (like `tools/convert-tambola.mjs`) rather than copying by hand. Run `npm run validate` until it passes.
2. **Key scheme.** List the key kinds in `keys`: a prefix, who holds each, how to get it, and which are limited. Give the AI a limited key, never the owner's full key. Put no real key anywhere.
3. **Limits.** Fill `limits` (calls a minute per key, writes a minute, per address, largest request). Say what happens when they are passed.
4. **Tests.** Add a test in `test/` for the converter (the committed manifest equals a fresh conversion) and for the product's money steps. Run `npm test`: every test must be green.
5. **Docs page.** Run `npm run build` and read `dist/products/<code>.html` as the owner would. Check every card reads in plain words and every screen makes sense.
6. **Off-switch.** Make the product's gateway call `decideAction` before each function (and `loadStatus` to fetch the file). Test that a product marked Off refuses, and that an unreadable status file refuses changes. Add an entry to `controls/hub-controls.json` only when the owner wants an override.
7. **Status.** Keep the product `Testing` until its API is deployed and proven. Only then change it to `Live` and fill `api.origin` and `api.deployed`.

## What is not built yet, and why

- **No deploy.** Nothing is on Cloudflare. The Pages project `veridian-api-hub` is empty on purpose; deploying is the owner's decision.
- **No keys, limits or call log console.** Step 2 of the plan. Today `limits` only describes what a product's own gateway enforces.
- **The Tambola gateway does not read the status file yet.** The gateway was not touched. The rules and tests are here; the wiring is its own small job. Until it is done, the Hub says plainly that the product's own switch is the only one that works.
- **Only one product.** Corporate Tambola. Its status is `Testing` because its gateway is not deployed.
- **Screen pictures are SVG only.** The gateway has no PNG yet either.
- **Not tested with a real AI.** The cards and screens follow the gateway's rules and pass the validator, but nobody has watched a real assistant use them.
- **No sign-in or owner console.** The owner edits `controls/hub-controls.json` by hand and runs the build.

## Fix status after the independent audit (14 Nov 2026)

The audit report is `C:\ct\marketing-ledger\api-hub\HUB-STEP1-AUDIT-2026-11-14.md`. Status of every finding:

| Finding | Status | What was done, or why not |
|---|---|---|
| H1 A page said the gateway reads the Hub status file | **Fixed** | The Tambola manifest (made by the converter) and the Hub page now say it is not connected yet and that the gateway's own switch is the only one that works. The gateway was not changed. |
| M1 Product page scrolls sideways at 390 px | **Fixed** | Long text wraps and tables scroll inside themselves. Measured in a real browser at 390 px with all 30 panels open: the page is 390 wide (home page too). |
| M2 Secret guard too narrow | **Fixed** | Ten shapes in `src/secrets.mjs`, a planted-string test for each (it also proves no other pattern catches that string, so removing a pattern fails its test), and a scan of every file in `dist/` at the end of the build. |
| M3 Money tools did not say a person approves | **Fixed** | The fixed sentence comes first for every money step in `mcp-tools.json` and the OpenAPI summary and description. |
| M4 A switched-off function stayed in llms.txt | **Fixed** | Left out of `llms.txt` (listed as switched off), `openapi.json` and `mcp-tools.json`; shows Off on the product page. |
| M5a Example answers were the wrong screen with fake values | **Partly fixed** | Every example answer is labelled "shape only". No recorded real answers exist in the gateway, so the values are still placeholders. |
| M5b The first answer of money and confirmation steps was missing from the how-steps | **Fixed** | Each such step now has a how-step with the first answer (`approval_required` or `confirmation_required`) and what to do. |
| M5c Speed list contradicted its own question | **Fixed** | The list of speeds is removed; the default is 12 and the question explains it. |
| M5d `create_game` "when not" was wrong | **Fixed** | Written by hand in the converter. |
| M6 The money flag is self-declared | **Not fixed** | Not in this round's order. A word-list check needs a named human reviewer flag in the schema and a review of every Tambola read step that mentions payment. Open question for the gateway owner: what happens to the price when `change_settings` raises `max_players` on a paid game. |
| L1 `decideAction` and the controls file | **Fixed** (one part cannot be) | Odd modes or statuses and a missing list are refused and never crash; a missing controls file is a build error. A gateway that labels a write as "read" cannot be caught from here: wire it with the kind taken from the manifest. |
| L2 Test and build hygiene | **Fixed** | The skipped converter tests say "SKIPPED, NOT PROVEN"; the manifest records the gateway commit it was made from (`source`); the comment in `screen.mjs` names the right test file; the build writes to `dist.tmp` and swaps. |
| L3 Owner wording: fairness line | **Not fixed, on purpose** | "No one knows the next number" was not added. The gateway does not contain the game's random-source code, and it could not be proved from there that the line is true for every mode (a Host presses Next number in host-calling mode). Add it once the game's own code is checked. |
| L3 Rupee sign or "Rs" | **Not fixed: owner decision** | The validator forces "Rs". The owner must say which wins; then the validator and the cards change together. |
| L3 One-payee wording | **Not fixed: needs the owner's exact words** | Not written from memory. |
| L4 Screens offered steps the safe key cannot use | **Fixed** | Those steps now read "(the organizer does this)" on every screen. |
| L5 Files an AI reads | **Partly fixed** | `llms.txt` says how to send a key; `_headers` stops `status.json` being cached and adds `nosniff`. The API address is still unknown until the gateway is deployed. |
