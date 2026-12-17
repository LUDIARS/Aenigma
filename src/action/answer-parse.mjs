// Reads a respondent's `/answer` comment into choice indexes.
//
// Accepted forms (case-insensitive, any separators): `/answer ABCDABCDAB`,
// `/answer A B C D ...`, `/answer 1 2 3 4 ...` (1-4), `/answer 1A 2C 3B ...`.

import { CHOICE_COUNT, QUIZ_SIZE } from "../core/quiz-model.mjs";

const COMMAND = /^\s*\/answer\b(.*)$/im;
const LETTERS = "ABCD";

export function isAnswerCommand(body) {
  return COMMAND.test(String(body ?? ""));
}

/** @returns {{ok: true, answers: number[]} | {ok: false, reason: string}} */
export function parseAnswerCommand(body) {
  const match = COMMAND.exec(String(body ?? ""));
  if (!match) return { ok: false, reason: "`/answer` で始まるコメントではありません。" };
  const rest = match[1].toUpperCase();
  const numbered = [...rest.matchAll(/(\d+)\s*[.:)-]?\s*([A-D])/g)];
  let answers;
  if (numbered.length > 0) {
    answers = new Array(QUIZ_SIZE).fill(null);
    for (const [, number, letter] of numbered) {
      const index = Number(number) - 1;
      if (index < 0 || index >= QUIZ_SIZE) return { ok: false, reason: `問題番号 ${number} はありません。` };
      answers[index] = LETTERS.indexOf(letter);
    }
    if (answers.some((answer) => answer === null)) {
      return { ok: false, reason: `${QUIZ_SIZE} 問すべてに答えてください。` };
    }
  } else {
    const tokens = [...rest.matchAll(/[A-D]|[1-4]/g)].map(([token]) => token);
    answers = tokens.map((token) => (/\d/.test(token) ? Number(token) - 1 : LETTERS.indexOf(token)));
  }
  if (answers.length !== QUIZ_SIZE) {
    return { ok: false, reason: `回答は ${QUIZ_SIZE} 問ぶん必要です (${answers.length} 問ぶん読めました)。` };
  }
  if (answers.some((answer) => !Number.isInteger(answer) || answer < 0 || answer >= CHOICE_COUNT)) {
    return { ok: false, reason: "選択肢は A〜D (または 1〜4) で答えてください。" };
  }
  return { ok: true, answers };
}

export function choiceLetter(index) {
  return LETTERS[index] ?? "?";
}
