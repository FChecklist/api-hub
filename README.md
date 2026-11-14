# API Hub (step 1, local only)

One place where every product shows, in plain words, what an AI assistant may do with it.

Each product adds **one manifest file**. The build reads all manifests and writes a small static website into `dist/`:

| Output | What it is for |
|---|---|
| `dist/index.html` | The Hub page: one plain-words card per product, and "Connect your AI". |
| `dist/products/<code>.html` | One page per product: every function with its full Instruction Card. |
| `dist/llms.txt` | A short text guide for AI assistants. |
| `dist/openapi.json` | The functions as an OpenAPI description. |
| `dist/mcp-tools.json` | The same functions as an MCP-style tool list. |
| `dist/status.json` | The off-switch status file. The Hub reads it; gateways are meant to (not connected yet). |
| `dist/_headers` | Tells Cloudflare Pages never to cache `status.json`. |
| `dist/screens/<code>/<function>.svg` | An example picture of each function's screen. |
| `dist/manifests/<code>.json` | A copy of each manifest. |

**Nothing is deployed.** There is no network call, no key, no spend and no push in this folder. The reserved Cloudflare Pages project `veridian-api-hub` is still empty.

## Use it

You need Node 20 or newer. There is nothing to install.

```bash
npm test                 # all tests
npm run validate         # check every manifest in manifests/
npm run build            # write dist/ (fails, and writes nothing, if a manifest is incomplete)
npm run convert:tambola  # re-make manifests/tambola.json from the gateway's own actions
```

`convert:tambola` only **reads** the games-ai-gateway folder. Give another folder with `--gateway <folder>` or the `GATEWAY_DIR` variable.

## What the build refuses

The build stops, names the product, the function and the missing field, and writes nothing, when any function lacks:

- a card field (what, why, when, when not, how, can, must never, what to say, what to show, if wrong, next),
- numbered how-steps with an example call and an example answer,
- its four-part screen (text with numbered choices, a picture, a phone page, a widget),
- the read/write flag, the money flag, or where its API lives and which key levels may use it.

It also refuses a money step that does not need a person, a key that may "do" a step that moves money, a product marked Live that is not deployed, anything that looks like a key or secret, and the words "we", "our" and "us" or a dollar sign in a card.

Anything that looks like a key or secret (ten shapes, see `src/secrets.mjs`) stops the build, both in a manifest and in anything the build writes into `dist/`. The build writes into `dist.tmp` first and swaps it in only when everything is clean, so a failed build leaves the old `dist/` as it was.

## The off-switch

**Important: the Tambola gateway is not connected to this status file yet.** Switching a product off here changes the Hub's pages and files, but it does not stop the gateway. Today the product's own switch is the only one that works.

The owner edits `controls/hub-controls.json`, then runs the build. The result is `dist/status.json`.

- `hub_mode`: `on`, `read_only` (looking works, every change is refused) or `off` (everything is refused).
- `product_overrides.<code>.status`: set `"Off"` to switch one product off. Its card shows **Off** and its functions disappear from `openapi.json`, `mcp-tools.json` and `llms.txt`.
- `product_overrides.<code>.disabled_actions`: switch single functions off. They are left out of `openapi.json`, `mcp-tools.json` and `llms.txt` and show Off on the product page.

A gateway asks `decideAction(status, { product, action, kind })` from `src/status.mjs` before it does anything, and fetches the file with `loadStatus(url)`. It **fails safe**: a status file that cannot be read refuses every change, and a `hub_mode` nobody can read counts as off.

## Folder map

| Folder | Holds |
|---|---|
| `manifests/` | one `<code>.json` per product (Corporate Tambola is the first) |
| `schema/` | the manifest schema |
| `src/` | validator, status rules, page and file writers, build, command line |
| `tools/` | converters that make a manifest from a product's own actions |
| `controls/` | the owner's off-switch settings |
| `test/` | the tests |
| `docs/HUB-DESIGN.md` | how it works and the checklist for the next product |

## What is not built yet

See the end of [docs/HUB-DESIGN.md](docs/HUB-DESIGN.md), which also holds the table of what the independent audit found and what is fixed or not fixed.
