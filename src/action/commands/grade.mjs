// mode: grade — scores an `/answer` comment against the quiz posed in the same
// thread and replies with the result. The first attempt per person is the grade;
// later ones are recorded as retakes.

import { scoreAttempt } from "../../core/quiz-model.mjs";
import { openAnswerKey } from "../answer-key.mjs";
import { isAnswerCommand, parseAnswerCommand } from "../answer-parse.mjs";
import { renderResult } from "../quiz-render.mjs";
import { botMarkers, isBot, issueBodyMarker } from "../thread.mjs";

function postedAt(entry) {
  return Date.parse(entry.comment.created_at ?? "") || 0;
}

/** The latest quiz posed in the thread before the answer was written. */
export function quizForAnswer({ issue, comments, answeredAt }) {
  const answered = Date.parse(answeredAt ?? "") || Infinity;
  const candidates = [issueBodyMarker(issue, "quiz"), ...botMarkers(comments, "quiz")]
    .filter(Boolean)
    .filter((entry) => postedAt(entry) <= answered)
    .sort((left, right) => postedAt(left) - postedAt(right));
  return candidates.at(-1) ?? null;
}

export function isRetake({ comments, quizId, respondent, answeredAt }) {
  const answered = Date.parse(answeredAt ?? "") || Infinity;
  return botMarkers(comments, "result").some((entry) =>
    entry.data.quiz === quizId && entry.data.respondent === respondent && postedAt(entry) < answered);
}

export async function runGrade({ inputs, context, github, log, outputs }) {
  const { comment, issue } = context.payload;
  if (!comment || !issue) throw new Error(`event '${context.eventName}' carries no comment; run this mode on issue_comment.`);
  // The bot's own replies must never grade themselves into a loop.
  if (isBot(comment.user) || !isAnswerCommand(comment.body)) {
    log.info("not an /answer comment; nothing to grade.");
    return { failed: false };
  }
  const respondent = comment.user?.login;
  if (!respondent) throw new Error("the comment has no author login.");
  const comments = await github.listIssueComments(issue.number);
  const quiz = quizForAnswer({ issue, comments, answeredAt: comment.created_at });
  if (!quiz) {
    log.notice(`#${issue.number} has no Aenigma quiz to answer.`);
    return { failed: false };
  }
  const parsed = parseAnswerCommand(comment.body);
  if (!parsed.ok) {
    await github.createIssueComment(issue.number, `@${respondent} 回答を読めませんでした: ${parsed.reason}`);
    return { failed: false };
  }
  const key = openAnswerKey(quiz.data.key, quiz.data.id, inputs.quizSecret);
  const scored = scoreAttempt({ questions: key.questions }, parsed.answers);
  const retake = isRetake({ comments, quizId: quiz.data.id, respondent, answeredAt: comment.created_at });
  await github.createIssueComment(issue.number, renderResult({
    quizId: quiz.data.id,
    respondent,
    scored,
    retake,
    revealAnswers: inputs.revealAnswers,
  }));
  outputs.set("correct", String(scored.correct));
  outputs.set("retake", String(retake));
  log.notice(`${respondent} scored ${scored.correct}/${scored.total} on ${quiz.data.id}${retake ? " (retake)" : ""}.`);
  return { failed: false };
}
