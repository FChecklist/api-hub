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
4. Writes `dist/`.

## The off-switch

Two layers, both visible in `dist/status.json`:

- **The Hub's mode**: `on`, `read_only`, `off`.
- **Per product**: its status (Off hides it and refuses everything of it) and a list of switched-off functions.

Gateways read the file. The check lives in `src/status.mjs` (`decideAction`), a few lines with no dependencies that a gateway can copy. The rules fail safe: if the file cannot be read, changes are refused; if the mode cannot be read, the Hub counts as off. Reading still works for a person looking.

The off-switch **does not stop a product that never reads the file**. Wiring each gateway to the status file is part of the checklist below. The Tambola gateway is not wired yet.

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
- **The Tambola gateway does not read the status file yet.** The gateway was not touched. The rules and tests are here; the wiring is its own small job.
- **Only one product.** Corporate Tambola. Its status is `Testing` because its gateway is not deployed.
- **Screen pictures are SVG only.** The gateway has no PNG yet either.
- **Not tested with a real AI.** The cards and screens follow the gateway's rules and pass the validator, but nobody has watched a real assistant use them.
- **No sign-in or owner console.** The owner edits `controls/hub-controls.json` by hand and runs the build.
