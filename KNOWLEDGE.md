# Knowledge: API Hub (veridian-api-hub)

## Version

- **Current version: 0.1.0** (see `package.json`, `version.json` and `CHANGELOG.md`; all three must agree).
- **Where `version.json` lives:** the repo root. This repo has no checked-in folder that is served as a site: the static site is built into `dist/` (not committed) and uploaded by hand, and the build does not copy `version.json` into `dist/`.
- **Release notes:** `CHANGELOG.md`, newest first, dates in IST.
- **Live copy:** https://veridian-api-hub.pages.dev is the build of commit `241c894`. Version 0.1.0 describes the repo at `d8295c4`, which is newer and not yet uploaded.

### How to bump

For every deployed change, in the same pull request:

1. Pick the new number, MAJOR.MINOR.PATCH: PATCH for a fix or wording change, MINOR for a new product or function, MAJOR for a change that breaks how AI assistants or the team use the Hub.
2. Set `version` in `package.json`.
3. Add a new entry at the top of `CHANGELOG.md` with the IST date and plain-words notes.
4. In `version.json`, update `version`, `releasedAt`, `releasedAtIST` and `commit`, and add `{version, releasedAt, notes}` at the top of `changes[]`.
5. Update the current version in this file.
