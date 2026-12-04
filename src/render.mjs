// RENDERING: everything the Hub publishes is plain static text built from the manifests: no script, no tracking, no stored data.
import { esc, screenSvg } from "./screen.mjs";

const CSS = "body{font:17px/1.55 system-ui,sans-serif;margin:0;background:#f6f7f9;color:#14181f}main{max-width:52rem;margin:0 auto;padding:1.2rem 16px 4rem}h1{font-size:1.5rem;margin:.2rem 0 .6rem}h2{font-size:1.2rem;margin:1.6rem 0 .5rem}h3{font-size:1rem;margin:1rem 0 .3rem}a{color:#0b57d0}.card{background:#fff;border:1px solid #cfd5df;border-radius:12px;padding:1rem 1.1rem;margin:1rem 0}.off{background:#fdeceb;border-color:#e39a95}.testing{background:#fff7e0;border-color:#e3c774}.badge{display:inline-block;font-size:.8rem;font-weight:700;border-radius:999px;padding:.1rem .6rem;border:1px solid #14181f}.Live{background:#e9f7ee;border-color:#2a8a4a}.Testing{background:#fff7e0;border-color:#a37a00}.Off{background:#fdeceb;border-color:#b3261e}.money{background:#fff0d6;border-color:#a35a00}pre{white-space:pre-wrap;word-break:break-word;background:#f0f2f6;border-radius:8px;padding:.7rem;font-size:.9rem;overflow-x:auto}code{background:#f0f2f6;border-radius:4px;padding:0 .25rem}code,td,th,summary,li,p{overflow-wrap:anywhere}table{display:block;overflow-x:auto;max-width:100%}details{border-top:1px solid #cfd5df;padding:.5rem 0}summary{cursor:pointer;font-weight:600}small,.muted{color:#4a5360}img{max-width:100%}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cfd5df;padding:.3rem .5rem;text-align:left;vertical-align:top;font-size:.92rem}@media (prefers-color-scheme:dark){body{background:#12151a;color:#e9ecf1}.card{background:#1b2028;border-color:#3a4252}.off{background:#2d1a19}.testing{background:#2c2614}pre,code{background:#262c37}a{color:#8ab4f8}.Live{background:#14281c}.Testing{background:#2c2614}.Off{background:#2d1a19}.money{background:#33260f}td,th,details{border-color:#3a4252}small,.muted{color:#a9b2c0}}";

export const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${body}</main></body></html>\n`;
const badge = (s) => `<span class="badge ${esc(s)}">${esc(s)}</span>`;
/** The MCP destructiveHint: true when the step moves money or credit OR the product has no undo for it (audit round 3, R1). */
export const isDestructive = (a) => a.money === "moves_money_or_credit" || a.irreversible === true;
const counts = (m) => ({ read: m.actions.filter((a) => a.read_write === "read").length, write: m.actions.filter((a) => a.read_write === "write").length, money: m.actions.filter((a) => a.money !== "none").length });
const li = (xs) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
const ol = (xs) => `<ol>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`;
/** When a product's manifest says api.deployed is false, every tool and operation says so FIRST (round-4 audit F2): a client that reads only openapi.json or mcp-tools.json must not see a working-looking tool. */
export const NOT_DEPLOYED = "NOT DEPLOYED. ";
const deployedFirst = (m, text) => (m.api?.deployed === false ? NOT_DEPLOYED + text : text);
export const isLink = (m) => m.api?.auth === "link_token";
export const isSigned = (m) => m.api?.auth === "signed_hmac";
export const authKind = (m) => (isLink(m) ? "link_token" : isSigned(m) ? "signed_hmac" : "bearer_key");
export const toolName = (m, a) => `${m.code}_${a.id}`;
/** Said first, in every file an AI reads, for every step that involves money or credit. */
export const MONEY_SENTENCE = "Moves money or credit: you only ask; a person approves on a page. Never do it alone.";
const moneyFirst = (a, text) => (a.money === "none" ? text : `${MONEY_SENTENCE} ${text}`);

export function hubPage(items, status, { title = "API Hub", planned = [], suite = false } = {}) {
  const hubNote = status.hub.mode === "on" ? "" : `<div class="card off"><strong>${esc(status.hub.message)}</strong></div>`;
  const cards = items.map(({ m, st }) => {
    const c = counts(m);
    const cls = st.status === "Off" ? "card off" : st.status === "Testing" ? "card testing" : "card";
    return `<section class="${cls}" id="${esc(m.code)}"><h2 style="margin-top:0">${esc(m.name)} ${badge(st.status)}</h2>
