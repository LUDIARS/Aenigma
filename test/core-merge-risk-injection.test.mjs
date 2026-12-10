import assert from "node:assert/strict";
import test from "node:test";
import { classifyChange } from "../src/core/change-classification.mjs";
import { assessMergeRisk, scoreFactors } from "../src/core/merge-risk.mjs";

const codeChange = classifyChange({ changedPaths: ["src/feature.mjs"], unifiedDiff: "+a\n" });
const missingDomain = { domain: { hasTargetDomain: false } };

function pointsFor(risk, code) {
  return risk.factors.filter((factor) => factor.code === code).reduce((total, factor) => total + factor.points, 0);
}

test("a missing domain is priced when the injected anchor predicate holds", () => {
  const risk = assessMergeRisk({ classification: codeChange, analysis: missingDomain, runtimeVerification: { required: false, score: 0 } });
  assert.equal(pointsFor(risk, "missing_domain"), 20);
});

test("the caller's anchor predicate can withdraw the missing-domain factor", () => {
  const risk = assessMergeRisk({
    classification: codeChange,
    analysis: missingDomain,
    runtimeVerification: { required: false, score: 0 },
    hasAnalyzableChangedAnchors: () => false,
  });
  assert.equal(pointsFor(risk, "missing_domain"), 0);
});

test("without an analysis no domain factor appears at all", () => {
  const risk = assessMergeRisk({ classification: codeChange, runtimeVerification: { required: false, score: 0 } });
  assert.equal(pointsFor(risk, "missing_domain"), 0);
});

test("scoreFactors re-sums and clamps instead of subtracting from a stored score", () => {
  const rescored = scoreFactors([
    { code: "leakage", points: 100, detail: "" },
    { code: "diff_size", points: 18, detail: "" },
  ]);
  assert.equal(rescored.score, 100);
  assert.equal(scoreFactors([{ code: "diff_size", points: 18, detail: "" }]).band, "low");
});

test("given line counts replace a missing diff for the size factor", () => {
  const classification = classifyChange({
    changedPaths: ["src/a.mjs"],
    lineStats: { added: 300, removed: 0, changedLines: 300 },
  });
  assert.equal(classification.changedLines, 300);
});
