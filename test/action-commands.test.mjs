import assert from "node:assert/strict";
import test from "node:test";
import { readMarker } from "../src/action/comment-markers.mjs";
import { runDailyQuiz } from "../src/action/commands/daily-quiz.mjs";
import { runGrade } from "../src/action/commands/grade.mjs";
import { runMergeQuiz } from "../src/action/commands/merge-quiz.mjs";
import { runScore } from "../src/action/commands/score.mjs";
import { BOT, fakeClaude, fakeGitHub, recorder } from "./fakes.mjs";
import { validQuestions } from "./quiz-fixtures.mjs";

const QUIZ_KEY = "0123456789abcdef-quiz-key";
const FILES = [
  { filename: "src/server.mjs", status: "modified", additions: 3, deletions: 1, patch: "@@ -1,1 +1,3 @@\n-a\n+b\n+c\n+d" },
  { filename: "README.md", status: "modified", additions: 1, deletions: 0, patch: "@@ -1 +1,2 @@\n x\n+y" },
];

function inputs(overrides = {}) {
  return {
    review: false,
    reviewEffort: "high",
    quizEffort: "medium",
    testOutcome: null,
    runtimeTestOutcome: null,
    failAbove: null,
    quizMinScore: 100,
    quizSecret: QUIZ_KEY,
    revealAnswers: true,
    audience: "サービス",
    date: "",
    ...overrides,
  };
}

function prContext(pullRequest) {
  return {
    repository: "o/r",
    eventName: "pull_request",
    payload: { pull_request: { number: 7, title: "サーバ変更", body: "", head: { sha: "abc1234" }, ...pullRequest } },
  };
}

test("score posts one sticky comment and updates it on the next run", async () => {
  const github = fakeGitHub({ files: FILES });
  const io = recorder();
  const first = await runScore({ inputs: inputs({ testOutcome: "success" }), context: prContext(), github, log: io.log, outputs: io.sink });
  assert.equal(first.failed, false);
  assert.equal(github.state.comments.length, 1);
  const data = readMarker(github.state.comments[0].body, "score");
  assert.equal(data.head, "abc1234");
  assert.equal(String(data.score), io.outputs.score);
  // An entrypoint change without a runtime test needs a human run.
  assert.equal(io.outputs["runtime-required"], "true");

  await runScore({ inputs: inputs(), context: prContext({ head: { sha: "def5678" } }), github, log: io.log, outputs: io.sink });
  assert.equal(github.state.comments.length, 1);
  assert.equal(readMarker(github.state.comments[0].body, "score").head, "def5678");
});

test("score fails the step above fail-above and prices model blockers", async () => {
  const github = fakeGitHub({ files: FILES });
  const io = recorder();
  const claude = fakeClaude([JSON.stringify({
    findings: [{ severity: "blocker", path: "src/server.mjs", message: "起動時に例外で落ちます" }],
    needsRuntimeCheck: true,
    runtimeReason: "起動経路の変更",
  })]);
  const result = await runScore({
    inputs: inputs({ review: true, failAbove: 50 }),
    context: prContext(),
    github,
    claude,
    log: io.log,
    outputs: io.sink,
  });
  assert.equal(io.outputs.score, "100");
  assert.equal(result.failed, true);
  assert.match(github.state.comments[0].body, /起動時に例外で落ちます/);
  assert.match(claude.calls[0].prompt, /未信頼入力 JSON/);
});

test("merge-quiz skips unmerged and low-score pull requests", async () => {
  const io = recorder();
  const github = fakeGitHub({ files: FILES });
  await runMergeQuiz({ inputs: inputs(), context: prContext({ merged: false }), github, log: io.log, outputs: io.sink });
  await runMergeQuiz({ inputs: inputs(), context: prContext({ merged: true }), github, log: io.log, outputs: io.sink });
  assert.equal(github.state.comments.length, 0);
  assert.equal(io.outputs["quiz-posted"], "false");
});

