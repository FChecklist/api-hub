// READ-ONLY EXTRACTOR for the Veridian AI OS public API (the compliance-tracker product's own /api/v1 and /api/mcp). Run by tools/convert-compliance.mjs with bun, from inside the product folder so its "@/" imports resolve:
//   bun <this file> <folder of the compliance-tracker repo>
// It IMPORTS the product's own OpenAPI generator (src/lib/openapi/generate.ts, a pure function over its zod schemas, no database, no network) and READS the text of the MCP route (src/app/api/mcp/route.ts) to lift out
// its TOOL_DEFINITIONS list and the names of its write tools. It changes nothing in the product folder, calls no service and reads no secret.
const dir = (process.argv[2] ?? "").replace(/\\/g, "/").replace(/\/+$/, "")
if (!dir) { console.error("usage: bun compliance-extract.ts <compliance-tracker folder>"); process.exit(2) }
import { readFileSync } from "node:fs"
const gen = await import(`file:///${dir.replace(/^\/+/, "")}/src/lib/openapi/generate.ts`)
const openapi = gen.generateOpenApiDocument()

const src = readFileSync(`${dir}/src/app/api/mcp/route.ts`, "utf8")
/** The text of a bracketed literal that starts at `marker` (a plain JS array, nothing computed), found by matching brackets and skipping strings. */
function literalAfter(marker: string): string {
  const at = src.indexOf(marker); if (at < 0) throw new Error("not found in the MCP route: " + marker)
  const start = src.indexOf("[", at); let depth = 0; let q: string | null = null
  for (let i = start; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue }
    if (c === "'" || c === '"' || c === "`") { q = c; continue }
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue }
    if (c === "[") depth++; else if (c === "]") { depth--; if (depth === 0) return src.slice(start, i + 1) }
  }
  throw new Error("unbalanced literal after " + marker)
}
const tools = new Function("return " + literalAfter("const TOOL_DEFINITIONS = ["))()
const writeTools = new Function("return " + literalAfter("const WRITE_TOOLS = new Set(["))()
console.log(JSON.stringify({ openapi, mcp_tools: tools, mcp_write_tools: writeTools, mcp_auth_comment: /Bearer <vk_/.test(src) }))
