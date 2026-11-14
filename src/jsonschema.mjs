// A small JSON Schema checker (no outside package). It supports exactly what schema/manifest.schema.json uses:
// type (one or several), enum, const, pattern, minLength, maxLength, minimum, maximum, minItems, maxItems, items, required, properties, additionalProperties:false, $ref to #/$defs/...
// Every problem comes back as { path, problem } in plain words.
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const isType = (v, t) => (t === "number" ? typeof v === "number" : t === "integer" ? Number.isInteger(v) : typeOf(v) === t);

export function checkSchema(root, value) {
  const problems = [];
  const resolve = (s) => { if (!s?.$ref) return s; const parts = s.$ref.replace(/^#\//, "").split("/"); let n = root; for (const p of parts) n = n?.[p]; if (!n) throw new Error(`schema: cannot resolve ${s.$ref}`); return n; };
  const at = (path, k) => (path ? `${path}.${k}` : String(k));
  const bad = (path, problem) => problems.push({ path: path || "(manifest)", problem });
  function walk(schema0, v, path) {
    const schema = resolve(schema0);
    if (schema.type) {
      const ts = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (!ts.some((t) => isType(v, t))) return bad(path, `must be ${ts.join(" or ")} (found ${typeOf(v)})`);
    }
    if ("const" in schema && v !== schema.const) return bad(path, `must be ${JSON.stringify(schema.const)}`);
    if (schema.enum && !schema.enum.includes(v)) return bad(path, `must be one of ${schema.enum.map((x) => JSON.stringify(x)).join(", ")}`);
    if (typeof v === "string") {
      if (schema.minLength !== undefined && v.trim().length < schema.minLength) bad(path, v.trim() === "" ? "is empty" : `is too short (at least ${schema.minLength} characters)`);
      if (schema.maxLength !== undefined && v.length > schema.maxLength) bad(path, `is too long (at most ${schema.maxLength} characters)`);
      if (schema.pattern && !new RegExp(schema.pattern).test(v)) bad(path, `has the wrong form (${schema.pattern})`);
    }
    if (typeof v === "number") {
      if (schema.minimum !== undefined && v < schema.minimum) bad(path, `must be at least ${schema.minimum}`);
      if (schema.maximum !== undefined && v > schema.maximum) bad(path, `must be at most ${schema.maximum}`);
    }
    if (Array.isArray(v)) {
      if (schema.minItems !== undefined && v.length < schema.minItems) bad(path, v.length === 0 ? "is empty" : `needs at least ${schema.minItems} items`);
      if (schema.maxItems !== undefined && v.length > schema.maxItems) bad(path, `has too many items (at most ${schema.maxItems})`);
      if (schema.items) v.forEach((x, i) => walk(schema.items, x, `${path}[${i}]`));
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const k of schema.required ?? []) if (!Object.hasOwn(v, k) || v[k] === undefined) bad(at(path, k), "is missing");
      const props = schema.properties ?? {};
      if (schema.additionalProperties === false) for (const k of Object.keys(v)) if (!Object.hasOwn(props, k)) bad(at(path, k), "is not a field this manifest allows");
      for (const [k, s] of Object.entries(props)) if (Object.hasOwn(v, k) && v[k] !== undefined) walk(s, v[k], at(path, k));
    }
  }
  walk(root, value, "");
  return problems;
}
