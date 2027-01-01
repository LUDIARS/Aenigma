// The subject of a quiz, assembled from content the caller already fetched.
// Where the content comes from (git in Revisor, the GitHub API in the Action) is
// the caller's concern; this module only shapes and bounds it.
// Ported from Revisor src/quiz-material.mjs.

import { pickFeatureDocs } from "./quiz-rotation.mjs";

export const MAX_MATERIAL_CHARS = 60_000;
export const MAX_PR_BODY_CHARS = 8_000;
export const FIXED_DOCS = Object.freeze(["README.md", "spec/architecture.md"]);
export const MAX_DOMAIN_DOCS = 12;

const FEATURE_DOC = /^spec\/feature\/[^/]+\.md$/;
const DOMAIN_DOC = /^spec\/domains\/[^/]+\.domain\.json$/;

export function truncate(text, budget) {
  return text.length > budget ? `${text.slice(0, budget)}\n(以下省略)` : text;
}

/** Append documents in order until the character budget is spent. */
export function boundDocuments(documents, budget = MAX_MATERIAL_CHARS) {
  const kept = [];
  let remaining = budget;
  for (const document of documents) {
    if (remaining <= 0) break;
    const content = truncate(document.content, remaining);
    kept.push({ path: document.path, content });
    remaining -= content.length;
  }
  return kept;
}

/**
 * Which repository paths a daily quiz reads, in reading order.
 *
 * @implements SPEC-SERVICE-QUIZ-DAILY
 */
export function selectDailyPaths(paths, date) {
  const available = new Set(paths);
  const fixed = FIXED_DOCS.filter((path) => available.has(path));
  const features = pickFeatureDocs(paths.filter((path) => FEATURE_DOC.test(path)), date);
  const domains = paths.filter((path) => DOMAIN_DOC.test(path)).sort().slice(0, MAX_DOMAIN_DOCS);
  return [...fixed, ...features, ...domains];
}

/**
 * Daily material from documents already read. `null` when nothing usable remains.
 *
 * @implements SPEC-SERVICE-QUIZ-DAILY
 */
export function buildDailyMaterial({ repository, documents }) {
  const usable = documents.filter((document) => typeof document.content === "string" && document.content.trim());
  if (usable.length === 0) return null;
  return {
    kind: "daily",
    repository,
    subject: `${repository} の設計資料`,
    documents: boundDocuments(usable),
  };
}

/**
 * Merge material from a merged pull request's change. `null` when the change is empty.
 *
 * @implements SPEC-SERVICE-QUIZ-MERGE
 */
export function buildMergeMaterial({ repository, pullRequest, changedFiles, diff }) {
  const files = changedFiles.map((path) => String(path).trim()).filter(Boolean);
  if (files.length === 0 || typeof diff !== "string" || !diff.trim()) return null;
  return {
    kind: "merge",
    repository,
    subject: `#${pullRequest.number ?? pullRequest.id} ${pullRequest.title ?? ""}`.trim(),
    pullRequest: {
      title: String(pullRequest.title ?? ""),
      body: truncate(String(pullRequest.body ?? ""), MAX_PR_BODY_CHARS),
    },
    changedFiles: files,
    documents: boundDocuments([{ path: "(diff)", content: diff }]),
  };
}

/** Paths a question may cite as evidence. */
export function evidencePaths(material) {
  if (material.kind === "merge") return material.changedFiles;
  return material.documents.map((document) => document.path);
}
