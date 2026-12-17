# Aenigma

*aenigma* — ラテン語で「謎かけ」。

Revisor の **レビュースコア** と **理解度クイズ** を、GitHub Actions だけで回す。
学生開発のように Revisor を立てない現場向け。判定ロジック (`src/core/`) は
Revisor と共有する正本で、Revisor はこれを取り込む。

| mode | 契機 | すること |
|---|---|---|
| `score` | `pull_request` | マージリスク 0〜100 と動作確認要否を内訳つきで sticky コメント |
| `merge-quiz` | `pull_request` (`closed`) | 高スコアでマージされた PR に、変更の設計と実装を問う 10 問クイズ |
| `daily-quiz` | `schedule` | 設計資料 (`README.md` / `spec/`) から 1 日 1 件のクイズ issue |
| `grade` | `issue_comment` | `/answer ABCDABCDAB` を採点して結果を返信 |

## 使い方

1. repository secret を 2 つ登録する。
   - `ANTHROPIC_API_KEY` — Claude API キー (AI レビューとクイズ生成)。
     代わりに `OPENAI_API_KEY` (OpenAI API キー) でもよい。登録されている方を使い、両方あれば Anthropic
   - `AENIGMA_QUIZ_SECRET` — 16 文字以上のランダムな文字列 (正解の暗号化鍵)
2. [`examples/workflows/aenigma.yml`](examples/workflows/aenigma.yml) を
   `.github/workflows/` にコピーし、`test` step を自分のテストに置き換える。

```yaml
- uses: LUDIARS/Aenigma@v1
  with:
    mode: score
    test-outcome: ${{ steps.test.outcome }}
    review: true
    anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
    openai-api-key: ${{ secrets.OPENAI_API_KEY }}
```

ワークフローには `pull-requests: write` と `issues: write` の権限が要る。
ランナーには Node.js 20 以上が要る (GitHub ホストのランナーには入っている)。

### スコアの読み方

スコアは決定的で、内訳の要因の合計 (0〜100 で打ち切り)。帯は
低 ≤20 / 中 ≤45 / 高 ≤75 / 重大。主な要因:

| 要因 | 点 |
|---|---|
| 秘密情報の候補 / AI レビューの blocker | 100 |
| テストの失敗 (`test-outcome: failure`) | 40 |
| 人による動作確認が必要 | 20 |
| 変更種別 (infra 14 / config 8 / code 6 / test 2 / docs 0) | 最大 14 |
| 差分規模 (150 行ごと +3、5 ファイルごと +2) | 最大 18 |
| AI レビューの advisory | 2/件 (最大 6) |

動作確認要否は migration 35 / entrypoint 30 / UI 25 / infra 20 などの加点で、25 以上なら
「必要」。`runtime-test-outcome: success` (製品を実際に動かすテストの通過) で最大 40 下がる。
表の全体は [`spec/feature/review-score.md`](spec/feature/review-score.md)。

### クイズの答え方

クイズのコメント (または issue) に返信する。

```
/answer ABCDABCDAB
```

`/answer 1A 2C 3B ...` の形でもよい。最初の回答が成績になり、2 回目以降は再挑戦として
記録される。正解はクイズ本文に暗号化して埋め込まれていて、`AENIGMA_QUIZ_SECRET` を
知らなければ開けない。

## PR を出す前の事前チェック

同じ採点を手元で先に走らせられる。秘密情報の混入やテスト失敗を PR に出る前に直すため。

```sh
npx --yes github:LUDIARS/Aenigma#v1 precheck --base origin/main --test-outcome success
```

| option | 説明 |
|---|---|
| `--base <ref>` | 比較先 (既定 `origin/HEAD`) |
| `--test-outcome` / `--runtime-test-outcome` | テストの結果 `success` / `failure` / `skipped` |
| `--review <file>` | AI レビューの所見 JSON (Action の review と同じ形) |
| `--fail-above <n>` | スコアが n を超えたら終了コード 1 |
| `--json` | JSON で出力 |

コミット済み・未コミット・未追跡のファイルをすべて「これから出す PR」として数える。

