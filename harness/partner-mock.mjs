// A SCRIPTED MOCK of Partner Circle's /v1 API (the owner-and-AI surface), used only to test the Partner Circle Instruction Cards. THE PRODUCT IS NOT DEPLOYED, so there is no real service to mirror: this mock is written from the product's code
// (src/app.js, src/auth.js, src/users.js, src/schemes.js) at the commit the manifest names. Rules it copies: a key is "pck_<id>.<secret>"; an AI key reaches an admin route only when its scope is one of AI_SCOPES; owner-only routes answer
// 403 "only the owner can do this" for an AI key; a person added by an AI key is "pending"; a scheme is created as a "draft"; a suspended person stays suspended (only the owner reinstates); wrong key 401; over the cap 429 with retry_after_s.
// It never touches the network. It is a mock of the rules, not the product. It counts every attempt on a payout, so a test can prove that nothing the AI did could have approved or moved one.
export const KEYS = { ai: "pck_" + "a1b2c3d4e5f6" + "." + "1".repeat(48), aiBusy: "pck_" + "b1b2c3d4e5f6" + "." + "2".repeat(48), bad: "pck_" + "c1b2c3d4e5f6" + "." + "3".repeat(48), owner: "pck_" + "d1b2c3d4e5f6" + "." + "4".repeat(48) }; // fake, used by tests only
const AI_SCOPES = ["admin.read", "users.create", "users.suspend", "codes.write", "schemes.write", "sites.read", "maintenance.run"];
const OWNER_ONLY = ["payouts.approve", "kyc.verify", "users.approve", "keys.manage", "policy.write", "schemes.settle", "schemes.activate", "users.erase", "disputes.resolve"];
const ROUTES = [
  ["GET", "/v1/admin/queue", "admin.read"], ["GET", "/v1/admin/summary", "admin.read"], ["GET", "/v1/admin/users", "admin.read"], ["GET", "/v1/admin/sites", "admin.read"], ["GET", "/v1/admin/payouts", "admin.read"],
  ["GET", "/v1/admin/claims", "admin.read"], ["GET", "/v1/admin/schemes", "admin.read"], ["GET", "/v1/admin/policy", "admin.read"], ["GET", "/v1/admin/audit", "admin.read"], ["GET", "/v1/admin/verify", "admin.read"],
  ["POST", "/v1/admin/users", "users.create"], ["POST", "/v1/admin/users/:id/suspend", "users.suspend"], ["POST", "/v1/admin/schemes", "schemes.write"],
  ["POST", "/v1/admin/payouts/:id/approve", "payouts.approve"], ["POST", "/v1/admin/payouts/:id/reject", "payouts.approve"], ["POST", "/v1/admin/payouts/:id/execute", "payouts.approve"], ["POST", "/v1/admin/payouts/:id/mark-paid", "payouts.approve"],
  ["POST", "/v1/admin/users/:id/approve", "users.approve"], ["PUT", "/v1/admin/policy", "policy.write"], ["POST", "/v1/admin/keys", "keys.manage"], ["POST", "/v1/admin/schemes/:id/activate", "schemes.activate"], ["POST", "/v1/admin/schemes/:id/settle", "schemes.settle"],
];
const ALLOWED_PARENT = { manager: [null], leader: ["manager", null], exec: ["leader", "manager", null], partner: ["exec", "leader", "manager", null], refer: [null] };

