// `aenigma precheck`: the score a pull request would get, computed locally before
// it is opened, with the same core and the same report as the Action's score mode.

import { readFile } from "node:fs/promises";
import { parseReviewReply } from "../action/review-prompt.mjs";
import { assessPullRequest } from "../action/score-assessment.mjs";
import { renderScoreComment } from "../action/score-render.mjs";
import { collectLocalChange } from "./local-change.mjs";
import { USAGE, parsePrecheckArgs } from "./precheck-args.mjs";

const MARKER_LINE = /^<!-- aenigma:score .* -->\n/;

export async function runPrecheck(argv, { cwd = process.cwd(), out = process.stdout, read = readFile } = {}) {
  const options = parsePrecheckArgs(argv);
  if (options.help) {
    out.write(`${USAGE}\n`);
    return 0;
  }
  const local = await collectLocalChange({ cwd, base: options.base });
  if (local.change.changedPaths.length === 0) {
    out.write(`${local.base} からの変更がありません。\n`);
    return 0;
  }
  const review = options.reviewFile ? parseReviewReply(await read(options.reviewFile, "utf8")) : null;
  const assessment = assessPullRequest({
    change: local.change,
    review,
    testOutcome: options.testOutcome,
    runtimeTestOutcome: options.runtimeTestOutcome,
  });
  if (options.json) {
    out.write(`${JSON.stringify({
      base: local.base,
      mergeBase: local.mergeBase,
      score: assessment.mergeRisk.score,
      band: assessment.mergeRisk.band,
      runtimeRequired: assessment.runtimeVerification.required,
      mergeRisk: assessment.mergeRisk,
      runtimeVerification: assessment.runtimeVerification,
      leakage: assessment.leakage,
      changedFiles: assessment.classification.changedFiles,
      changedLines: assessment.classification.changedLines,
      kinds: assessment.classification.kinds,
      truncatedPaths: local.change.truncatedPaths,
    }, null, 2)}\n`);
  } else {
    const report = renderScoreComment({
      assessment,
      review,
      headSha: `${local.base} との差分`,
      truncatedPaths: local.change.truncatedPaths,
    });
    out.write(`${report.replace(MARKER_LINE, "")}\n`);
  }
  if (options.failAbove !== null && assessment.mergeRisk.score > options.failAbove) return 1;
  return 0;
}
