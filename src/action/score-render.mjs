// The sticky pull request comment that shows the score and every factor behind it.

import { marker } from "./comment-markers.mjs";

const BAND_ICON = { low: "🟢", moderate: "🟡", high: "🟠", critical: "🔴" };
const MAX_LISTED_FINDINGS = 20;

// Table-safe, single-line, and `@name` broken so model text cannot ping an account.
function cell(text) {
  return String(text).replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").replace(/@/g, "@\u200b");
}

function factorRows(factors) {
  if (factors.length === 0) return ["| (なし) | 0 | 加点要因はありません |"];
  return factors.map((factor) => `| \`${factor.code}\` | ${factor.points > 0 ? "+" : ""}${factor.points} | ${cell(factor.detail)} |`);
}

export function renderScoreComment({ assessment, review, headSha, truncatedPaths = [] }) {
  const { mergeRisk, runtimeVerification, classification, leakage } = assessment;
  const lines = [
    marker("score", {
      v: 1,
      head: headSha,
      score: mergeRisk.score,
      band: mergeRisk.band,
      runtimeRequired: runtimeVerification.required,
      reviewed: assessment.reviewed,
    }),
    `## ${BAND_ICON[mergeRisk.band] ?? ""} レビュースコア ${mergeRisk.score} / 100 (リスク${mergeRisk.bandLabel})`,
    "",
    `動作確認: **${runtimeVerification.required ? "必要" : "不要"}** (要否スコア ${runtimeVerification.score})` +
      ` ・ 変更 ${classification.changedFiles} ファイル / ${classification.changedLines} 行` +
      ` ・ 種別 ${classification.kinds.join("/") || "(なし)"}`,
    "",
    "### マージリスクの内訳",
    "",
    "| 要因 | 点 | 内容 |",
    "|---|---:|---|",
    ...factorRows(mergeRisk.factors),
    "",
    "<details><summary>動作確認要否の内訳</summary>",
    "",
    "| 要因 | 点 | 内容 |",
    "|---|---:|---|",
    ...factorRows(runtimeVerification.factors),
    "",
    "</details>",
  ];
  if (leakage.totalFindings > 0) {
    lines.push(
      "",
      `### ⚠️ 秘密情報の候補 ${leakage.totalFindings} 件`,
      "",
      "値は表示しません。該当行を確認し、本物の秘密ならローテーションしてから履歴から消してください。",
      "",
      ...leakage.findings.map((finding) => `- \`${finding.rule}\` — ${cell(finding.path)}:${finding.line}`),
    );
  }
  if (review) {
    lines.push("", "### AI レビューの所見", "");
    if (review.findings.length === 0) lines.push("所見はありません。");
    for (const finding of review.findings.slice(0, MAX_LISTED_FINDINGS)) {
      const label = finding.severity === "blocker" ? "🚫 blocker" : "💡 advisory";
      lines.push(`- ${label}${finding.path ? ` \`${cell(finding.path)}\`` : ""} — ${cell(finding.message)}`);
    }
    if (review.needsRuntimeCheck) {
      lines.push("", `動作確認を求める理由: ${cell(review.runtimeReason || "(理由の記載なし)")}`);
    }
  }
  if (truncatedPaths.length > 0) {
    lines.push(
      "",
      `差分本文が取得できなかったファイル ${truncatedPaths.length} 件 (バイナリまたは大きすぎる差分) は、件数と行数だけを数えています。`,
    );
  }
  lines.push(
    "",
    `<sub>Aenigma ・ head \`${String(headSha).slice(0, 7)}\` ・ スコアは決定的に計算され、内訳の要因の合計です (0〜100 で打ち切り)。</sub>`,
  );
  return lines.join("\n");
}

export function renderScoreSummary({ assessment }) {
  const { mergeRisk, runtimeVerification } = assessment;
  return `### Aenigma レビュースコア: ${mergeRisk.score} / 100 (${mergeRisk.bandLabel}) ・ 動作確認 ${runtimeVerification.required ? "必要" : "不要"}`;
}
