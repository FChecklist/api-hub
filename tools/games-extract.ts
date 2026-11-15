// READ-ONLY EXTRACTOR for a Corporate Games game's own AI work link function list. Run by tools/convert-games.mjs with bun:  bun tools/games-extract.ts <folder of the game repository>
// It IMPORTS the game's own list (apps/edge/src/ai-functions.ts: plain TypeScript with no imports, the list the game's own test checks against its manual) and prints it as JSON.
// It changes nothing in the game folder, calls no service and reads no secret.
const dir = (process.argv[2] ?? "").replace(/\\/g, "/").replace(/\/+$/, "")
if (!dir) { console.error("usage: bun games-extract.ts <game folder>"); process.exit(2) }
const m = await import(`file:///${dir.replace(/^\/+/, "")}/apps/edge/src/ai-functions.ts`)
console.log(JSON.stringify({ functions: m.FUNCTIONS, who_words: m.WHO_WORDS }))
