# Changelog

## 0.2.0 - 2026-12-04

- Added a live register (`register/live-register.json`). Each product now has an owner (Rajat Agarwal) and a live version, copied from the owner's VERSIONS.csv.
- Two products are now Live: DPDP (0.2.2) and PROJEXA (0.2.2). The other ten stay Testing. VERSIONS.csv shows no live row for some. For the games, the AI gateway is not deployed. IT Services is live as a site (0.2.1), but the Hub lists three missing safeguards for it.
- The build refuses a Live product that has no register row.
- The Hub page, the product pages and status.json now show the owner and the live version.
- The build now writes `/version.json` into dist, so the Hub can say which version it is.
- Added a key-issue test: a test key is issued, one allowed function works, an unknown or revoked key is refused.
- The converters now take the status from the register.

## 0.1.0

- First version: one register of products, the Hub page, the off-switch file.
