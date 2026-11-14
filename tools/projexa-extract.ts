// READ-ONLY EXTRACTOR for the PROJEXA AI work link. Run by tools/convert-projexa.mjs with bun:  bun tools/projexa-extract.ts <folder of the compliance-tracker repo>
// The PROJEXA link service is written in TypeScript that node cannot load, so this small file IMPORTS the product's own definition (api-definition.ts, mcp.ts, the generated function registry and
// the shared limits) and prints what the converter needs as plain JSON. It changes nothing in the product folder, calls no service and reads no secret.
const dir = process.argv[2]
if (!dir) { console.error("usage: bun projexa-extract.ts <compliance-tracker folder>"); process.exit(2) }
const base = `file:///${dir.replace(/\\/g, "/").replace(/^\/+/, "")}/supabase/functions`
const def = await import(`${base}/ai-work-link/api-definition.ts`)
const mcp = await import(`${base}/ai-work-link/mcp.ts`)
const core = await import(`${base}/_shared/ai-link/core.ts`)
const risk = await import(`${base}/ai-work-link/risk.ts`)
const out = {
  api_version: def.API_VERSION,
  product: def.PRODUCT,
  tools: mcp.toolList(),
  endpoints: def.ENDPOINTS.filter((e: { id: string }) => !e.id.startsWith("project_")).map((e: { id: string; methods: string[]; path: string; summary: string }) => ({ id: e.id, methods: e.methods, path: e.path, summary: e.summary })),
  errors: def.ERRORS,
  limits: core.LIMITS,
  kinds: def.KIND_NAMES,
  suggestion_kinds: def.SUGGESTION_KINDS,
  delete_id_re: risk.DELETE_ID_RE.source,
  mcp_instructions: def.MCP_INSTRUCTIONS,
  examples: def.EXAMPLE_PARAMS,
  functions: def.LINK_FUNCTIONS.map((f: Record<string, unknown>) => ({
    id: f.function_id, label: f.label, module: f.module, kind: f.kind, link_level: f.link_level, money_sensitive: f.money_sensitive, min_role_rank: f.min_role_rank,
    declared_params: f.declared_params, required: (f.required_params as Array<{ name: string }>).map((r) => r.name),
  })),
}
console.log(JSON.stringify(out))
