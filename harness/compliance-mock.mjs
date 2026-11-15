// A SCRIPTED MOCK of the Veridian AI OS public API (/api/v1 reads and the /api/mcp JSON-RPC address), used only to test the compliance Instruction Cards.
// Its small rule table is written from the product's code (src/app/api/mcp/route.ts, src/lib/supabase/auth-guard.ts, docs/API_RATE_LIMITS.md): a Bearer vk_ key names an organisation and has scopes; a change tool on the MCP address is refused
// for a key without the write scope (the product's own words); a wrong key answers 401; a key over its cap answers 429 with Retry-After 60. The change tools write at once, with no confirmation and no history of the old status (as the product does).
// It never touches the network. It is a mock of the rules, not the product.
export const KEYS = { read: "vk_" + "r".repeat(40), write: "vk_" + "w".repeat(40), busy: "vk_" + "b".repeat(40), bad: "vk_" + "x".repeat(40) }; // fake, used by tests only
const SCOPES = { [KEYS.read]: ["read"], [KEYS.write]: ["read", "write"], [KEYS.busy]: ["read"] };

export function createComplianceMock() {
  const items = [{ id: "C1", title: "GSTR-3B for October", compliance_type: "GST", status: "pending", priority: "high", due_date: "2026-11-20", department_id: "D1" }];
  const departments = [{ id: "D1", name: "Finance", description: "Accounts" }];
  const log = []; const changes = []; let n = 1;
  const reply = (status, json, headers = {}) => ({ status, json, headers });
  const rpc = (id, result) => reply(200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result } });
  const rpcErr = (id, message) => reply(200, { jsonrpc: "2.0", id, error: { code: -32000, message } });

  async function handle({ method, path, headers = {}, body }) {
    log.push({ method, path, headers: { ...headers }, body: body ?? null });
    const auth = String(headers.Authorization ?? headers.authorization ?? ""); const key = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!SCOPES[key]) return reply(401, { error: "Unauthorized" });
    if (key === KEYS.busy) return reply(429, { error: "Rate limit exceeded for this API key" }, { "Retry-After": "60" });
    const scopes = SCOPES[key]; const u = new URL(path, "https://x.invalid"); const p = u.pathname;
    if (method === "POST" && p === "/api/mcp") {
      const name = body?.params?.name; const a = body?.params?.arguments ?? {}; const id = body?.id ?? null;
      if ((name === "create_compliance_item" || name === "update_compliance_status") && !scopes.includes("write")) return rpcErr(id, `Tool '${name}' requires a write-scoped API key`);
      if (name === "list_departments") return rpc(id, departments);
      if (name === "get_overdue_items") return rpc(id, { items: items.filter((i) => i.due_date < "2026-12-01").map((i) => ({ ...i, days_overdue: 3, estimated_penalty: 150 })) });
      if (name === "get_penalty_estimate") return rpc(id, { type: a.compliance_type, daysLate: a.days_late, estimatedPenalty: 50 * Number(a.days_late), rateLabel: "Rs 50/day", disclaimer: "Estimate only." });
      if (name === "create_compliance_item") {
        for (const r of ["title", "compliance_type", "department_id", "due_date"]) if (!a[r]) return rpcErr(id, `${r} is required`);
        if (!departments.some((d) => d.id === a.department_id)) return rpcErr(id, `department_id ${a.department_id} does not belong to this organisation`);
        const row = { id: `C${++n}`, title: a.title, status: "pending" }; items.push({ ...row, ...a, compliance_type: a.compliance_type }); changes.push({ tool: name, row }); return rpc(id, row);
      }
      if (name === "update_compliance_status") {
        const it = items.find((i) => i.id === a.id); if (!it) return rpcErr(id, "Row not found"); const old = it.status; it.status = a.status; changes.push({ tool: name, id: a.id, old, status: a.status }); return rpc(id, { id: it.id, title: it.title, status: it.status });
      }
      return rpcErr(id, `Unknown tool: ${name}`);
    }
    if (method === "GET" && p.startsWith("/api/v1/")) {
      const rest = p.slice("/api/v1".length);
      if (rest === "/compliance") return reply(200, { items, total: items.length, page: 1 });
      if (rest === "/compliance/stats") return reply(200, { total: items.length, overdue: 0, completed: 0, due_this_week: 1, by_department: [] });
      let m;
      if ((m = /^\/compliance\/([^/]+)$/.exec(rest))) { const it = items.find((i) => i.id === m[1]); return it ? reply(200, it) : reply(404, { error: "Not found" }); }
      if ((m = /^\/tasks\/([^/]+)\/status$/.exec(rest))) return m[1] === "T1" ? reply(200, { id: "T1", status: "in_progress" }) : reply(404, { error: "Not found" });
      if (/^\/construction\/(boq|site-diary|labour-roster)$/.test(rest) && !u.searchParams.get("projectId")) return reply(400, { error: "projectId is required" });
      if (/^\/construction\/kpi-entries$/.test(rest) && !u.searchParams.get("kpiDefinitionId")) return reply(400, { error: "kpiDefinitionId is required" });
      if (/^\/pms\/meetings$/.test(rest) && !u.searchParams.get("projectId")) return reply(400, { error: "projectId is required" });
      if (/\/(\{|%7B)/.test(p)) return reply(404, { error: "Not found" }); // an address that still has braces in it
      return reply(200, { items: [{ id: "X1" }], note: "mock list for " + rest });
    }
    return reply(404, { error: "Not found" });
  }
  return { handle, log, items, changes };
}
