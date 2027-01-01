---
type: architecture
title: "Aenigma — アーキテクチャ"
service: aenigma
updated: 2026-12-10
---

# Aenigma — アーキテクチャ

## 目的と重視点

学生開発では Revisor (ローカル PR の審査サービス) を動かさない。Revisor が持つ
**レビュースコア** (マージリスクと動作確認要否) と **理解度クイズ** を、GitHub の
pull request と issue の上だけで回せるようにする。

重視するのは次の 3 点。

1. **Revisor と同じ物差し**。同じ変更には同じスコア・同じクイズの形を与える。
   判定ロジックは Aenigma の core を正本にし、Revisor はそれを取り込む。
2. **サーバを持たない**。状態は PR / issue のスレッドに置く (コメントの隠しマーカーと、
   暗号化した正解)。学生側に必要なのはワークフロー 1 本と secret 2 つだけ。
3. **黙って劣化しない**。必要な secret が無い、設計資料が無い、モデルの応答が形を
   満たさない、はすべて step の失敗として名前付きで出す。

## 層

```
src/core/      純粋関数。ネットワーク・ディスク・時計・環境変数に触れない。依存ゼロ。
               Revisor と Action の両方がここを import する。
src/action/    GitHub Actions のアダプタ。入力の検証、GitHub REST、Claude API、
               コメントの描画、コマンド (score / merge-quiz / daily-quiz / grade)。
```

依存の向きは `action → core` のみ。core は action を知らない。

| core モジュール | 責務 | Revisor での元 |
|---|---|---|
| `change-classification.mjs` | 変更の種別・動作面・規模 | `src/change-classification.mjs` |
| `merge-risk.mjs` | マージリスクと動作確認要否の採点 | `src/merge-risk.mjs` (effectiveMergeRisk を除く) |
| `leakage.mjs` | 秘密情報パターンの検出 | `src/leakage.mjs` |
| `quiz-model.mjs` | クイズの形の検査と採点 | `src/quiz-model.mjs` |
| `quiz-prompt.mjs` | 出題プロンプトと応答の読み取り | `src/quiz-prompt.mjs` |
| `quiz-material.mjs` | 題材の組み立てと上限 | `src/quiz-material.mjs` (git 読み取りを除く) |
| `quiz-rotation.mjs` | JST 日付と資料の巡回 | `src/quiz-selection.mjs` (PR 記録に依存する部分を除く) |
| `json-objects.mjs` | 応答文からの JSON 抽出 | `src/plan-advisor.mjs` の parseAdvisorObjects |

Revisor 固有の知識 (Anatomia の anchor 判定、外部保証による動作確認の解除、
PR 記録からのマージクイズ候補選び) は core に入れない。anchor 判定は
`assessMergeRisk` の `hasAnalyzableChangedAnchors` で注入し、外部保証は
`scoreFactors` で再集計する。

## 状態の置き場所

| もの | 置き場所 |
|---|---|
| スコア | PR の sticky コメント。`<!-- aenigma:score {...} -->` に head SHA とスコア |
| クイズ | マージクイズは PR のコメント、デイリーは `aenigma-daily-quiz` ラベルの issue 本文 |
| 正解 | クイズ本文の `<!-- aenigma:quiz {...} -->` に AES-256-GCM で封をした鍵 |
| 回答と成績 | 採点結果コメントの `<!-- aenigma:result {...} -->` |

信用するのは bot が書いたコメントのマーカーだけ。正解の鍵は repository secret
`quiz-secret` から HKDF で導いた鍵で暗号化し、クイズ id を AAD にする。別のクイズへ
写した鍵や secret なしで作った鍵は開かない。

## 外部依存

- `@anthropic-ai/sdk` (Apache-2.0。推移依存は MIT / Apache-2.0 / Unlicense) — Claude API。action 層だけが使う。
- OpenAI は SDK を入れず、`fetch` で Responses API を呼ぶ (`src/action/openai-client.mjs`)。`complete()` の形は Claude と同じで、どちらを使うかは `provider` と登録されているキーで決まる。
- 両方のキーがあるときは `src/action/provider-choice.mjs` が呼ぶ順を決め (`alternate` / `random` / `least-used`)、`src/action/model-pool.mjs` が最初の方の `ProviderError` (残高切れ・キー無効・障害) でもう片方に切り替える。
- `least-used` の使用量は `src/action/usage-ledger.mjs` が、bot の投稿に付けた `<!-- aenigma:usage {...} -->` (月 → プロバイダ → トークン数) から数える。sticky なスコアコメントは更新のたびに前の値へ足していく。
- GitHub REST API — Node 標準の fetch で直接呼ぶ。