### Claude Code のスキル

[`skills/aenigma-precheck/`](skills/aenigma-precheck/SKILL.md) を自分のリポの
`.claude/skills/aenigma-precheck/` にコピーすると、「PR 出して」「push して」と頼んだときに
Claude Code がテストを走らせ、AI レビューを自分で行い、`precheck` でスコアを出して、
直すべき点を説明してから PR に進む。

## 入力

| input | 既定 | 説明 |
|---|---|---|
| `mode` | (必須) | `score` / `merge-quiz` / `daily-quiz` / `grade` |
| `github-token` | `github.token` | コメント・issue の読み書き |
| `anthropic-api-key` | | Claude API キー。quiz 系と `review: true` では、これか `openai-api-key` が必須 |
| `openai-api-key` | | OpenAI API キー。`anthropic-api-key` の代わりに使える |
| `provider` | `auto` | `auto` / `anthropic` / `openai` / `alternate` / `random` / `least-used`。`auto` は登録されているキーを使い、両方あれば Anthropic。`alternate` は実行番号で交互、`random` は毎回ランダム、`least-used` はこの repo で今月使ったトークンが少ない方 (下記) |
| `fallback` | `true` | 両方のキーがあるとき、選んだ方が応答できなければ (残高切れ・キー無効・障害) もう片方でやり直す。拒否や形式の崩れた応答ではやり直さない |
| `model` | `claude-opus-5-5` | Claude を使うときのモデル |
| `openai-model` | `gpt-6.2-sol` | OpenAI を使うときのモデル |
| `review` | `false` | AI レビューの所見をスコアに入れる |
| `review-effort` / `quiz-effort` | `high` / `medium` | Claude の effort |
| `test-outcome` / `runtime-test-outcome` | | テスト step の outcome |
| `fail-above` | | スコアがこれを超えたら step を失敗させる |
| `quiz-min-score` | `100` | merge-quiz を出す最低スコア (0 で全マージ) |
| `quiz-secret` | | 正解の暗号化鍵 (16 文字以上) |
| `reveal-answers` | `true` | 採点結果に正解と解説を載せる |
| `audience` | `サービス` | 出題プロンプト内の対象名 |
| `date` | JST の今日 | daily-quiz の出題日 |

出力: `score` / `band` / `runtime-required` / `quiz-posted` / `quiz-id` / `correct` / `retake`。

## Revisor からの取り込み

core は依存ゼロの ESM で、`@ludiars/aenigma/core` として公開する。

```js
import { assessMergeRisk, classifyChange, validateQuestions } from "@ludiars/aenigma/core";
```

Revisor 固有の判断は引数で渡す (`assessMergeRisk({ ..., hasAnalyzableChangedAnchors })`)。
外部保証による動作確認の解除は、要因を差し替えて `scoreFactors` で再集計する。
対応表は [`spec/architecture.md`](spec/architecture.md)。

## 開発

```sh
npm ci
npm run check   # 全モジュールの読み込み確認
npm test
```

## ライセンス

MIT

## 2 つのプロバイダを使い分ける

`anthropic-api-key` と `openai-api-key` の両方を渡すと、`provider` で使い分けられます。

- `alternate`: 実行番号 (`GITHUB_RUN_NUMBER`) の偶奇で交互に使います。
- `random`: 毎回ランダムに選びます。
- `least-used`: この repo で今月 (UTC) 使ったトークンが少ない方を選びます。Aenigma はモデルを呼んだ後に書くコメントと issue に、月ごと・プロバイダごとのトークン数を隠しマーカーで残し、`least-used` は今月更新された bot の投稿からそれを合計します。外部の保存先は使いません。数えるのはその repo の中だけで、ほかの repo や API キーの残高は見ません。読めなかったときは `alternate` と同じに選びます。

Anthropic も OpenAI も、API キーから残高を読む公開の手段がないため、残高そのものでは選べません。`fallback` が `true` (既定) なら、残高切れなどで片方が応答できないとき、その実行はもう片方でやり直します。

