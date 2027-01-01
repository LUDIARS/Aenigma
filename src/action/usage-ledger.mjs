// How many tokens each provider used this month in this repository, kept without
// any storage outside the repository's own threads: every post Aenigma writes
// after calling a model carries a hidden `usage` marker with the tokens per month
// and provider. `least-used` sums those markers over the month's bot posts.

import { marker, readMarker } from "./comment-markers.mjs";
import { isBot } from "./thread.mjs";

const USAGE_MARKER = /\n*<!-- aenigma:usage \{.*?\} -->/gs;

/** The month a run counts toward, e.g. "2026-12" (UTC). */
export function monthKey(now) {
  return now.toISOString().slice(0, 7);
}

/** Adds `tokens` ({provider: n}) for `month` to a usage marker's data. */
export function addUsage(data, month, tokens) {
  const merged = JSON.parse(JSON.stringify(data ?? {}));
  for (const [provider, count] of Object.entries(tokens)) {
    if (!count) continue;
    merged[month] ??= {};
    merged[month][provider] = (merged[month][provider] ?? 0) + count;
  }
  return merged;
}

/** `body` with one usage marker holding `data`, replacing any it had. */
export function withUsageMarker(body, data) {
  const stripped = String(body ?? "").replace(USAGE_MARKER, "");
  if (!data || Object.keys(data).length === 0) return stripped;
  return `${stripped}\n\n${marker("usage", data)}`;
}

/** Tokens per provider in `month`, summed over bot-authored posts. */
export function sumUsage(posts, month) {
  const totals = {};
  for (const post of posts) {
    if (!isBot(post.user)) continue;
    const months = readMarker(post.body, "usage");
    for (const [provider, count] of Object.entries(months?.[month] ?? {})) {
      if (Number.isFinite(count) && count > 0) totals[provider] = (totals[provider] ?? 0) + count;
    }
  }
  return totals;
}

/** This month's tokens per provider across the repository's issues and comments. */
export async function readRepositoryUsage(github, now) {
  const month = monthKey(now);
  const since = `${month}-01T00:00:00Z`;
  const [comments, issues] = await Promise.all([
    github.listRepositoryComments(since),
    github.listRepositoryIssues(since),
  ]);
  return sumUsage([...comments, ...issues], month);
}

/**
 * Wraps the GitHub client so each post this run writes carries the tokens the
 * run has used since its last post. An edited post keeps what it already had,
 * so the sticky score comment adds up over the pull request's runs.
 */
export function recordUsage(github, pool, now) {
  const month = monthKey(now);
  const recorded = {};
  const pending = () => {
    const delta = {};
    for (const [provider, total] of Object.entries(pool.usage())) {
      const count = total - (recorded[provider] ?? 0);
      if (count > 0) delta[provider] = count;
    }
    return delta;
  };
  const settle = (delta) => {
    for (const [provider, count] of Object.entries(delta)) recorded[provider] = (recorded[provider] ?? 0) + count;
  };
  return {
    ...github,
    async createIssueComment(number, body) {
      const delta = pending();
      const result = await github.createIssueComment(number, withUsageMarker(body, addUsage(null, month, delta)));
      settle(delta);
      return result;
    },
    async updateIssueComment(id, body) {
      const delta = pending();
      const previous = await github.getIssueComment(id);
      const data = addUsage(readMarker(previous?.body, "usage"), month, delta);
      const result = await github.updateIssueComment(id, withUsageMarker(body, data));
      settle(delta);
      return result;
    },
    async createIssue(issue) {
      const delta = pending();
      const result = await github.createIssue({ ...issue, body: withUsageMarker(issue.body, addUsage(null, month, delta)) });
      settle(delta);
      return result;
    },
  };
}
