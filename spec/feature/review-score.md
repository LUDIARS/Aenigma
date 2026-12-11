---
type: feature
title: "review-score — PR のレビュースコア"
service: aenigma
status: implemented
related:
  - ../architecture.md
updated: 2026-12-10
---

# review-score — PR のレビュースコア

`mode: score`。pull request ごとにマージリスク (0〜100) と動作確認要否を計算し、
内訳つきの sticky コメントを 1 つだけ保つ。採点は `src/core/merge-risk.mjs` が正本で、
Revisor の `spec/feature/merge-risk.md` と同じ表を使う。

## 入力の対応

Revisor が審査で集める証拠のうち、GitHub Actions の 1 ランで手に入るものだけを使う。

| Revisor の入力 | Aenigma での出所 |
|---|---|
| 変更ファイルと差分 | PR の files 一覧 (patch と追加・削除行数) |
| 情報流出所見 | 追加行への `scanAddedDiffForLeaks` |
| 登録テスト (`ci`) | `test-outcome` (`steps.<id>.outcome`) を `tests` として |
| `runtime: true` の登録テスト | `runtime-test-outcome` を `runtime-tests` として |
| マージブロック理由 | AI レビュー (`review: true`) の `blocker` 所見 |
| 所見 (advisory) | AI レビューの `advisory` 所見 |
| `REVISOR_NEEDS_RUNTIME_CHECK` | AI レビューの `needsRuntimeCheck: true` |
| アーキテクチャ違反・ドメイン・孤立関数 | 使わない (Anatomia が無いので加点しない) |
| 管制プランナーの省略 | 使わない |

`skipped` / `cancelled` のテストは何も走らせていないので、通過の証拠にも失敗にも数えない。

## 振る舞い

- コメントは bot が書いた `aenigma:score` マーカー付きのものを更新し、無ければ作る。
- 秘密情報の候補は規則名と場所だけを出し、値は出さない。
- patch が取れないファイル (バイナリ・巨大差分) は件数と行数だけ数え、その旨を書く。
- `fail-above` を超えたら step を失敗させる。既定では失敗させない (スコアは助言)。
- 出力: `score` / `band` / `runtime-required`。ジョブサマリにも 1 行出す。

## AI レビュー

`review: true` のときだけ Claude に差分を渡す。題材は未信頼データとして JSON で渡し、
blocker は「差分から確かめられる壊れ・漏れ・穴」に限るよう指示する。応答に所見の
オブジェクトが無ければ step を失敗させる (空のレビューを無所見として扱わない)。
所見の本文は秘密パターンを伏せてからコメントに載せる。
