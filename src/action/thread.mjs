// Aenigma's own earlier posts in an issue or pull request thread.
// Only bot-authored posts count: a person can paste a marker into a comment, but
// cannot post as the workflow's bot account.

import { commentsWithMarker, readMarker } from "./comment-markers.mjs";

export function isBot(user) {
  return user?.type === "Bot";
}

/** Bot comments carrying a `kind` marker, oldest first. */
export function botMarkers(comments, kind) {
  return commentsWithMarker(comments.filter((comment) => isBot(comment.user)), kind);
}

/** The issue body as a marker carrier, when a bot opened the issue. */
export function issueBodyMarker(issue, kind) {
  if (!isBot(issue?.user)) return null;
  const data = readMarker(issue.body, kind);
  return data ? { comment: { id: null, body: issue.body, created_at: issue.created_at, user: issue.user }, data } : null;
}
