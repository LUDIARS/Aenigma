// mode: daily-quiz — opens one issue per JST day with a quiz on the repository's
// design documents (README.md, spec/architecture.md, spec/feature/*.md rotating,
// spec/domains/*.domain.json) on the default branch.

import { buildDailyMaterial, selectDailyPaths } from "../../core/quiz-material.mjs";
import { isQuizDate, jstDate } from "../../core/quiz-rotation.mjs";
import { sealAnswerKey } from "../answer-key.mjs";
import { readMarker } from "../comment-markers.mjs";
import { generateQuiz } from "../quiz-generator.mjs";
import { renderQuiz } from "../quiz-render.mjs";
import { isBot } from "../thread.mjs";

export const DAILY_LABEL = "aenigma-daily-quiz";

export function dailyQuizId(repository, date) {
  return `daily-${repository}-${date}`;
}

async function readDocuments(github, paths, ref) {
  const documents = [];
  for (const path of paths) {
    documents.push({ path, content: await github.getRawFile(path, ref) });
  }
  return documents;
}

export async function runDailyQuiz({ inputs, context, github, claude, log, outputs, now }) {
  outputs.set("quiz-posted", "false");
  const date = inputs.date || jstDate(now);
  if (!isQuizDate(date)) throw new Error(`date must be YYYY-MM-DD, got '${date}'.`);
  const quizId = dailyQuizId(context.repository, date);
  const issues = await github.listIssuesByLabel(DAILY_LABEL);
  if (issues.some((issue) => isBot(issue.user) && readMarker(issue.body, "quiz")?.id === quizId)) {
    log.notice(`daily quiz for ${date} already exists.`);
    return { failed: false };
  }
  const { default_branch: ref } = await github.getRepository();
  const tree = await github.listTree(ref);
  if (tree.truncated) log.warning("repository tree listing was truncated; some documents may be missing from the rotation.");
  const paths = tree.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path);
  const selected = selectDailyPaths(paths, date);
  // No design documents is a setup problem the maintainer has to fix, not a quiet day.
  if (selected.length === 0) {
    throw new Error("no design documents found (README.md, spec/architecture.md, spec/feature/*.md, spec/domains/*.domain.json).");
  }
  const material = buildDailyMaterial({
    repository: context.repository,
    documents: await readDocuments(github, selected, ref),
  });
  if (!material) throw new Error(`design documents (${selected.join(", ")}) are all empty.`);
  const quiz = await generateQuiz({ claude, material, effort: inputs.quizEffort, audience: inputs.audience, log });
  const sealedKey = sealAnswerKey({ quizId, questions: quiz.questions }, inputs.quizSecret);
  const issue = await github.createIssue({
    title: `デイリークイズ ${date}: ${quiz.title || material.subject}`.slice(0, 200),
    body: renderQuiz({ quizId, kind: "daily", title: quiz.title, subject: material.subject, questions: quiz.questions, sealedKey }),
    labels: [DAILY_LABEL],
  });
  outputs.set("quiz-posted", "true");
  outputs.set("quiz-id", quizId);
  log.notice(`opened daily quiz #${issue.number} (${quizId}).`);
  return { failed: false };
}
