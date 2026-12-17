// Turns what one workflow run knows about a pull request into the core's inputs
// and returns the scored result. Pure: the run fetches, this decides.

import { classifyChange } from "../core/change-classification.mjs";
import { scanAddedDiffForLeaks } from "../core/leakage.mjs";
import { assessMergeRisk, assessRuntimeVerification } from "../core/merge-risk.mjs";

const TEST_CASE = "tests";
const RUNTIME_TEST_CASE = "runtime-tests";

// A workflow step outcome as a registered-test result. `skipped`/`cancelled`
// ran nothing, so they are neither evidence nor a failure.
function ciStatus(outcome) {
  if (outcome === "success") return "passed";
  if (outcome === "failure") return "failed";
  return null;
}

/**
 * Registered tests as Revisor models them: the caller's test step and, when
 * given, a runtime (product-exercising) test step.
 */
export function testsFromOutcomes({ testOutcome, runtimeTestOutcome }) {
  const testCases = [];
  const ci = [];
  if (testOutcome) {
    testCases.push({ name: TEST_CASE, runtime: false });
    const status = ciStatus(testOutcome);
    if (status) ci.push({ name: TEST_CASE, status });
  }
  if (runtimeTestOutcome) {
    testCases.push({ name: RUNTIME_TEST_CASE, runtime: true });
    const status = ciStatus(runtimeTestOutcome);
    if (status) ci.push({ name: RUNTIME_TEST_CASE, status });
  }
  return { testCases, ci };
}

export function assessPullRequest({ change, review = null, testOutcome = null, runtimeTestOutcome = null }) {
  const classification = classifyChange({
    changedPaths: change.changedPaths,
    unifiedDiff: change.unifiedDiff,
    lineStats: change.lineStats,
  });
  const leakage = scanAddedDiffForLeaks(change.unifiedDiff);
  const { testCases, ci } = testsFromOutcomes({ testOutcome, runtimeTestOutcome });
  const runtimeVerification = assessRuntimeVerification({
    classification,
    testCases,
    ci,
    reviewerOutput: review?.reviewerOutput ?? "",
  });
  const mergeRisk = assessMergeRisk({
    classification,
    reasons: review?.reasons ?? [],
    advisories: review?.advisories ?? [],
    leakage,
    ci,
    runtimeVerification,
    docsOnly: classification.docsOnly,
  });
  return { classification, leakage, runtimeVerification, mergeRisk, reviewed: review !== null };
}
