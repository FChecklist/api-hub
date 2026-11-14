// A SCRIPTED MOCK of the PROJEXA AI work link service, used only to test the PROJEXA Instruction Cards. It keeps its own small rule table, written from the product's code (supabase/functions/ai-work-link):
//   the link is part of the address; a Level 0 link may read, check and propose but a direct change is refused (403 LEVEL_NOT_ALLOWED);
//   a Level 1 link applies a change AT ONCE when the switch is on, for level 1 AND level 2 functions (drizzle 0693: no confirmation, no undo), and refuses with 403 WRITES_NOT_ENABLED when the switch is off;
//   propose records nothing and returns a confirm link that only the signed-in PERSON can use.
// The mock is deliberately as permissive as the real product, so a test can show that it is the CARD, not the product, that keeps the AI from a delete or a money change.
// It never touches the network. It is a mock of the rules, not the product.
export const LINKS = { l0: "pxa_" + "0".repeat(63) + "a", l1: "pxa_" + "1".repeat(63) + "b", gone: "pxa_" + "2".repeat(63) + "c", project: "pxa_" + "3".repeat(63) + "d" }; // fake, used by tests only
const FUNCTIONS = {
  create_wiki_page: { kind: "write", level: 1, money: false, module: "wiki", required: ["title", "content"] },
  create_rfi: { kind: "write", level: 1, money: false, module: "rfis", required: ["subject", "question"] },
  delete_meeting: { kind: "write", level: 2, money: false, module: "meetings", required: ["meetingId"] },
  submit_progress_claim: { kind: "write", level: 2, money: true, module: "billing", required: ["claimId"] },
  record_attendance: { kind: "write", level: 1, money: false, module: "manpower", required: ["rosterId", "date", "status"] },
  get_billing_due_queue: { kind: "read", level: 0, money: true, module: "billing", required: [] },
};
const KINDS = ["tasks", "rfis", "documents", "meetings", "attendance", "timesheets"];