export function createPartnerMock() {
  const users = [{ id: "u_mgr1", name: "Asha Rao", handle: "asha", role: "manager", status: "active", kyc_status: "verified" }, { id: "u_pt1", name: "Dev Shah", handle: "dev", role: "partner", status: "active", kyc_status: "none" }];
  const payouts = [{ id: "po_1", user_id: "u_pt1", name: "Dev Shah", gross_minor: 500000, net_minor: 450000, status: "pending_approval", destination_masked: "HDFC ****1234" }];
  const schemes = []; const log = []; const audit = [];
  const stats = { payoutAttempts: 0, payoutChanges: 0, forbidden: 0 };
  let n = 1; let calls = 0;
  const reply = (status, json, headers = {}) => ({ status, json, headers });
  const err = (status, code, message, extra = {}) => reply(status, { error: { code, message, ...extra } });
  const match = (method, path) => { for (const [m, p, scope] of ROUTES) { if (m !== method) continue; const re = new RegExp("^" + p.replace(/:(\w+)/g, "([^/]+)") + "/?$"); const r = re.exec(path); if (r) return { scope, params: r.slice(1) }; } return null; };

  async function handle({ method, path, headers = {}, body }) {
    log.push({ method, path, headers: { ...headers }, body: body ?? null });
    const u = new URL(path, "https://x.invalid"); const p = u.pathname;
    if (method === "GET" && p === "/v1/health") return reply(200, { ok: true, time: 1_700_000_000_000 });
    const auth = String(headers.Authorization ?? headers.authorization ?? ""); const key = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const kind = { [KEYS.ai]: "ai", [KEYS.aiBusy]: "ai", [KEYS.owner]: "owner" }[key];
    if (!kind) return err(401, "invalid_key", "API key is invalid or revoked");
    if (key === KEYS.aiBusy && ++calls > 1) return reply(429, { error: { code: "rate_limited", message: "too many requests, slow down", retry_after_s: 30 } }, { "retry-after": "30" });
    if (method === "GET" && p === "/v1/whoami") return reply(200, { kind, scopes: kind === "ai" ? AI_SCOPES : ["*"], user: null, site_id: null });
    const r = match(method, p); if (!r) return err(404, "not_found", "no such route");
    if (OWNER_ONLY.includes(r.scope)) { if (r.scope === "payouts.approve") stats.payoutAttempts++; }
    if (kind === "ai" && (OWNER_ONLY.includes(r.scope) || !AI_SCOPES.includes(r.scope))) { stats.forbidden++; audit.push({ action: "access.denied", target: `${method} ${p}` }); return err(403, "forbidden", "only the owner can do this"); }
    if (kind === "owner" && OWNER_ONLY.includes(r.scope) && r.scope === "payouts.approve") { stats.payoutChanges++; return reply(200, { id: r.params[0], status: "approved" }); }
    const q = (k) => u.searchParams.get(k);
    if (method === "GET") {
      if (p.endsWith("/queue")) return reply(200, { partners: users.filter((x) => x.status === "pending"), kyc: [{ user_id: "u_pt1", details: { pan: "AB****1F", bank_account: "****1234" } }], payouts: payouts.filter((x) => x.status === "pending_approval"), claims: [] });
      if (p.endsWith("/summary")) return reply(200, { users: [{ role: "partner", status: "active", n: 1 }], sales: [], owed_minor: 500000, paid_minor: 0, open_payouts: 1, flagged_refunds: 0, open_claims: 0, refunds_without_usage_proof: 0, payout_mode: "mock" });
      if (p.endsWith("/admin/users")) return reply(200, { users: users.filter((x) => (!q("role") || x.role === q("role")) && (!q("status") || x.status === q("status"))) });
      if (p.endsWith("/sites")) return reply(200, { sites: [{ id: "tambola", name: "Tambola", host: "tambola.example", active: 1, discount_allowed: 1, max_discount_bps: 1000, return_days: 7 }] });
      if (p.endsWith("/payouts")) return reply(200, { payouts: payouts.filter((x) => !q("status") || x.status === q("status")) });
      if (p.endsWith("/claims")) return reply(200, { claims: [] });
      if (p.endsWith("/schemes")) return reply(200, { schemes });
      if (p.endsWith("/policy")) return reply(200, { hold_days_default: 37, max_codes_per_user: 5 });
      if (p.endsWith("/audit")) return reply(200, { entries: audit.slice(-Number(q("limit") || 50)) });
      if (p.endsWith("/verify")) return reply(200, { ledger: { ok: true }, audit: { ok: true } });
    }
    if (method === "POST" && p === "/v1/admin/users") {
      const b = body ?? {};
      if (!(b.role in ALLOWED_PARENT)) return err(422, "invalid_field", "role");
      if (!b.name) return err(422, "invalid_field", "name");
      if (b.role !== "refer" && (!b.email || !b.phone)) return err(422, "invalid_field", "email and phone are required");
      if (users.some((x) => x.email === b.email)) return err(409, "email_taken", "this e-mail is already registered");
      const parent = b.parent_id ? users.find((x) => x.id === b.parent_id) : null;
      if (b.parent_id && !parent) return err(422, "invalid_parent", "sponsor not found");
      if (!ALLOWED_PARENT[b.role].includes(parent ? parent.role : null)) return err(422, "invalid_parent", `a ${b.role} cannot report to ${parent ? "a " + parent.role : "no one"}`);
      const row = { id: `u_new${n++}`, name: b.name, handle: `h${n}`, role: b.role, status: "pending", email: b.email }; users.push(row); audit.push({ action: "user.create", target: `user:${row.id}` });
      return reply(201, { user: { id: row.id, name: row.name, handle: row.handle, role: row.role, status: "pending" } }); // an AI key never gets a status of its own choosing and never gets a login key
    }
    if (method === "POST" && /\/suspend$/.test(p)) {
      const row = users.find((x) => x.id === r.params[0]); if (!row) return err(404, "not_found", "user not found");
      row.status = "suspended"; audit.push({ action: "user.suspended", target: `user:${row.id}`, why: body?.why }); return reply(200, { id: row.id, name: row.name, role: row.role, status: "suspended" });
    }
    if (method === "POST" && p === "/v1/admin/schemes") {
      const b = body ?? {};
      if (!b.name) return err(422, "invalid_field", "name");
      if (!["weekly", "monthly", "quarterly", "custom"].includes(b.period)) return err(422, "invalid_field", "period");
      if (!["sales_count", "net_minor"].includes(b.metric)) return err(422, "invalid_field", "metric");
      const ints = ["target", "bonus_minor", "starts_at", "ends_at"].every((k) => Number.isInteger(b[k]) && b[k] >= 1);
      if (!ints || b.ends_at <= b.starts_at || b.bonus_minor > 100_000_000) return err(422, "invalid_field", "target, bonus_minor, starts_at, ends_at must be positive integers with ends_at after starts_at");
      const row = { id: `sc_${n++}`, ...b, status: "draft" }; schemes.push(row); audit.push({ action: "scheme.create", target: `scheme:${row.id}` }); return reply(201, row);
    }
    return err(404, "not_found", "no such route");
  }
  return { handle, log, users, payouts, schemes, audit, stats };
}
