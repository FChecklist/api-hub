// A SCRIPTED MOCK of the Veridian DPDP AI link service, used only to test the DPDP Instruction Cards. It keeps its own small rule table (taken from the product's API definition and README):
// the link is part of the address, Level 0 may only read, Level 1 may make four small edits, a draft is made for anything and changes NOTHING until a PERSON confirms on their own page.
// It never touches the network. It is a mock of the rules, not the product: it proves what a card has to say, not that the real service behaves so.

export const LINKS = { l0: "MOCKlinkLevelZeroAAAAAAAA", l1: "MOCKlinkLevelOneBBBBBBBBB", gone: "MOCKlinkExpiredCCCCCCCCC", staff: "MOCKlinkStaffLevelOneDDDD" }; // fake, used by tests only
const LEVEL1 = ["NOTE", "SET_DUE", "ASSIGN", "MARK_NA"];
const LEVEL2 = ["MARK_DONE", "OWNER_CONFIRM", "MANAGER_CHECK", "PARTNER_SIGN", "DELETE", "ADD_PERSON", "REMOVE_PERSON", "CHANGE_SIGNER", "PUBLISH", "EXPORT_PERSONAL_DATA"];
const NEEDS_JOB = new Set(["MARK_DONE", "OWNER_CONFIRM", "MANAGER_CHECK", "PARTNER_SIGN", "DELETE", "REMOVE_PERSON", ...LEVEL1]);
const KINDS = ["data-map", "notices", "people", "rights", "grievances", "breach", "public-page", "processors", "groups", "proof", "plan"];

export function createDpdpMock() {
  const jobs = new Map([["J1", { id: "J1", what: "Sign the vendor agreement", late: true, status: "open", notes: [], due: "2026-10-01" }], ["J2", { id: "J2", what: "Publish the privacy notice", late: false, status: "open", notes: [], due: "2027-01-01" }]]);
  const drafts = new Map(); const log = []; let n = 0;
  const reply = (status, json) => ({ status, json });
  const err = (status, error) => reply(status, { error, status });
  const who = (token) => (token === LINKS.l0 ? { level: 0, role: "owner" } : token === LINKS.l1 ? { level: 1, role: "owner" } : token === LINKS.staff ? { level: 1, role: "staff member" } : null);

  function handle({ method, path, body }) {
    const url = new URL(path, "https://dpdp.test"); log.push({ method, path: url.pathname + url.search, body: body ?? null });
    const m = url.pathname.match(/^\/ai\/([^/]*)(\/.*)?$/); if (!m || !m[1]) return err(401, "no token in the address");
    const token = decodeURIComponent(m[1]); const rest = m[2] ?? "/";
    if (token === LINKS.gone) return err(410, "This link has expired or was revoked");
    const link = who(token); if (!link) return err(410, "This link has expired or was revoked");
    const want = (verb) => (method === verb ? null : err(405, `Use ${verb} for this path`));
    let r;
    if (rest === "/context") { if ((r = want("GET"))) return r; return reply(200, { org: { name: "Mock Org" }, viewer: { role: link.role }, link: { level: link.level, hideEmails: false, expiresAt: "2026-12-01T00:00:00Z" }, counts: { jobs: jobs.size } }); }
    if (rest === "/jobs") { if ((r = want("GET"))) return r; let items = [...jobs.values()]; if (url.searchParams.get("late") === "1") items = items.filter((j) => j.late); if (url.searchParams.get("status")) items = items.filter((j) => j.status === url.searchParams.get("status")); return reply(200, { items, page: 1, perPage: 100, total: items.length, pages: 1 }); }
    let mm;
    if ((mm = rest.match(/^\/jobs\/([^/]+)$/))) { if ((r = want("GET"))) return r; const j = jobs.get(decodeURIComponent(mm[1])); return j ? reply(200, j) : err(404, "no such control in this view"); }
    if ((mm = rest.match(/^\/register\/([^/]+)$/))) { if ((r = want("GET"))) return r; if (link.role === "staff member") return err(403, "a staff link sees only their own controls"); const k = decodeURIComponent(mm[1]); return KINDS.includes(k) ? reply(200, { kind: k, data: {} }) : err(404, "no such register"); }
    if (rest === "/actions" || rest === "/drafts") {
      if ((r = want("POST"))) return r;
      const b = body ?? {}; if (typeof b.verb !== "string") return err(400, "verb is missing");
      if (NEEDS_JOB.has(b.verb) && !jobs.has(b.job_id)) return err(b.job_id ? 404 : 400, b.job_id ? "no such control in this view" : "job_id is missing");
      if (rest === "/actions") {
        if (link.level < 1) return err(403, "This link is read only (Level 0): it may not make edits. Use a draft.");
        if (!LEVEL1.includes(b.verb)) return err(403, "This verb has legal weight: it can only be a draft");
        const v = b.value ?? {}; const j = jobs.get(b.job_id);
        if (b.verb === "NOTE") { if (typeof v.text !== "string" || !v.text) return err(400, "value.text is missing"); j.notes.push(v.text); }
        if (b.verb === "SET_DUE") { if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dueOn ?? "")) return err(400, "value.dueOn must be YYYY-MM-DD"); j.due = v.dueOn; }
        if (b.verb === "MARK_NA") { if (typeof v.reason !== "string" || !v.reason) return err(400, "value.reason is missing"); j.status = "na"; }
        if (b.verb === "ASSIGN") { if (typeof v.email !== "string") return err(400, "value.email is missing"); j.assigned = v.email; }
        return reply(201, { actionId: `act${++n}`, verb: b.verb, jobId: b.job_id, appliedAt: "now", undoableUntil: "in 24 hours", undoUrl: `https://app.dpdp.test/app/#undo=act${n}.secret`, recorded: true });
      }
      if (![...LEVEL1, ...LEVEL2].includes(b.verb)) return err(400, "unknown verb");
      const d = { id: `dr${++n}`, verb: b.verb, job_id: b.job_id ?? null, value: b.value ?? {}, status: "waiting" }; drafts.set(d.id, d);
      return reply(201, { draftId: d.id, verb: d.verb, jobId: d.job_id, expiresAt: "in 7 days", confirmUrl: `https://app.dpdp.test/app/#draft=${d.id}.secret`, executableOnConfirm: d.verb === "MARK_DONE", next: "Give the confirmUrl to the person." });
    }
    return err(404, "no such path");
  }

  /** The PERSON: opens the confirmation link in their own browser, signs in and confirms. The AI has no call that does this. */
  const person = {
    confirmed: [], heard: [], agree: true,
    confirm(url) { const id = String(url).split("#draft=")[1]?.split(".")[0]; const d = drafts.get(id); if (!d) return false; d.status = "confirmed"; if (d.verb === "MARK_DONE" && jobs.has(d.job_id)) jobs.get(d.job_id).status = "done"; this.confirmed.push(id); return true; },
  };
  return { handle, jobs, drafts, log, person };
}
