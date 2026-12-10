// Markdown for posing a quiz and for reporting one attempt's result.
// The posing text never contains answers, explanations or evidence; those live
// only inside the sealed answer key (answer-key.mjs).

import { marker } from "./comment-markers.mjs";
import { choiceLetter } from "./answer-parse.mjs";
import { QUIZ_SIZE } from "../core/quiz-model.mjs";

const CATEGORY_LABEL = { design: "設計", implementation: "実装" };

// Model-written text goes into a public thread: keep it on one line and break
// `@name` so a question cannot ping a real account.
function quote(text) {
  return String(text).replace(/\r?\n/g, " ").replace(/@/g, "@​");
}

export function renderQuiz({ quizId, kind, title, subject, questions, sealedKey }) {
  const lines = [
    marker("quiz", { v: 1, id: quizId, kind, key: sealedKey }),
    `## 🧩 理解度クイズ: ${quote(title || subject)}`,
    "",
    `題材: ${quote(subject)} ・ 全 ${QUIZ_SIZE} 問 (4 択)`,
    "",
  ];
  for (const [index, question] of questions.entries()) {
    lines.push(
      `**Q${index + 1}.** [${CATEGORY_LABEL[question.category] ?? question.category}] ${quote(question.prompt)}`,
      "",
      ...question.choices.map((choice, choiceIndex) => `- ${choiceLetter(choiceIndex)}. ${quote(choice)}`),
      "",
    );
  }
  lines.push(
    "---",
    "",
    "**答え方**: このスレッドに次の形でコメントしてください (Q1 から順に 10 個)。",
    "",
    "```",
    "/answer ABCDABCDAB",
    "```",
    "",
    "`/answer 1A 2C 3B ...` の形でも答えられます。最初の回答が成績になり、2 回目以降は再挑戦として記録されます。",
    "",
    "<sub>Aenigma ・ 正解はこのコメントに暗号化して埋め込まれており、回答すると採点結果が返ります。</sub>",
  );
  return lines.join("\n");
}

export function renderResult({ quizId, respondent, scored, retake, revealAnswers }) {
  const lines = [
    marker("result", { v: 1, quiz: quizId, respondent, correct: scored.correct, retake }),
    `@${respondent} の${retake ? "再挑戦" : "回答"}: **${scored.correct} / ${scored.total}** 問正解` +
      ` (設計 ${scored.byCategory.design.correct}/${scored.byCategory.design.total}` +
      `・実装 ${scored.byCategory.implementation.correct}/${scored.byCategory.implementation.total})`,
  ];
  if (retake) lines.push("", "成績には最初の回答を使います。この結果は再挑戦として記録されます。");
  lines.push("", "| 問 | 結果 | あなた | 正解 |", "|---:|:---:|:---:|:---:|");
  for (const result of scored.results) {
    lines.push(`| Q${result.number} | ${result.correct ? "⭕" : "❌"} | ${choiceLetter(result.chosen)} | ${revealAnswers ? choiceLetter(result.answer) : "—"} |`);
  }
  if (revealAnswers) {
    lines.push("", "<details><summary>解説と根拠</summary>", "");
    for (const result of scored.results) {
      lines.push(
        `**Q${result.number}** (正解 ${choiceLetter(result.answer)}) ${quote(result.explanation)}`,
        `根拠: ${result.evidence.map((path) => `\`${quote(path)}\``).join(", ")}`,
        "",
      );
    }
    lines.push("</details>");
  }
  return lines.join("\n");
}
