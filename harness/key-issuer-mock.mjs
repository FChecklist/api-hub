// A SMALL TEST-ONLY KEY ISSUER, built from a manifest. It is NOT a product's real issuer (each product issues its own keys; the Hub holds none).
// It proves the Hub's key rules end to end: the owner key issues a limited key; the key is shown once and only a hash is kept; a call is allowed only
// where the manifest's key_levels say "do" for that key's prefix, and only while the Hub's status file lets the step through; an unknown or revoked key is refused.
// Every key is made at random inside the test. Nothing touches the network.
import { randomBytes, createHash } from "node:crypto";
import { decideAction } from "../src/status.mjs";

const sha = (k) => createHash("sha256").update(String(k ?? "")).digest("hex");

export function createKeyIssuer(manifest, hubStatus) {
  const prefixes = manifest.keys.map((k) => k.prefix);
  const store = new Map(); // hash -> { id, prefix, revoked }
  const byId = new Map(); // id -> hash
  const addKey = (prefix) => { const key = prefix + randomBytes(24).toString("hex"); const id = "k" + (byId.size + 1); store.set(sha(key), { id, prefix, revoked: false }); byId.set(id, sha(key)); return { id, key }; };
  const ownerPrefix = manifest.keys.find((k) => k.level === "full")?.prefix;
  const reply = (status, json) => ({ status, json });

  return {
    store, ownerPrefix,
    /** The first key of the account (made by the owner outside the Hub; here by the test). */
    bootstrapOwnerKey: () => addKey(ownerPrefix),
    /** The owner key issues a key of another level. A key that is not the owner's cannot issue. */
    issue(authKey, prefix) {
      const who = store.get(sha(authKey));
      if (!who || who.revoked) return reply(401, { ok: false, error: "key_not_accepted" });
      if (who.prefix !== ownerPrefix) return reply(403, { ok: false, error: "role_not_allowed" });
      if (!prefixes.includes(prefix) || prefix === ownerPrefix) return reply(400, { ok: false, error: "unknown_key_type" });
      const k = addKey(prefix); return reply(201, { ok: true, id: k.id, key: k.key, shown_once: true });
    },
    revoke(authKey, id) {
      const who = store.get(sha(authKey));
      if (!who || who.revoked || who.prefix !== ownerPrefix) return reply(403, { ok: false, error: "role_not_allowed" });
      const h = byId.get(id); if (!h) return reply(404, { ok: false, error: "no_such_key" });
      store.get(h).revoked = true; return reply(200, { ok: true });
    },
    /** One call to one function, as the manifest describes it. */
    call(key, actionId) {
      const a = manifest.actions.find((x) => x.id === actionId); if (!a) return reply(404, { ok: false, error: "unknown_action" });
      const who = store.get(sha(key)); if (!who) return reply(401, { ok: false, error: "key_not_accepted" });
      if (who.revoked) return reply(401, { ok: false, error: "key_revoked" });
      const may = a.where.key_levels.find((k) => k.prefix === who.prefix)?.may;
      if (may !== "do") return reply(403, { ok: false, error: may === "ask_only" ? "ask_only" : "role_not_allowed" });
      const d = decideAction(hubStatus, { product: manifest.code, action: actionId, kind: a.read_write });
      if (!d.allowed) return reply(503, { ok: false, error: d.code });
      return reply(200, { ok: true, action: actionId });
    },
  };
}
