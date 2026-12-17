// Balanced top-level `{...}` documents inside free text. Model replies wrap JSON
// in prose or code fences; this finds every candidate without trusting either.
// Ported from Revisor src/plan-advisor.mjs (parseAdvisorObjects).

export function extractJsonObjects(text) {
  const source = String(text ?? "");
  const documents = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "{") {
      if (depth === 0) start = index;
      depth += 1;
      continue;
    }
    if (character === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0) documents.push(source.slice(start, index + 1));
    }
  }
  return documents;
}

/** Parsed objects, last first is the caller's choice; invalid documents are skipped. */
export function parseJsonObjects(text) {
  const values = [];
  for (const document of extractJsonObjects(text)) {
    try {
      const value = JSON.parse(document);
      if (value && typeof value === "object" && !Array.isArray(value)) values.push(value);
    } catch {
      // A balanced but invalid document; another one in the reply may still be the answer.
    }
  }
  return values;
}