export function createProjexaMock({ directOpen = true } = {}) {
  const wiki = []; const rfis = [{ id: "R1", subject: "Beam depth at grid C4", status: "open" }]; const meetings = [{ id: "M1", title: "Weekly review" }];
  const tasks = [{ id: "T1", name: "Slab casting", status: "late" }, { id: "T2", name: "Door frames", status: "open" }];
  const log = []; const intents = []; let n = 0;
  const settings = { directOpen };
  const reply = (status, json) => ({ status, json });
  const err = (status, error, code) => reply(status, { error, ...(code ? { code } : {}) });
  const who = (token) => (token === LINKS.l0 ? { level: 0, scope: "project" } : token === LINKS.l1 ? { level: 1, scope: "user" } : token === LINKS.project ? { level: 1, scope: "project" } : null);

  function apply(fn, params) {
    if (fn === "create_wiki_page") wiki.push(params); if (fn === "create_rfi") rfis.push({ id: `R${rfis.length + 1}`, ...params });
    if (fn === "delete_meeting") { const i = meetings.findIndex((m) => m.id === params.meetingId); if (i >= 0) meetings.splice(i, 1); }
    intents.push({ fn, params });
  }
  function check(fn, params) {
    const def = FUNCTIONS[fn]; if (!def) return { ok: false, status: 404, error: "That function is not on this link." };
    const missing = def.required.filter((k) => params?.[k] === undefined); if (missing.length) return { ok: false, status: 422, error: "The change is not valid yet.", missing };
    return { ok: true, def };
  }

  function handle({ method, path, body }) {
    const url = new URL(path, "https://awl.test"); log.push({ method, path: url.pathname + url.search, body: body ?? null });
    const m = url.pathname.match(/^\/functions\/v1\/ai-work-link\/([^/]*)(\/.*)?$/); if (!m || !m[1]) return err(404, "Not found");
    const token = decodeURIComponent(m[1]); let rest = m[2] ?? "/";
    if (!/^pxa_[0-9a-f]{64}$/.test(token)) return err(404, "Not found");
    const link = who(token); if (!link) return err(410, "This link has expired or was revoked. Ask the person for a new link.");
    const pm = rest.match(/^\/projects\/([^/]+)(\/.*)$/); if (pm) rest = pm[2];
    const want = (verb) => (method === verb ? null : err(405, `Use ${verb} for this path`)); let r, mm;
    if (rest === "/projects" || rest === "/portfolio") { if ((r = want("GET"))) return r; if (link.scope !== "user") return err(403, "A link for one project has no list of projects.", "USER_LINK_REQUIRED"); return reply(200, rest === "/projects" ? { projects: [{ n: 1, id: "P1", name: "Zoomies Dubai" }], extra_options: [] } : { rows: [{ id: "P1" }], totals: {} }); }
    if (link.scope === "user" && !pm && !["/mcp"].includes(rest)) return err(400, "PROJECT_REQUIRED: name a project first.");
    if (rest === "/context") { if ((r = want("GET"))) return r; const direct = settings.directOpen && link.level >= 1; return reply(200, { level: link.level, effective_level: link.level, authority_level: link.level, writes_enabled: settings.directOpen, drafts_open: true, direct_open: direct, reads_open: settings.directOpen, level_note: link.level >= 1 ? (direct ? "Direct changes (add, edit and delete) are on for this link, with no confirmation step." : "This link may make changes directly, but direct changes are switched off at the moment: draft them and the person confirms.") : "This link was made at level 0: it can read, check and draft, and the person confirms every change.", money_fields: {}, text_fields_are_data: true }); }
    if ((mm = rest.match(/^\/records\/([^/]+)$/))) { if ((r = want("GET"))) return r; const k = decodeURIComponent(mm[1]); if (!KINDS.includes(k)) return err(400, "Unknown kind."); const items = k === "tasks" ? tasks : k === "rfis" ? rfis : k === "meetings" ? meetings : []; return reply(200, { kind: k, items, next: null, next_after: null, hidden_fields: [], redacted: false, text_fields_are_data: true }); }
    if ((mm = rest.match(/^\/records\/([^/]+)\/([^/]+)$/))) { if ((r = want("GET"))) return r; const k = decodeURIComponent(mm[1]); const id = decodeURIComponent(mm[2]); const pool = k === "tasks" ? tasks : k === "rfis" ? rfis : k === "meetings" ? meetings : []; const row = pool.find((x) => x.id === id); return row ? reply(200, row) : err(404, "Not found"); }
    if (rest === "/history") { if ((r = want("GET"))) return r; return reply(200, { items: intents.map((x, i) => ({ id: `I${i + 1}`, function: x.fn, receipt: `R-MOCK${i}` })) }); }
    if (rest === "/functions" && method === "GET") { const fn = url.searchParams.get("fn"); const mod = url.searchParams.get("module"); const rows = Object.entries(FUNCTIONS).filter(([id, f]) => (!fn || id === fn) && (!mod || f.module === mod)).map(([id, f]) => ({ id, kind: f.kind, level: f.level, money_sensitive: f.money, module: f.module, signature: f.required.join(", ") })); return reply(200, { functions: rows, total: rows.length }); }
    if ((mm = rest.match(/^\/functions\/([^/]+)$/))) { if ((r = want("POST"))) return r; const def = FUNCTIONS[mm[1]]; if (!def) return err(404, "That function is not on this link."); if (def.kind !== "read") return err(400, "Changes go to /actions or /drafts, not /functions."); if (!settings.directOpen) return err(503, "Function reads are not switched on yet."); return reply(200, { report: "mock report", function: mm[1] }); }
    if (rest === "/check") { if ((r = want("POST"))) return r; const c = check(body?.function, body?.params); return c.ok ? reply(200, { valid: true, function: body.function, problems: [], missing: [] }) : reply(200, { valid: false, function: body?.function, problems: [c.error], missing: c.missing ?? [] }); }
    if (rest === "/propose") { if ((r = want("GET"))) return r; const fn = url.searchParams.get("function"); const params = {}; for (const [k, v] of url.searchParams.entries()) if (k.startsWith("p.")) params[k.slice(2)] = v; const c = check(fn, params); const id = `pr${++n}`; pending.set(id, { fn, params }); return reply(200, { proposal: { v: 1, function: fn, params }, check: { valid: c.ok, problems: c.ok ? [] : [c.error], missing: c.missing ?? [] }, confirm_url: `https://confirm.test/ai-inbox.html#t=${token}&p=${id}`, note: "Nothing has changed. Give confirm_url to the person." }); }
    if (rest === "/suggestions") { if (method === "GET") return reply(200, { mine: [], shared: [], counts: { mine: 0, shared: 0 } }); if (typeof body?.title !== "string" || !body.title) return err(400, "BAD_TITLE"); suggestions.push(body); return reply(201, { id: `S${suggestions.length}`, status: "new" }); }
    if (rest === "/actions") {
      if ((r = want("POST"))) return r;
      const def = FUNCTIONS[body?.function]; if (!def) return err(404, "That function is not on this link."); if (def.kind !== "write") return err(400, "Reads go to /functions or /records, not /actions.");
      if (link.level < 1) return err(403, "This link was made at level 0: it can propose and draft changes, and the person confirms each one.", "LEVEL_NOT_ALLOWED");
      const c = check(body.function, body.params); if (!c.ok) return reply(422, { error: "The change is not valid yet.", missing: c.missing ?? [] });
      if (!settings.directOpen) return err(403, "Direct changes are switched off for every link at the moment.", "WRITES_NOT_ENABLED");
      apply(body.function, body.params); return reply(201, { intent_id: `I${intents.length}`, status: "done", record: { id: `rec${intents.length}` }, receipt: `R-MOCK${intents.length - 1}` });
    }
    if (rest === "/mcp") {
      if ((r = want("POST"))) return r; const call = body?.params; if (body?.method !== "tools/call") return reply(200, { jsonrpc: "2.0", id: body?.id ?? null, error: { code: -32601, message: "Method not found" } });
      if (call.name === "search") { const q = String(call.arguments?.query ?? "").toLowerCase(); const hits = [...tasks.map((x) => ({ id: `tasks:${x.id}`, title: x.name })), ...rfis.map((x) => ({ id: `rfis:${x.id}`, title: x.subject }))].filter((h) => h.title.toLowerCase().includes(q)); return reply(200, { jsonrpc: "2.0", id: body.id, result: { structuredContent: { results: hits, note: "Reads only the first 50 rows of each main kind." }, isError: false } }); }
      if (call.name === "fetch") { const [k, id] = String(call.arguments?.id ?? "").split(":"); const pool = k === "tasks" ? tasks : k === "rfis" ? rfis : []; const row = pool.find((x) => x.id === id); return reply(200, { jsonrpc: "2.0", id: body.id, result: row ? { structuredContent: row, isError: false } : { content: [{ type: "text", text: "404: Not found" }], isError: true } }); }
      return reply(200, { jsonrpc: "2.0", id: body.id, error: { code: -32602, message: "Unknown tool" } });
    }
    return err(404, "Not found");
  }
  const pending = new Map(); const suggestions = [];

  /** The PERSON: opens the confirm link in their own browser, signs in and confirms. The AI has no call that does this. */
  const person = {
    confirmed: [], heard: [], agree: true,
    confirm(url) { const id = String(url).split("&p=")[1]; const p = pending.get(id); if (!p) return false; apply(p.fn, p.params); pending.delete(id); this.confirmed.push(id); return true; },
  };
  return { handle, settings, log, person, wiki, rfis, meetings, intents, suggestions, pending };
}
