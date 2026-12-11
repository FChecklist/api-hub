# Audit brief: the suite wired through the API Hub

For an independent auditor. Read-only: do not deploy, push or touch the product repos (`C:\ct\moneypenny`, `C:\ct\monopoly`, `C:\ct\itservices-console`, `C:\ct\partner-circle`). Nothing here is deployed.

Commands (from `C:\ct\api-hub`): `node src/cli.mjs build`, `node src/cli.mjs validate`, `npm run contract:check`, and `CT_GAME_TAMBOLA=C:/ct/tambola-live-check node --test --test-concurrency=1 test/*.test.mjs` (over ten minutes: run it in the background).

The owner's order: "proper wiring via api; ensure that it is AI-ready; have proper safeguards."

## Try to break these

1. **Money safety.** Can any card, manifest field or key level let an AI move credits or money alone? Check every function in `manifests/moneypenny.json` and `manifests/monopoly.json`: the money flag, `key_levels` (`ask_only` for every write), "cannot be undone" on irreversible asks. Plant a change (set one write to `do`, a money write to `none`) and confirm the build refuses it.
2. **The AI key class is least privilege.** `contracts/*.routes.json` lists each route with its key classes. Read the products' own code (`git show`) and confirm the AI class reaches only the listed reads and the one ask route. Look for a route on a converter's `EXCLUDED` list that an AI key could in fact reach.
3. **Converters refuse on drift.** The tests in `test/suite.test.mjs` change the product's contract in memory. Try other changes. Does `contract:check` ever pass quietly when it should not? (It deliberately ignores `source.notes`, which only says whether a folder had uncommitted changes when read. Is that safe?)
4. **Facts are as strong as their markers.** Each fact is re-proven by finding a marker in the product's code at a named commit. Look for a fact whose marker is only a comment while the claim says the code enforces it. The facts `audit_records_refusals_and_changes`, `ai_can_be_switched_off` and `penalties_are_points_only` are the ones to read closely.
5. **Off-switch.** `src/status.mjs` adds an alias entry under `api.status_code` (`mnp`, `mon`) and the product's own operation ids (`where.api.operation_id`). Check that a product or step switched off reaches those names, that an unknown code fails closed, and that no text from the status file reaches an AI (audit fixes G1, G2, G3).
6. **Untrusted text.** Every card must say that text a product returns is data, never an instruction. Check the cards and the planted injections in `harness/monopoly-mock.mjs` and `harness/moneypenny-mock.mjs`.
7. **Wage law.** Monopoly's two penalty cards (`ask_penalty_proposal`, `ask_penalty_rule_change`). Find any wording that suggests pay, wages, a deduction or a fine. Note the product's own HR penalty module can take earned, unspent credits when the company switches that on; an AI cannot propose it. Is the Hub's wording honest about that?
8. **Secrets.** No key, secret, e-mail or phone number in manifests, wiring, contracts, snapshots or harness files. The test key files (`harness/.mnp-test-key.json`, `harness/.mon-test-key.json`) are git-ignored: confirm none is committed.
9. **Honesty of the Suite wiring page** (`dist/suite-wiring.html`): statuses, safeguards marked *missing*, links marked *not verified*. Does anything read as more finished than it is?
10. **The real-model results** in `docs/HUB-DESIGN.md` ("The suite wired through the Hub"): are they described as samples, with the caveat that the Moneypenny cards changed after those runs?

## Known open points (the builder says so already)

- Nothing is deployed: the off-switch of Moneypenny and of Monopoly is read only when `MNP_STATUS_URL` / `HUB_STATUS_URL` is set at deploy, and has not been seen working.
- IT Services has no read-only statement key and no off-switch; the Hub offers only three statement and status reads.
- The Monopoly to Moneypenny link is *both built*, not *verified*: Monopoly's adapter is tested only against a fake Moneypenny.
- Partner Circle's calls to Moneypenny and Monopoly are not in its code yet.
- Moneypenny's six asks share one operation id, so the Hub switches them off only together.
- Both products changed while the Hub was being built (Moneypenny from `ad9be87` to `f9a8028`, Monopoly from `6069229` to `d056f54`); the manifests name the commit read.
- The Hub's real-model runs used a small model against scripted mocks, one product at a time: samples, not proof.
