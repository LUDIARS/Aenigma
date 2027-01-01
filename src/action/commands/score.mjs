// mode: score — scores a pull request and keeps one sticky comment up to date.

import { pullRequestOf } from "../event-context.mjs";
import { fetchPullRequestChange } from "../pr-change.mjs";
import { REVIEW_SYSTEM, parseReviewReply, reviewPrompt } from "../review-prompt.mjs";
import { assessPullRequest } from "../score-assessment.mjs";
import { renderScoreComment, renderScoreSummary } from "../score-render.mjs";
import { botMarkers } from "../thread.mjs";

async function upsertScoreComment(github, number, body) {
  const existing = botMarkers(await github.listIssueComments(number), "score").at(-1);
  if (existing) return github.updateIssueComment(existing.comment.id, body);
  return github.createIssueComment(number, body);
}

export async function runScore({ inputs, context, github, claude, log, outputs }) {
  const pullRequest = pullRequestOf(context);
  const change = await fetchPullRequestChange(github, pullRequest.number);
  let review = null;
  if (inputs.review) {
    const text = await claude.complete({
      system: REVIEW_SYSTEM,
      prompt: reviewPrompt({ pullRequest, unifiedDiff: change.unifiedDiff, truncatedPaths: change.truncatedPaths }),
      effort: inputs.reviewEffort,
    });
    review = parseReviewReply(text);
  }
  const assessment = assessPullRequest({
    change,
    review,
    testOutcome: inputs.testOutcome,
    runtimeTestOutcome: inputs.runtimeTestOutcome,
  });
  const body = renderScoreComment({
    assessment,
    review,
    headSha: pullRequest.head?.sha ?? "",
    truncatedPaths: change.truncatedPaths,
  });
  await upsertScoreComment(github, pullRequest.number, body);

  const { mergeRisk, runtimeVerification } = assessment;
  outputs.set("score", String(mergeRisk.score));
  outputs.set("band", mergeRisk.band);
  outputs.set("runtime-required", String(runtimeVerification.required));
  outputs.summary(renderScoreSummary({ assessment }));
  log.notice(`review score ${mergeRisk.score}/100 (${mergeRisk.band}), runtime check ${runtimeVerification.required ? "required" : "not required"}`);

  if (inputs.failAbove !== null && mergeRisk.score > inputs.failAbove) {
    return { failed: true, message: `review score ${mergeRisk.score} is above fail-above ${inputs.failAbove}.` };
  }
  return { failed: false };
}