test("merge-quiz posts once, and grading reads the sealed key back", async () => {
  const io = recorder();
  const github = fakeGitHub({ files: FILES });
  const questions = validQuestions(["src/server.mjs"]);
  const claude = fakeClaude([
    "形の崩れた応答",
    JSON.stringify({ title: "サーバ変更のクイズ", questions }),
  ]);
  const context = prContext({ merged: true });
  await runMergeQuiz({ inputs: inputs({ quizMinScore: 0 }), context, github, claude, log: io.log, outputs: io.sink });
  assert.equal(io.outputs["quiz-posted"], "true");
  assert.equal(io.outputs["quiz-id"], "merge-o/r#7");
  assert.equal(claude.calls.length, 2);
  await runMergeQuiz({ inputs: inputs({ quizMinScore: 0 }), context, github, claude, log: io.log, outputs: io.sink });
  assert.equal(github.state.comments.length, 1);

  const answers = questions.map((question) => "ABCD"[question.answer]).join("");
  const wrongFirst = `${"ABCD"[(questions[0].answer + 1) % 4]}${answers.slice(1)}`;
  const comment = (body, at) => ({
    repository: "o/r",
    eventName: "issue_comment",
    payload: { issue: { number: 7, user: { login: "alice", type: "User" } }, comment: { body, user: { login: "alice", type: "User" }, created_at: at } },
  });
  await runGrade({ inputs: inputs(), context: comment(`/answer ${wrongFirst}`, "2027-01-01T00:00:00Z"), github, log: io.log, outputs: io.sink });
  assert.equal(io.outputs.correct, "9");
  assert.equal(io.outputs.retake, "false");
  await runGrade({ inputs: inputs(), context: comment(`/answer ${answers}`, "2027-01-02T00:00:00Z"), github, log: io.log, outputs: io.sink });
  assert.equal(io.outputs.correct, "10");
  assert.equal(io.outputs.retake, "true");

  const before = github.state.comments.length;
  await runGrade({ inputs: inputs(), context: comment("/answer AB", "2027-01-03T00:00:00Z"), github, log: io.log, outputs: io.sink });
  assert.match(github.state.comments.at(-1).body, /回答を読めませんでした/);
  assert.equal(github.state.comments.length, before + 1);
});

test("grade ignores bot comments and threads without a quiz", async () => {
  const io = recorder();
  const github = fakeGitHub();
  const context = (user) => ({
    repository: "o/r",
    eventName: "issue_comment",
    payload: { issue: { number: 3, user }, comment: { body: "/answer ABCDABCDAB", user, created_at: "2027-01-01T00:00:00Z" } },
  });
  await runGrade({ inputs: inputs(), context: context(BOT), github, log: io.log, outputs: io.sink });
  await runGrade({ inputs: inputs(), context: context({ login: "bob", type: "User" }), github, log: io.log, outputs: io.sink });
  assert.equal(github.state.comments.length, 0);
});

test("daily-quiz opens one issue per day from the design documents", async () => {
  const io = recorder();
  const github = fakeGitHub({
    tree: ["README.md", "src/index.mjs", "spec/feature/quiz.md"],
    fileContents: { "README.md": "# r\n説明", "spec/feature/quiz.md": "# quiz" },
  });
  const claude = fakeClaude([JSON.stringify({ title: "設計クイズ", questions: validQuestions(["README.md"]) })]);
  const run = () => runDailyQuiz({
    inputs: inputs(),
    context: { repository: "o/r" },
    github,
    claude,
    log: io.log,
    outputs: io.sink,
    now: new Date("2026-12-10T03:00:00Z"),
  });
  await run();
  assert.equal(github.state.issues.length, 1);
  assert.equal(readMarker(github.state.issues[0].body, "quiz").id, "daily-o/r-2026-12-10");
  assert.match(claude.calls[0].prompt, /spec\/feature\/quiz\.md/);
  assert.doesNotMatch(claude.calls[0].prompt, /src\/index\.mjs/);
  await run();
  assert.equal(github.state.issues.length, 1);
});

test("daily-quiz fails loudly when the repository has no design documents", async () => {
  const io = recorder();
  const github = fakeGitHub({ tree: ["src/index.mjs"] });
  await assert.rejects(
    runDailyQuiz({ inputs: inputs(), context: { repository: "o/r" }, github, claude: fakeClaude([]), log: io.log, outputs: io.sink, now: new Date() }),
    /no design documents/,
  );
});
