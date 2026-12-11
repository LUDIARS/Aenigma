// Deterministic calendar rotation for daily quizzes: the same JST day always
// picks the same documents. Ported from Revisor src/quiz-selection.mjs (the parts
// that do not depend on Revisor's PR records).

export const MAX_FEATURE_DOCS = 6;

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** @implements SPEC-SERVICE-QUIZ-DAILY */
export function jstDate(now = new Date()) {
  return new Date(now.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** @implements SPEC-SERVICE-QUIZ-DAILY */
export function isQuizDate(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false;
  return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
}

/** Days since 1970-01-01 for a JST calendar date: the rotation index. */
export function dayNumber(date) {
  if (!isQuizDate(date)) throw new TypeError(`Invalid quiz date '${date}'.`);
  return Math.floor(Date.parse(`${date}T00:00:00.000Z`) / DAY_MS);
}

/** @implements SPEC-SERVICE-QUIZ-DAILY */
export function pickFeatureDocs(paths, date, maximum = MAX_FEATURE_DOCS) {
  const sorted = [...new Set(paths)].sort();
  if (sorted.length <= maximum) return sorted;
  const start = (dayNumber(date) * maximum) % sorted.length;
  const picked = [];
  for (let offset = 0; offset < maximum; offset += 1) {
    picked.push(sorted[(start + offset) % sorted.length]);
  }
  return picked.sort();
}
