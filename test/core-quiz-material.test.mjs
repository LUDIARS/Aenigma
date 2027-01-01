import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_MATERIAL_CHARS,
  boundDocuments,
  buildDailyMaterial,
  buildMergeMaterial,
  evidencePaths,
  selectDailyPaths,
} from "../src/core/quiz-material.mjs";
import { dayNumber, isQuizDate, jstDate, pickFeatureDocs } from "../src/core/quiz-rotation.mjs";
import { parseQuizReply } from "../src/core/quiz-prompt.mjs";

test("JST date rolls over at 15:00 UTC", () => {
  assert.equal(jstDate(new Date("2026-12-09T14:59:59Z")), "2026-12-09");
  assert.equal(jstDate(new Date("2026-12-09T15:00:00Z")), "2026-12-10");
  assert.equal(isQuizDate("2026-02-30"), false);
  assert.throws(() => dayNumber("bad"), TypeError);
});

test("feature docs rotate deterministically and stay sorted", () => {
  const paths = Array.from({ length: 10 }, (_, index) => `spec/feature/f${index}.md`);
  const first = pickFeatureDocs(paths, "2026-12-10");
  assert.equal(first.length, 6);
  assert.deepEqual(pickFeatureDocs(paths, "2026-12-10"), first);
  assert.notDeepEqual(pickFeatureDocs(paths, "2026-12-11"), first);
  assert.deepEqual([...first].sort(), first);
});

test("daily paths read fixed docs first, then features, then domains", () => {
  const selected = selectDailyPaths([
    "spec/domains/b.domain.json", "src/index.mjs", "spec/feature/x.md", "README.md",
    "spec/architecture.md", "spec/feature/nested/y.md", "spec/domains/a.domain.json",
  ], "2026-12-10");
  assert.deepEqual(selected, [
    "README.md", "spec/architecture.md", "spec/feature/x.md",
    "spec/domains/a.domain.json", "spec/domains/b.domain.json",
  ]);
});

test("material is bounded to the character budget", () => {
  const kept = boundDocuments([
    { path: "a", content: "x".repeat(MAX_MATERIAL_CHARS - 10) },
    { path: "b", content: "y".repeat(100) },
    { path: "c", content: "z" },
  ]);
  assert.equal(kept.length, 2);
  assert.match(kept[1].content, /以下省略/);
});

test("empty material yields null instead of an empty quiz", () => {
  assert.equal(buildDailyMaterial({ repository: "o/r", documents: [{ path: "README.md", content: "  " }] }), null);
  assert.equal(buildMergeMaterial({ repository: "o/r", pullRequest: { number: 1 }, changedFiles: [], diff: "x" }), null);
});

test("merge material cites changed files, daily material cites documents", () => {
  const merge = buildMergeMaterial({
    repository: "o/r",
    pullRequest: { number: 7, title: "機能追加", body: "本文" },
    changedFiles: ["src/a.mjs"],
    diff: "+++ b/src/a.mjs\n+x\n",
  });
  assert.equal(merge.subject, "#7 機能追加");
  assert.deepEqual(evidencePaths(merge), ["src/a.mjs"]);
  const daily = buildDailyMaterial({ repository: "o/r", documents: [{ path: "README.md", content: "# r" }] });
  assert.deepEqual(evidencePaths(daily), ["README.md"]);
});

test("the last questions object in a reply wins", () => {
  const reply = 'まず {"note": 1} を考えました。\n```json\n{"title": "仮", "questions": []}\n```\n{"title": "本番\\n題", "questions": [1]}';
  assert.deepEqual(parseQuizReply(reply), { title: "本番 題", questions: [1] });
  assert.equal(parseQuizReply("JSON なし"), null);
});