<p>${esc(m.summary)}</p>
${st.status === "Off" ? `<p><strong>Off.</strong> ${esc(st.reason ?? "")} An AI that tries gets a clear refusal and nothing happens.</p>` : st.status === "Testing" ? `<p class="muted">Testing: it is built and checked, but it is not open to the public yet.</p>` : ""}
<p class="muted">Owner: ${esc(st.owner ?? "not set")}. Live version: ${st.live_version ? `${esc(st.live_version)} (${esc(st.live_date)})` : "none: not live"}.</p>
<p class="muted">${c.read} things it can look at, ${c.write} things it can change${c.money ? `, ${c.money} that involve money (a person always approves those)` : ""}.</p>
<p><a href="products/${esc(m.code)}.html">See everything an AI can do with ${esc(m.name)}</a></p></section>`;
  }).join("\n");
  const body = `<h1>${esc(title)}</h1>
<p>One place where each product shows what an AI assistant may do with it, in plain words. Every function has an instruction card, and every answer gives the AI a screen to show you with numbered choices.</p>
${hubNote}
<h2>Products</h2>
${suite ? `<p><a href="suite-wiring.html"><strong>Suite wiring</strong></a>: who calls whom across Moneypenny, IT Services, Monopoly, Partner Circle and the games, the contract and status of each link, and the safeguards every member must meet (machine file: <a href="suite-wiring.json"><code>suite-wiring.json</code></a>).</p>` : ""}
${cards}
${plannedCards(planned)}
<h2 id="connect">Connect your AI</h2>
<div class="card"><ol>
<li>Pick the product above and open its page. Read what its AI may and may not do.</li>
<li>Give your AI assistant this address and ask it to read it first: <a href="llms.txt"><code>llms.txt</code></a>. Tools that read an OpenAPI file can use <a href="openapi.json"><code>openapi.json</code></a>; tools that connect through MCP can use <a href="mcp-tools.json"><code>mcp-tools.json</code></a>.</li>
<li>Give the AI only the <strong>safer, limited key</strong> the product offers, never your own full key. The AI asks you before it changes anything, and a person approves anything that involves money.</li>
<li>The AI shows you each screen as written and you reply with a number. The Hub's own status is shown in <a href="status.json"><code>status.json</code></a>. A product's gateway that reads this file stops within about half a minute of the owner publishing a change; a product whose gateway does not read it yet must be switched off with its own switch. Each product page says which.</li>
</ol></div>
<p class="muted">Nothing here stores your data. This page is built from small manifest files, one for each product.</p>`;
  return page(title, body);
}

const stepHtml = (s) => `<li>${esc(s.step)}${s.example_call ? `<pre>${esc(`${s.example_call.method} ${s.example_call.path}\n${s.example_call.headers.join("\n")}${s.example_call.body ? "\n\n" + JSON.stringify(s.example_call.body, null, 2) : ""}`)}</pre>` : ""}${s.example_answer ? `<pre>${esc(JSON.stringify({ ...s.example_answer, screen_text: undefined }, null, 2))}</pre>${s.example_answer.shape_only ? '<p class="muted"><small>Shape only: this shows the form of the answer. The real values, and the screen, depend on the game.</small></p>' : ""}` : ""}</li>`;

export function actionHtml(m, a, off) {
  const c = a.card;
  const tags = `${off ? '<span class="badge Off">Off</span> ' : ""}${a.read_write === "read" ? '<span class="badge">read only</span>' : '<span class="badge">changes something</span>'} ${a.money !== "none" ? `<span class="badge money">${a.money === "asks_for_payment" ? "payment: a person pays" : "money: a person approves"}</span>` : ""}`;
  return `<details id="${esc(a.id)}"><summary>${esc(a.title)} <small>(${esc(a.id)})</small> ${tags}</summary>${off ? '<p><strong>Off.</strong> The AI is refused this step.</p>' : ""}
