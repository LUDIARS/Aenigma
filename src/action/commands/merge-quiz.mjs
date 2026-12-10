// mode: merge-quiz — after a high-score pull request merges, poses a quiz about
// the change in its thread. One pull request gets at most one quiz.

import { buildMergeMaterial } from "../../core/quiz-material.mjs";
import { sealAnswerKey } from "../answer-key.mjs";
import { pullRequestOf } from "../event-context.mjs";
import { fetchPullRequestChange } from "../pr-change.mjs";
import { generateQuiz } from "../quiz-generator.mjs";
import { renderQuiz } from "../quiz-render.mjs";
import { assessPullRequest } from "../score-assessment.mjs";
import { botMarkers } from "../thread.mjs";

export function mergeQuizId(repository, number) {
  return `merge-${repository}#${number}`;
}

/**
 * The score the quiz threshold is judged against: the sticky comment's score
 * when it was computed for the merged head (it may include the model review),
 * otherwise a fresh deterministic score of the same change.
 */
export function mergedScore({ comments, pullRequest, change }) {
  const sticky = botMarkers(comments, "score").at(-1)?.data;
  if (sticky && sticky.head === pullRequest.head?.sha && Number.isInteger(sticky.score)) {
    return { score: sticky.score, source: "comment" };
  }
  return { score: assessPullRequest({ change }).mergeRisk.score, source: "recomputed" };
}

export async function runMergeQuiz({ inputs, context, github, claude, log, outputs }) {
  const pullRequest = pullRequestOf(context);
  outputs.set("quiz-posted", "false");
  if (!pullRequest.merged) {
    log.notice(`#${pullRequest.number} was closed without merging; no quiz.`);
    return { failed: false };
  }
  const quizId = mergeQuizId(context.repository, pullRequest.number);
  const comments = await github.listIssueComments(pullRequest.number);
  if (botMarkers(comments, "quiz").some((entry) => entry.data.id === quizId)) {
    log.notice(`#${pullRequest.number} already has its quiz.`);
    return { failed: false };
  }
  const change = await fetchPullRequestChange(github, pullRequest.number);
  const { score, source } = mergedScore({ comments, pullRequest, change });
  if (score < inputs.quizMinScore) {
    log.notice(`#${pullRequest.number} merged with score ${score} (${source}), below quiz-min-score ${inputs.quizMinScore}; no quiz.`);
    return { failed: false };
  }
  const material = buildMergeMaterial({
    repository: context.repository,
    pullRequest,
    changedFiles: change.changedPaths,
    diff: change.unifiedDiff,
  });
  if (!material) {
    log.notice(`#${pullRequest.number} has no readable diff text; no quiz.`);
    return { failed: false };
  }
  const quiz = await generateQuiz({ claude, material, effort: inputs.quizEffort, audience: inputs.audience, log });
  const sealedKey = sealAnswerKey({ quizId, questions: quiz.questions }, inputs.quizSecret);
  await github.createIssueComment(pullRequest.number, renderQuiz({
    quizId,
    kind: "merge",
    title: quiz.title,
    subject: material.subject,
    questions: quiz.questions,
    sealedKey,
  }));
  outputs.set("quiz-posted", "true");
  outputs.set("quiz-id", quizId);
  log.notice(`posted quiz ${quizId} (merge score ${score}, ${source}).`);
  return { failed: false };
}
