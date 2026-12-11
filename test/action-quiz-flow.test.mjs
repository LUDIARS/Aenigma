import assert from "node:assert/strict";
import test from "node:test";
import { AnswerKeyError, openAnswerKey, sealAnswerKey } from "../src/action/answer-key.mjs";
import { parseAnswerCommand } from "../src/action/answer-parse.mjs";
import { marker, readMarker } from "../src/action/comment-markers.mjs";
import { acceptQuizReply } from "../src/action/quiz-generator.mjs";
import { renderQuiz, renderResult } from "../src/action/quiz-render.mjs";
import { scoreAttempt } from "../src/core/quiz-model.mjs";
import { FAKE_TOKEN } from "./fakes.mjs";
import { validQuestions } from "./quiz-fixtures.mjs";

const QUIZ_KEY = "0123456789abcdef-quiz-key";

test("a sealed answer key opens only for its quiz and secret", () => {
  const questions = validQuestions();
  const sealed = sealAnswerKey({ quizId: "merge-o/r#1", questions }, QUIZ_KEY);
  const opened = openAnswerKey(sealed, "merge-o/r#1", QUIZ_KEY);
  assert.deepEqual(opened.questions.map((question) => question.answer), questions.map((question) => question.answer));
  assert.throws(() => openAnswerKey(sealed, "merge-o/r#2", QUIZ_KEY), AnswerKeyError);
  assert.throws(() => openAnswerKey(sealed, "merge-o/r#1", `${QUIZ_KEY}x`), AnswerKeyError);
  const [version, iv, body] = sealed.split(".");
  const flipped = `${body.slice(0, -2)}${body.at(-2) === "A" ? "B" : "A"}${body.at(-1)}`;
  assert.throws(() => openAnswerKey(`${version}.${iv}.${flipped}`, "merge-o/r#1", QUIZ_KEY), AnswerKeyError);
  assert.throws(() => openAnswerKey("v0.x.y", "merge-o/r#1", QUIZ_KEY), AnswerKeyError);
});

test("the posed quiz contains no answer, explanation or evidence in clear text", () => {
  const questions = validQuestions(["spec/architecture.md"]).map((question, index) => ({
    ...question,
    explanation: `秘密の解説${index}`,
  }));
  const body = renderQuiz({
    quizId: "daily-o/r-2026-12-10",
    kind: "daily",
    title: "テスト",
    subject: "o/r の設計資料",
    questions,
    sealedKey: sealAnswerKey({ quizId: "daily-o/r-2026-12-10", questions }, QUIZ_KEY),
  });
  assert.doesNotMatch(body, /秘密の解説/);
  assert.doesNotMatch(body, /spec\/architecture\.md/);
  const data = readMarker(body, "quiz");
  assert.equal(data.id, "daily-o/r-2026-12-10");
  assert.equal(openAnswerKey(data.key, data.id, QUIZ_KEY).questions.length, 10);
});

test("model text cannot ping accounts from a posted quiz", () => {
  const questions = validQuestions().map((question) => ({ ...question, prompt: `${question.prompt} @someone` }));
  const body = renderQuiz({ quizId: "q", kind: "daily", title: "t", subject: "s", questions, sealedKey: "k" });
  assert.doesNotMatch(body, /@someone/);
});

test("answer commands accept letters, digits and numbered forms", () => {
  assert.deepEqual(parseAnswerCommand("/answer ABCDABCDAB").answers, [0, 1, 2, 3, 0, 1, 2, 3, 0, 1]);
  assert.deepEqual(parseAnswerCommand("/answer a, b, c, d, a, b, c, d, a, b").answers, [0, 1, 2, 3, 0, 1, 2, 3, 0, 1]);
  assert.deepEqual(parseAnswerCommand("/answer 1 2 3 4 1 2 3 4 1 2").answers, [0, 1, 2, 3, 0, 1, 2, 3, 0, 1]);
  assert.deepEqual(
    parseAnswerCommand("/answer 10B 9A 8D 7C 6B 5A 4D 3C 2B 1A").answers,
    [0, 1, 2, 3, 0, 1, 2, 3, 0, 1],
  );
  assert.equal(parseAnswerCommand("/answer ABC").ok, false);
  assert.equal(parseAnswerCommand("/answer 1A 2B").ok, false);
  assert.equal(parseAnswerCommand("/answer 11A").ok, false);
  assert.equal(parseAnswerCommand("answer ABCDABCDAB").ok, false);
});

test("results hide the answers when reveal is off", () => {
  const questions = validQuestions();
  const scored = scoreAttempt({ questions }, questions.map((question) => question.answer));
  const shown = renderResult({ quizId: "q", respondent: "alice", scored, retake: false, revealAnswers: true });
  const hidden = renderResult({ quizId: "q", respondent: "alice", scored, retake: true, revealAnswers: false });
  assert.match(shown, /10 \/ 10/);
  assert.match(shown, /解説と根拠/);
  assert.doesNotMatch(hidden, /解説と根拠/);
  assert.match(hidden, /再挑戦/);
  assert.deepEqual(readMarker(hidden, "result"), { v: 1, quiz: "q", respondent: "alice", correct: 10, retake: true });
});

test("markers cannot be closed early by their values", () => {
  const text = marker("score", { head: "--> <b>x</b>" });
  assert.equal((text.match(/-->/g) ?? []).length, 1);
  assert.deepEqual(readMarker(text, "score"), { head: "--> <b>x</b>" });
  assert.equal(readMarker(text, "quiz"), null);
});

test("a generated quiz is accepted only with in-material evidence and no secrets", () => {
  const material = { kind: "daily", documents: [{ path: "spec/architecture.md", content: "x" }] };
  const reply = (questions) => JSON.stringify({ title: "t", questions });
  assert.equal(acceptQuizReply(reply(validQuestions(["spec/architecture.md"])), material).ok, true);
  assert.match(acceptQuizReply(reply(validQuestions(["src/x.mjs"])), material).reason, /outside the material/);
  const leaking = validQuestions(["spec/architecture.md"]);
  leaking[0] = { ...leaking[0], explanation: `鍵は ${FAKE_TOKEN} です` };
  assert.match(acceptQuizReply(reply(leaking), material).reason, /github-token/);
});