<h3>What it does</h3><p>${esc(c.what)}</p>
<h3>Why use it</h3><p>${esc(c.why)}</p>
<h3>When to use it</h3><p>${esc(c.when)}</p>
<h3>When NOT to use it</h3>${li(c.when_not)}
<h3>Where</h3><p><code>${esc(a.where.api.method)} ${esc(a.where.api.path)}</code><br>Roles: ${esc(a.where.roles.join(", "))}.<br>Keys: ${a.where.key_levels.map((k) => `<code>${esc(k.prefix)}</code> ${k.may === "do" ? "may do it" : k.may === "ask_only" ? "may only ask (a person approves)" : "may not"}`).join("; ")}.</p>
<h3>How, step by step</h3><ol>${c.how.map(stepHtml).join("")}</ol>
<h3>What you can do</h3>${li(c.can)}
<h3>What you must never do</h3>${li(c.must_never)}
<h3>What to say</h3>${li(c.say)}
<h3>What to show</h3><p>${esc(c.show)}</p>
<pre>${esc(a.screen.text)}</pre><p><small>The same screen as a picture: <a href="../screens/${esc(m.code)}/${esc(a.id)}.svg">picture</a>. ${esc(a.screen.page.how)}</small></p>
<h3>If something goes wrong</h3><table><tr><th>Answer</th><th>What to do</th></tr>${c.if_wrong.map((w) => `<tr><td><code>${esc(w.code)}</code></td><td>${esc(w.do)}</td></tr>`).join("")}</table>
<h3>Next</h3><p>${c.next.length ? c.next.map((n) => `<a href="#${esc(n)}">${esc(n)}</a>`).join(", ") : "Nothing: this is a last step."}</p></details>`;
}

export function productPage(m, st) {
  const off = st.status === "Off";
  const body = `<p><a href="../index.html">&larr; All products</a></p>
