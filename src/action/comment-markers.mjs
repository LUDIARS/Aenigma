// Hidden machine-readable markers inside the Markdown Aenigma posts. They are how
// a later run finds its own earlier comment (sticky score, the quiz to grade,
// earlier attempts) without any storage outside the issue thread.

export const MARKER_KINDS = Object.freeze(["score", "quiz", "result", "usage"]);
const MARKERS = Object.fromEntries(MARKER_KINDS.map((kind) =>
  [kind, new RegExp(`<!-- aenigma:${kind} (\\{.*?\\}) -->`, "s")]));

export function marker(kind, data) {
  if (!MARKER_KINDS.includes(kind)) throw new TypeError(`unknown marker kind '${kind}'`);
  // `<` and `>` are escaped so no value can close the HTML comment early.
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  return `<!-- aenigma:${kind} ${json} -->`;
}

/** The marker of `kind` in a body, or null. Invalid JSON reads as no marker. */
export function readMarker(body, kind) {
  const pattern = MARKERS[kind];
  if (!pattern) throw new TypeError(`unknown marker kind '${kind}'`);
  const match = pattern.exec(String(body ?? ""));
  if (!match) return null;
  try {
    const value = JSON.parse(match[1]);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/** Comments carrying a marker of `kind`, oldest first, with the parsed data. */
export function commentsWithMarker(comments, kind) {
  return comments
    .map((comment) => ({ comment, data: readMarker(comment.body, kind) }))
    .filter((entry) => entry.data !== null);
}
