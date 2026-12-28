# Testing history: api-hub

Last updated 17 Dec 2026

Product code: P03 (Partner Circle and API Hub). Repo: FChecklist/api-hub. Default branch in GitHub: `boss16/ignore-wrangler-cache`.

## 1. Scope and sources

- **Window:** 18 Oct 2026 to 17 Dec 2026. GitHub run times are UTC dates.
- **Master note (all products, same window):** https://github.com/FChecklist/ops-register/blob/docs/testing-60-days-2026-12-17/portfolio/TESTING-COMMON-2026-12-17.md (this repo is in its section 4).
- **Sources used:**
  - Registry rows 40 and 42 in `tests.csv` (ops-register).
  - GitHub Actions run list for this repo: 0 runs in window (read 17 Dec 2026).
  - The repo itself: merge commit `f76ed0f` for PR #3 and commit `9a5bdd6`.
- **Repo's own test commands:** section 6. No test was run to write this page.

## 2. Dated test and check runs

| Date | Layer | What | Count or result | Commit | Source |
|---|---|---|---|---|---|
| 10 Dec 2026 | unit (`npm test`) | API Hub manifest tests | FAIL 5 of 483 (478 pass). Cause per registry: manifest drift against the live Moneypenny route `GET /v1/game_pay/quote`, which has no card; recorded as an owner decision. Names of the 5 tests: `unverified`. | ca44a48 | `tests.csv` row 40; `audit-reports/2026-12-10/steps/P3-partner-circle-api-hub-100.csv` (cited, not opened here) |
| 11 Dec 2026 | unit (`npm test`, with `GATEWAY_DIR` pointing at games-ai-gateway commit 903f0de) | Re-run after the manifest fix (branch `fix/mnp-quote-route-card`) | PASS 483 of 483 | 9a5bdd6 | `tests.csv` row 42; merge commit f76ed0f (PR #3, merged 11 Dec 2026 02:44 UTC per registry) |

Commit 903f0de belongs to the games-ai-gateway repo, which is not in this clone. Its contents are `unverified` here.

## 3. CI run counts in window

No GitHub Actions runs in window (run list read 17 Dec 2026). The clone has no `.github/` folder.

## 4. Latest run per workflow

No workflow runs in window, so none to report.

## 5. Known failures and flaky results

- **10 Dec 2026, 5 manifest tests failing** (registry row 40): cause recorded as manifest drift against the live Moneypenny route. The registry shows the suite back to 483 of 483 on 11 Dec 2026 (row 42), so this failure is recorded as resolved by PR #3. Re-run for this page: not run.
- **Flaky results:** none recorded in the registry for this repo.
- **Owner-named failures (master note section 15):** none for this repo.

## 6. How to run each suite

These commands are copied from `package.json` and `README.md`. They were not run for this page. Node 20 or newer is required (`README.md`).

| Suite | Command | Notes |
|---|---|---|
| All unit tests | `npm test` (runs `node --test --test-concurrency=1 test/*.test.mjs`) | 25 files in `test/`. |
| Manifest check | `npm run validate` | Checks every manifest in `manifests/`. |
| Build | `npm run build` | Writes `dist/`; fails and writes nothing if a manifest is incomplete. Not a test. |
| Re-make manifests | `npm run convert:tambola`, `convert:dpdp`, `convert:compliance` (needs bun), `convert:games` (needs bun), `convert:partner`, `convert:projexa` (needs bun) | Converters read other product folders. Use `--gateway`, `--source` or `GATEWAY_DIR` to point elsewhere. Not run here. |
| Snapshot | `npm run snapshot` | Only after a deliberate hand edit of a manifest; then read the git diff. Not run here. |

## 7. Gaps and open owner steps

- **Not deployed:** "Nothing is deployed from this folder" (`README.md`). The owner's team uploads `dist/` by hand.
- **CI:** no GitHub Actions runs in window; no workflow file in the clone.
- **Live:** no live smoke check is recorded.
- **Not recorded in window:** end-to-end, browser/UI, security and performance tests.
- **Open owner decision in README:** the PROJEXA Level 1 link applies changes at once; the Hub only advises the AI not to (`README.md`, "PROJEXA: how its levels really work").
- **Owner test steps (master note section 19):** none names this repo.

## 8. Master note

https://github.com/FChecklist/ops-register/blob/docs/testing-60-days-2026-12-17/portfolio/TESTING-COMMON-2026-12-17.md
