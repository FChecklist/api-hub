# CI contract check: a change in a product cannot silently break its manifest

**The problem.** The Hub's manifest for a product (`manifests/<code>.json`) was made at one commit of that product. If the product later adds a route, lets another key type reach a route, drops an Idempotency-Key rule or lets an AI key do one more thing, the manifest is wrong and an AI is told something false, or something dangerous is offered.

**The answer.** The Hub's own converter is the checker. `tools/contract-check.mjs` runs each converter against the product's folder into a temporary file and compares it with the manifest the Hub has committed.

| Verdict | Meaning | Fails? |
|---|---|---|
| `OK` | the converter makes the committed manifest | no |
| `COMMIT MOVED` | only the commit the manifest names is older; nothing that matters to an AI changed | no |
| `DRIFT` | the product changed in a way that changes the manifest | **yes** |
| `REFUSED` | the converter refused: a route with no card and no reason, an AI key that reaches one more route, a write with no Idempotency-Key, an ask action with no card | **yes** |
| `SKIPPED` | the product folder is not on the machine (said out loud, never quiet) | no |

Run it in the Hub: `npm run contract:check` (all) or `node tools/contract-check.mjs --product moneypenny --source <folder>`.

## Outline: GitHub Actions in a PRODUCT's repository (not added by the Hub; the product's builder adds it)

The Hub is a separate repository, so the product's pipeline checks out both and runs the Hub's check against the product's own pull request. Outline only: names, paths and the Hub's address are the owners' to fill in. It needs no secret: both repositories are read, nothing is deployed, nothing is called.

```yaml
name: hub-contract-check
on: [pull_request]
jobs:
  contract:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4                 # the product, at the pull request
        with: { path: product, fetch-depth: 0 }
      - uses: actions/checkout@v4                 # the API Hub
        with: { repository: <owner>/api-hub, path: hub }
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - name: Does this change break the Hub's manifest?
        working-directory: hub
        run: node tools/contract-check.mjs --product <code> --source ../product
      - name: The product's own contract test
        working-directory: product
        run: npm test
```

Rules for the pipeline:

1. **Required check.** Make `hub-contract-check` required on the product's main branch.
2. **A red check is a conversation, not a bug in the check.** `DRIFT` or `REFUSED` means a person reads the change, runs `npm run convert:<code>` in the Hub, reads the diff of `manifests/` and `snapshots/`, and commits it in the Hub. Only then may the product's change merge.
3. **The product's own tests stay first.** The product's contract test (its route list matches its contract file) must pass before the Hub's check is meaningful.
4. **Nothing deploys from this job.** Deploy stays a separate, human-approved step, and only after the Hub's tests and an independent audit pass.
5. **Not covered by this check** (said in the tool's output): the games (converted together; their drift test is in `test/games.test.mjs`) and Tambola (`test/convert.test.mjs`).

## What it does NOT prove

It proves the manifest still matches the product's contract and routes at the commit checked. It does not run the product, does not call it, and cannot tell whether a safeguard works at run time. The Suite wiring page keeps each safeguard's state (built, missing, not applicable) and its evidence honestly; a product cannot be marked Live while one is missing.
