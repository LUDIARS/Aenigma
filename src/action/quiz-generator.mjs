// Asks the model for a quiz and accepts only one that passes every check:
// the shape (10 questions, 4 choices, both categories), evidence inside the
// material, and no secret pattern anywhere in the text.

import { scanTextForLeaks } from "../core/leakage.mjs";
import { evidencePaths } from "../core/quiz-material.mjs";
import { validateQuestions } from "../core/quiz-model.mjs";
import { parseQuizReply, quizPrompt } from "../core/quiz-prompt.mjs";

// Revisor stops retrying a failed quiz at 3 attempts; one run here does the same.
export const MAX_GENERATION_ATTEMPTS = 3;

export class QuizGenerationError extends Error {
  constructor(message, attempts) {
    super(message);
    this.attempts = attempts;
  }
}

function quizText(title, questions) {
  return [title, ...questions.flatMap((question) => [question.prompt, ...question.choices, question.explanation])]
    .join("\n");
}

/** One reply judged against the material. */
export function acceptQuizReply(text, material) {
  const reply = parseQuizReply(text);
  if (!reply) return { ok: false, reason: "reply carried no quiz object" };
  const checked = validateQuestions(reply.questions, { allowedEvidence: evidencePaths(material) });
  if (!checked.ok) return checked;
  const leaks = scanTextForLeaks(quizText(reply.title, checked.questions), "quiz");
  if (leaks.totalFindings > 0) {
    return { ok: false, reason: `quiz text matched secret rules: ${[...new Set(leaks.findings.map((entry) => entry.rule))].join(", ")}` };
  }
  return { ok: true, title: reply.title, questions: checked.questions };
}

export async function generateQuiz({ claude, material, effort, audience, log }) {
  const reasons = [];
  for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt += 1) {
    const text = await claude.complete({ prompt: quizPrompt(material, { audience }), effort });
    const accepted = acceptQuizReply(text, material);
    if (accepted.ok) return accepted;
    reasons.push(`attempt ${attempt}: ${accepted.reason}`);
    log?.warning(`quiz attempt ${attempt} rejected: ${accepted.reason}`);
  }
  throw new QuizGenerationError(`no acceptable quiz after ${MAX_GENERATION_ATTEMPTS} attempts (${reasons.join("; ")})`, reasons.length);
}
