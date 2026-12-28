# Changelog

Newest first. Dates are in IST. Every deployed change gets a new version number here, in `version.json` and in `KNOWLEDGE.md`, in the same pull request.

## 0.1.0 - 2026-11-16 (IST)

First numbered version. It is a label for the repo as it stood at commit `d8295c4`; no behaviour was changed to make it. It is the same number already in `package.json`.

**Not deployed as a whole.** The copy live at https://veridian-api-hub.pages.dev is the build of the earlier commit `241c894` (14 Nov 2026, 23:01 IST), as the README says. Everything after that commit is not live until it is built and uploaded again.

What the repo had built up before version numbers started (from git history, 40 commits, 14 to 16 Nov 2026):

- **16 Nov 2026**
  - Ignored the local `.wrangler` cache folder.
  - Added a fast-path line to `llms.txt`, a mock server for real-model runs, and the first real-model run record.
  - Decided `api.deployed` for each product from evidence (a GET with no key): Compliance, DPDP and PROJEXA true with proof; the games, Tambola and Partner Circle false.
  - Added committed per-product snapshots, checked on every build; `money_reviewed` only comes from a converter's reviewer; `deployed: true` needs a proof.
  - Round 4 audit fixes: wage warning on six compliance cards, NOT DEPLOYED shown first for undeployed products, guards for Resend, Cloudflare, e-mail and phone values.
- **15 Nov 2026**
  - Added the products: Partner Circle (Testing, not deployed), the four other games (Bingo, Tic Tac Toe, Snakes and Ladders, Luck by Chance), Compliance (Veridian AI OS), PROJEXA (16 functions) and DPDP (12 functions).
  - Added "planned" entries for products with no API yet, with Voter List first.
  - Added the card test: a scripted card follower and a mock gateway that run the cards, with deliberately broken cards that must fail.
  - Hardened the money checks and the secret guard; added the fairness line; every fact re-checked against product code.
  - Third and fourth audit rounds, with fix tables in the docs.
- **14 Nov 2026**
  - Built the first version: manifest schema and validator, Corporate Tambola converter, build tool, Hub page renderers and the global off-switch (`status.json`), 79 tests, README and `docs/HUB-DESIGN.md`.
  - First audit fixes: honest off-switch wording, 390 px fit, ten-shape secret guard, key line and `_headers`.
