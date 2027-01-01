import assert from "node:assert/strict";
import test from "node:test";
import { FAKE_TOKEN } from "./fakes.mjs";
import { InputError, readInputs } from "../src/action/inputs.mjs";
import { changeFromFiles } from "../src/action/pr-change.mjs";
import { parseReviewReply } from "../src/action/review-prompt.mjs";
import { testsFromOutcomes } from "../src/action/score-assessment.mjs";

const base = { AENIGMA_GITHUB_TOKEN: "t" };

test("score runs without a model key unless review is on", () => {
  assert.equal(readInputs({ ...base, AENIGMA_MODE: "score" }).review, false);
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "score", AENIGMA_REVIEW: "true" }), /anthropic-api-key/);
});

test("quiz modes require a model key and a long enough secret", () => {
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "merge-quiz", AENIGMA_QUIZ_SECRET: "x".repeat(20) }), /anthropic-api-key/);
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "grade" }), /quiz-secret/);
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "grade", AENIGMA_QUIZ_SECRET: "short" }), /16/);
  const grade = readInputs({ ...base, AENIGMA_MODE: "grade", AENIGMA_QUIZ_SECRET: "x".repeat(16) });
  assert.equal(grade.revealAnswers, true);
});

test("the registered keys are the providers; an explicit provider narrows them", () => {
  const quiz = { ...base, AENIGMA_MODE: "merge-quiz", AENIGMA_QUIZ_SECRET: "x".repeat(16) };
  const openai = readInputs({ ...quiz, AENIGMA_OPENAI_API_KEY: "o" });
  assert.deepEqual(openai.providers, ["openai"]);
  assert.equal(openai.providerStrategy, "auto");
  assert.equal(openai.openaiModel, "gpt-6.2-sol");
  assert.equal(openai.fallback, true);
  const both = { ...quiz, AENIGMA_ANTHROPIC_API_KEY: "a", AENIGMA_OPENAI_API_KEY: "o" };
  assert.deepEqual(readInputs(both).providers, ["anthropic", "openai"]);
  assert.deepEqual(readInputs({ ...both, AENIGMA_PROVIDER: "openai" }).providers, ["openai"]);
  for (const strategy of ["alternate", "random", "least-used"]) {
    const read = readInputs({ ...both, AENIGMA_PROVIDER: strategy });
    assert.equal(read.providerStrategy, strategy);
    assert.deepEqual(read.providers, ["anthropic", "openai"]);
  }
  assert.equal(readInputs({ ...both, AENIGMA_FALLBACK: "false" }).fallback, false);
  assert.throws(() => readInputs({ ...quiz, AENIGMA_ANTHROPIC_API_KEY: "a", AENIGMA_PROVIDER: "openai" }), /openai-api-key/);
  assert.throws(() => readInputs({ ...quiz, AENIGMA_PROVIDER: "least-used" }), /anthropic-api-key or openai-api-key/);
  assert.throws(() => readInputs({ ...quiz, AENIGMA_PROVIDER: "gemini" }), /provider/);
  assert.deepEqual(readInputs({ ...base, AENIGMA_MODE: "score" }).providers, []);
});

test("malformed values fail at the entry", () => {
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "nope" }), InputError);
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "score", AENIGMA_FAIL_ABOVE: "101" }), /0-100/);
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "score", AENIGMA_TEST_OUTCOME: "ok" }), /test-outcome/);
  assert.throws(() => readInputs({ ...base, AENIGMA_MODE: "score", AENIGMA_REVIEW: "yes" }), /true or false/);
  assert.throws(() => readInputs({ AENIGMA_MODE: "score" }), /github-token/);
  assert.equal(readInputs({ ...base, AENIGMA_MODE: "score" }).quizMinScore, 100);
});

test("step outcomes become registered tests; skipped runs are no evidence", () => {
  assert.deepEqual(testsFromOutcomes({ testOutcome: "failure", runtimeTestOutcome: "success" }), {
    testCases: [{ name: "tests", runtime: false }, { name: "runtime-tests", runtime: true }],
    ci: [{ name: "tests", status: "failed" }, { name: "runtime-tests", status: "passed" }],
  });
  assert.deepEqual(testsFromOutcomes({ testOutcome: "skipped" }).ci, []);
});

test("the files listing becomes a diff with headers; patchless files are reported", () => {
  const change = changeFromFiles([
    { filename: "a.txt", status: "added", additions: 1, deletions: 0, patch: "@@ -0,0 +1 @@\n+x" },
    { filename: "img.png", status: "modified", additions: 0, deletions: 0 },
    { filename: "big.json", status: "modified", additions: 5000, deletions: 0 },
  ]);
  assert.match(change.unifiedDiff, /--- \/dev\/null\n\+\+\+ b\/a\.txt/);
  assert.deepEqual(change.truncatedPaths, ["big.json"]);
  assert.deepEqual(change.lineStats, { added: 5001, removed: 0, changedLines: 5001 });
});

test("a review reply splits into reasons and advisories and redacts secrets", () => {
  const review = parseReviewReply(`考えた結果:\n${JSON.stringify({
    findings: [
      { severity: "blocker", path: "a.mjs", message: "null で落ちる" },
      { severity: "advisory", path: "", message: `トークン ${FAKE_TOKEN} が残っています` },
      { severity: "nit", path: "b.mjs", message: "無視される" },
    ],
    needsRuntimeCheck: false,
  })}`);
  assert.deepEqual(review.reasons, ["a.mjs: null で落ちる"]);
  assert.equal(review.advisories.length, 1);
  assert.doesNotMatch(review.advisories[0], /ghp_/);
  assert.equal(review.reviewerOutput, "");
  assert.throws(() => parseReviewReply("所見なし"), /no findings object/);
});
