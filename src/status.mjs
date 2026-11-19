// THE OFF-SWITCH OF THE HUB. One small status file (dist/status.json) that the Hub page and every product gateway read.
//   controls/hub-controls.json   what the owner sets:  hub_mode on | read_only | off ;  per product: status override (for example Off) and switched-off functions
//   dist/status.json             what the build writes from the manifests and the controls
// Rules (fail safe): a hub that is off refuses everything; read_only refuses every function that changes something; a product that is Off refuses everything of that product;
// a status file that cannot be read, or a product that is not in it, refuses every change (reading still works for a known product).
export const MODES = ["on", "read_only", "off"];
export const STATUSES = ["Live", "Testing", "Off"];

export function normalizeControls(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const asked = String(r.hub_mode ?? "on").trim().toLowerCase().replace("-", "_");
  const overrides = {};
  for (const [code, o] of Object.entries(r.product_overrides ?? {})) {
    overrides[code] = { ...(o?.status !== undefined ? { status: STATUSES.includes(o.status) ? o.status : "Off" } : {}), disabled_actions: Array.isArray(o?.disabled_actions) ? [...new Set(o.disabled_actions.map(String))].sort() : [] }; // an override that cannot be read means Off
  }
  return { hub_mode: MODES.includes(asked) ? asked : "off", hub_mode_was_unreadable: !MODES.includes(asked), product_overrides: overrides };
}

export function computeStatus(manifests, controlsRaw) {
  const c = normalizeControls(controlsRaw);
  const products = {};
  for (const m of manifests) {
    const o = c.product_overrides[m.code] ?? { disabled_actions: [] };
    const declared = m.status;
    const effective = c.hub_mode === "off" ? "Off" : o.status ?? declared;
    const mode = effective === "Off" ? "off" : c.hub_mode === "read_only" ? "read_only" : "on";
    const known = new Set(m.actions.map((a) => a.id));
    // a product whose own code names its steps differently (Moneypenny: getBalance; Monopoly: proposals.create:reward.award) is told BOTH names, so a switched-off step stops there too
    const opOf = new Map(m.actions.filter((a) => a.where?.api?.operation_id).map((a) => [a.id, a.where.api.operation_id]));
    const off = o.disabled_actions.filter((id) => known.has(id));
    products[m.code] = {
      name: m.name, declared_status: declared, status: effective, mode,
      reads_allowed: mode !== "off", writes_allowed: mode === "on",
      disabled_actions: [...new Set([...off, ...off.map((id) => opOf.get(id)).filter(Boolean)])].sort(),
      reason: c.hub_mode === "off" ? "The whole Hub is switched off." : effective === "Off" ? (o.status === "Off" ? "The owner switched this product off." : "The product's manifest says Off.") : mode === "read_only" ? "The Hub is read-only: nothing can be changed." : null,
    };
    // the product's own gateway looks itself up by its own short code: list it there too, so a product switched off here is really switched off there
    const alias = m.api?.status_code; if (alias && alias !== m.code && !products[alias]) products[alias] = { ...products[m.code], alias_of: m.code };
  }
  return {
    schema_version: 1,
    hub: { mode: c.hub_mode, ...(c.hub_mode_was_unreadable ? { note: "The hub_mode could not be read, so the Hub is treated as off." } : {}), message: c.hub_mode === "on" ? "The Hub is on." : c.hub_mode === "read_only" ? "The Hub is read-only: looking works, every change is refused." : "The Hub is switched off: every function is refused." },
    products,
  };
}

/** What a gateway asks before it carries out a function. `status` is the parsed status.json (or null when it could not be read). */
export function decideAction(status, { product, action, kind }) {
  // Whatever goes wrong while reading a status file (a missing field, a strange value), the answer is the fail-safe one, never a crash and never "allowed".
  try { return decide(status, { product, action, kind }); }
  catch { return decide(null, { product, action, kind }); }
}

function decide(status, { product, action, kind }) {
  const refuse = (code, message) => ({ allowed: false, code, message });
  // Only the ids the caller itself uses are printed, cleaned and cut short. Nothing that the status file says about itself (a product name) is printed: it reaches an AI (audit G2).
  const shown = (id) => String(id ?? "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60);
  const isWrite = kind !== "read";
  if (!status || status.schema_version !== 1 || !status.hub || !status.products) return isWrite ? refuse("hub_status_unreadable", "The Hub's status file could not be read, so every change is refused until it can. Nothing was done. Tell the organizer to use the product's own console.") : { allowed: true, code: null, message: "Reading is allowed, but the Hub's status file could not be read." };
  if (!MODES.includes(status.hub.mode)) return refuse("hub_off", "The Hub's status says a mode nobody can read, so it counts as switched off. Nothing was done. Do not retry; tell the organizer to use the product's own console.");
  if (status.hub.mode === "off") return refuse("hub_off", "The Hub is switched off. Nothing was done. Do not retry; tell the organizer to use the product's own console.");
  const p = status.products[product];
  if (!p) return refuse("product_not_registered", `The product '${shown(product)}' is not registered in the Hub. Nothing was done.`);
  if (!STATUSES.includes(p.status) || !MODES.includes(p.mode) || !Array.isArray(p.disabled_actions)) return refuse("product_off", `The Hub's status for '${product}' cannot be read, so it counts as switched off. Nothing was done. Do not retry.`);
  if (p.status === "Off" || p.mode === "off") return refuse("product_off", `${shown(product)} is switched off in the Hub. Nothing was done. Do not retry; tell the organizer to use the product's own console.`);
  if (p.disabled_actions.includes(action)) return refuse("action_off", `The step '${shown(action)}' of ${shown(product)} is switched off in the Hub. Nothing was done. Do not retry.`);
  if (isWrite && (status.hub.mode === "read_only" || p.mode === "read_only" || p.writes_allowed === false)) return refuse("hub_read_only", "The Hub is read-only: looking works, every change is refused. Nothing was done. Do not retry.");
  return { allowed: true, code: null, message: p.status === "Testing" ? `${shown(product)} is in testing.` : "Allowed." };
}

/** For a gateway: fetch the status file. Returns null when it cannot be read (then decideAction fails safe). */
export async function loadStatus(url, fetchImpl = fetch, timeoutMs = 3000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
  try { const r = await fetchImpl(url, { signal: ac.signal, headers: { accept: "application/json" } }); if (!r.ok) return null; return await r.json(); } catch { return null; } finally { clearTimeout(t); }
}