<h1>${esc(m.name)} ${badge(st.status)}</h1>
<p>${esc(m.summary)}</p>
<p class="muted">Owner: ${esc(st.owner ?? "not set")}. Live version: ${st.live_version ? `${esc(st.live_version)} (${esc(st.live_date)})` : "none: not live"}.</p>
${off ? `<div class="card off"><strong>Off.</strong> ${esc(st.reason ?? "")} Every function below refuses.</div>` : st.status === "Testing" ? `<div class="card testing">Testing: built and checked, not open to the public yet.</div>` : ""}
<h2>Where its API lives</h2><p>${esc(m.api.where)}</p><p class="muted">${m.api.origin ? `Address: <code>${esc(m.api.origin)}${esc(m.api.base_path)}</code>` : `Not deployed yet. Paths start with <code>${esc(m.api.base_path)}</code>.`}</p>
<h2>${isLink(m) ? "Links (the credential is the link itself)" : "Keys"}</h2>${isLink(m) ? `<p class="muted">The person makes the link on their own page and pastes it to the AI. The long text at the end of the link is the credential: it goes in the address exactly as pasted, and nowhere else. Never show it, save it or send it anywhere.</p>` : ""}<table><tr><th>${isLink(m) ? "Link" : "Key"}</th><th>Level</th><th>Who</th><th>How to get it</th></tr>${m.keys.map((k) => `<tr><td><code>${esc(k.prefix)}</code> ${esc(k.name)}</td><td>${esc(k.level)}</td><td>${esc(k.who)}</td><td>${esc(k.how_to_get)}</td></tr>`).join("")}</table>
<h2>Limits</h2><p>${m.limits.per_key_per_minute} calls a minute for each ${isLink(m) ? "link" : "key"}${m.limits.writes_per_key_per_minute ? `, ${m.limits.writes_per_key_per_minute} of them may change something` : ""}${m.limits.per_address_per_minute ? `, ${m.limits.per_address_per_minute} a minute for each network address` : ""}. A request may be at most ${m.limits.max_body_bytes} characters.</p>
<h2>Off-switch</h2><p>${esc(m.off_switch.how)}</p>
${m.do_not?.length ? `<h2>Rules for every function</h2>${li(m.do_not)}` : ""}
${m.facts?.length ? `<h2>What the product's own code proves</h2>${m.facts.map((f) => `<div class="card"><p><strong>${esc(f.line)}</strong></p><p class="muted"><small>${esc(f.limits)}</small></p><p class="muted"><small>Read in: ${f.evidence.map((e) => `<code>${esc(e.repo)}/${esc(e.file)}</code>`).filter((x, i, a) => a.indexOf(x) === i).join(", ")} (commit ${esc(f.evidence[0].commit)}).</small></p></div>`).join("")}` : ""}
<h2>Every function (${m.actions.length})</h2><p class="muted">Open one to read its whole instruction card.</p>
${m.actions.map((a) => actionHtml(m, a, off || st.disabled_actions.includes(a.id))).join("\n")}`;
  return page(`${m.name} - API Hub`, body);
}

export function llmsTxt(items, status, planned = [], { suite = false } = {}) {
  const out = ["# API Hub", "", "Fast path for an AI assistant: the product pages are long and many tools cut a long page off. Read mcp-tools.json (every function with its full Instruction Card, one tool each, named <product>_<function>) or openapi.json instead, and read the whole card of the function you need before you call anything. Never skip a card because the page seemed short.", "", "One place where each product shows what an AI assistant may do with it. Read a product's page before you use it. Show the person every screen exactly as written and offer only its numbered choices. Never ask for a full key; ask for the limited key the product offers. Never move money alone: a person approves money steps.", "How to send a key: only in the header Authorization: Bearer <key>. Never put a key in an address or a message. A product marked 'link' uses no key: the link the person pasted is the credential, and it goes in the address exactly as pasted, never anywhere else.", "", `Hub status: ${status.hub.message}`, ""];
  for (const { m, st } of items) {
    out.push(`## ${m.name} [${st.status}]`, m.summary, "");
    if (st.status === "Off") { out.push(`OFF: ${st.reason ?? ""} Every function refuses. Do not try.`, ""); continue; }
    for (const f of m.facts ?? []) out.push(`You may say (proven in the product's own code, see its page): ${f.line}`, "");
    out.push(`Page: products/${m.code}.html`, `API: ${m.api.origin ? m.api.origin + m.api.base_path : m.api.base_path + " (not deployed yet)"}`);
    if (isSigned(m)) out.push("Credential: a key whose every call is SIGNED by the person's signing helper (headers x-mnp-key, x-mnp-timestamp, x-mnp-nonce, x-mnp-signature). You never hold the secret. Hold a READ key only; steps marked ask-only are written for a person to make with the person's own key.");
    if (isLink(m)) out.push("Credential: the person's own link (the text after /ai/ in it). Put it in the address as pasted. Never show it, save it or send it anywhere else.");
    out.push("Functions:");
    for (const a of m.actions) { if (st.disabled_actions.includes(a.id)) continue; out.push(`- ${a.id} (${a.read_write}${a.money !== "none" ? ", money: a person approves" : ""}): ${a.card.what}`); }
    if (st.disabled_actions.length) out.push(`Switched off in the Hub (do not try): ${st.disabled_actions.join(", ")}`);
    out.push("");
  }
  if (planned.length) { out.push("## Planned: no API yet (nothing to call)", ""); for (const e of planned) out.push(`- ${e.name} [${e.status}]: ${e.summary} Page: planned/${e.code}.html. Do not try to call it.`); out.push(""); }
  out.push("Files: openapi.json, mcp-tools.json, status.json");
  return out.join("\n") + "\n";
}

const toSchema = (s) => {
  if (Array.isArray(s)) return s.map(toSchema);
  if (!s || typeof s !== "object") return s;
  const o = {}; for (const [k, v] of Object.entries(s)) { if (k === "ask" || k === "free_text" || k === "no_links") continue; o[k] = toSchema(v); }
  if (s.ask && !o.description) o.description = s.ask;
  return o;
};

export function openapi(items, status, hubVersion) {
  if (typeof hubVersion !== "string" || !hubVersion) throw new Error("openapi needs the Hub version (from version.json)");
  const paths = {};
  for (const { m, st } of items) {
    if (st.status === "Off") continue;
    for (const a of m.actions) {
      if (st.disabled_actions.includes(a.id)) continue;
      const get = a.where.api.method === "GET";
      const schema = toSchema(a.inputs);
      const link = isLink(m); const pathNames = [...a.where.api.path.matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
      const pathParams = pathNames.map((n) => ({ name: n, in: "path", required: true, schema: n === "token" ? { type: "string" } : (schema.properties?.[n] ?? { type: "string" }), ...(n === "token" ? { description: "The long text at the end of the link the person pasted (after /ai/). It is the credential: never show it, save it or send it anywhere else." } : {}) }));
      const rest = Object.fromEntries(Object.entries(schema.properties ?? {}).filter(([n]) => !pathNames.includes(n)));
      const restSchema = { ...schema, properties: rest, ...(schema.required ? { required: schema.required.filter((n) => !pathNames.includes(n)) } : {}) };
      const op = {
        operationId: toolName(m, a), summary: moneyFirst(a, a.title), description: deployedFirst(m, moneyFirst(a, `${a.card.what}\n\nWhy: ${a.card.why}\nWhen: ${a.card.when}`)), "x-hub-deployed": m.api.deployed === true, tags: [m.code],
        servers: [{ url: m.api.origin ?? "https://not-deployed.invalid" }],
        security: link ? [] : isSigned(m) ? [{ signed_hmac: [] }] : [{ bearer: [] }],
        "x-read-write": a.read_write, "x-irreversible": a.irreversible === true, "x-money": a.money, "x-money-needs-person": a.money_needs_person, "x-product-status": st.status,
        "x-instruction-card": a.card, "x-screen": { text: a.screen.text, choices: a.screen.choices },
        ...(get ? { parameters: [...pathParams, ...Object.entries(rest).map(([name, s]) => ({ name, in: "query", required: (restSchema.required ?? []).includes(name), schema: s }))] } : { ...(pathParams.length ? { parameters: pathParams } : {}), requestBody: { required: (restSchema.required ?? []).length > 0, content: { "application/json": { schema: restSchema } } } }),
        responses: link ? { 200: { description: "The step worked. The answer is the product's own JSON (or the format asked for). Show the person the screen written in the instruction card." }, 201: { description: "The edit or the draft was recorded (see the instruction card)." }, 403: { description: "This link may not do that." }, 410: { description: "The link has expired or was revoked: ask the person for a new one." }, 429: { description: "Too many calls: wait a minute." } } : { 200: { description: "The step worked. The answer carries screen, card, next_cards and allowed_next_actions." }, 409: { description: "A person must confirm or approve (confirmation_required / approval_required), or the game is in the wrong state." }, 503: { description: "The Hub or the product is switched off, or read-only." } },
      };
      // Two functions can share one address and method (the product's MCP-only tools, or a list and a describe call on one path). OpenAPI allows one operation there, so the first keeps the slot and the others are listed
      // WHOLE under it as x-also-on-this-path: no function is dropped quietly.
      const slot = (paths[a.where.api.path] ??= {}); const verb = a.where.api.method.toLowerCase();
      if (slot[verb]) (slot[verb]["x-also-on-this-path"] ??= []).push(op); else slot[verb] = op;
    }
  }
  return { openapi: "3.1.0", info: { title: "API Hub", version: hubVersion, description: "Every product's AI functions in one file, built from the manifests. Products that are Off are not listed." },
    components: { securitySchemes: { signed_hmac: { type: "apiKey", in: "header", name: "x-mnp-key", description: "Signed calls (Moneypenny): the key id goes in x-mnp-key and every call also carries x-mnp-timestamp, x-mnp-nonce and x-mnp-signature (an HMAC of the call made with the key's secret). An AI never holds the secret: a signing helper that the person runs signs for it." }, bearer: { type: "http", scheme: "bearer", description: "A key of a product that uses keys (Tambola): send it only in the Authorization header. The link products (DPDP, PROJEXA) use the person's own long link in the address instead and send nothing in a header." } } },
    paths, "x-hub-status": { mode: status.hub.mode, products: Object.fromEntries(Object.entries(status.products).map(([k, v]) => [k, v.status])) } };
}

export function mcpTools(items, status) {
  const tools = [];
  for (const { m, st } of items) {
    if (st.status === "Off") continue;
    for (const a of m.actions) {
      if (st.disabled_actions.includes(a.id)) continue;
      tools.push({
        name: toolName(m, a), title: a.title,
        description: deployedFirst(m, moneyFirst(a, `${a.card.what} Use when: ${a.card.when} Never: ${a.card.must_never[0]}`)),
        inputSchema: { ...toSchema(a.inputs), additionalProperties: false },
        annotations: { readOnlyHint: a.read_write === "read", destructiveHint: isDestructive(a), idempotentHint: a.read_write === "read", openWorldHint: false },
        "x-hub": { product: m.code, auth: authKind(m), action: a.id, method: a.where.api.method, path: a.where.api.path, money: a.money, money_needs_person: a.money_needs_person, product_status: st.status, deployed: m.api.deployed === true },
      });
    }
  }
  return { schema_version: 1, note: "An MCP-style tool list built from the manifests. Products that are Off are not listed. A tool call goes to the product's own API (x-hub.path); money steps only ask: a person approves.", hub_mode: status.hub.mode, tools };
}

export const exampleSvg = (a) => screenSvg(a.screen.text);

// ---- planned entries: a product with no API yet (src/planned.mjs). Plain static text, no functions.
export function plannedCards(planned) {
  if (!planned?.length) return "";
  return "<h2>Planned: no API yet</h2>" + planned.map((e) => `<section class="card testing" id="${esc(e.code)}"><h2 style="margin-top:0">${esc(e.name)} ${badge(e.status)}</h2>
<p>${esc(e.summary)}</p><p><strong>Nothing can be called yet.</strong> This product has no functions here.</p>
<p><a href="planned/${esc(e.code)}.html">What exists and what has to happen first</a></p></section>`).join("");
}
export function plannedPage(e) {
  const body = `<p><a href="../index.html">&larr; All products</a></p>
<h1>${esc(e.name)} ${badge(e.status)}</h1><p>${esc(e.summary)}</p>
<div class="card off"><strong>There is no API for an AI yet. Nothing can be called, and this page lists no functions on purpose.</strong></div>
<h2>What exists today</h2><p>${esc(e.what_exists)}</p>
<h2>Why an AI has nothing to call</h2><p>${esc(e.no_api_because)}</p>
<h2>What has to be true before it gets functions</h2>${ol(e.before_it_can_have_functions)}
${(e.facts ?? []).length ? "<h2>What the Hub checked in the product's own code</h2>" + li(e.facts.map((f) => f.line + " (" + f.limits + ")")) : ""}
<p class="muted">Checked on ${esc(e.checked.on)} in ${esc(e.checked.repo)} at commit ${esc(e.checked.commit)}: ${esc(e.checked.what)}</p>`;
  return page(e.name, body);
}
