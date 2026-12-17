---
type: feature
title: "quiz — 理解度クイズ (GitHub 版)"
service: aenigma
status: implemented
related:
  - ../architecture.md
  - ./review-score.md
updated: 2026-12-10
---

# quiz — 理解度クイズ (GitHub 版)

Revisor の service-quiz (`spec/feature/service-quiz.md`) を GitHub の上で回す版。
問題の形・生成・採点の規則は core を共有するので同じ (SPEC-SERVICE-QUIZ-SHAPE /
GENERATION / ATTEMPT)。違うのは題材の取り方、出題の場所、正解の保管。

## 種類

### マージ差分 (`mode: merge-quiz`)

- 契機は `pull_request` の `closed`。マージされていなければ何もしない。
- スコアは sticky コメントの値を使う (マージされた head と一致するときだけ)。
  一致しなければ同じ差分の決定的スコアを計算し直す。
- スコアが `quiz-min-score` (既定 100、Revisor と同じ) 以上ならクイズを PR に投稿する。
- クイズ id は `merge-<owner>/<repo>#<番号>`。1 PR 1 件。既にあれば何もしない。
- 題材は PR のタイトル・本文 (8,000 文字まで)、変更ファイル一覧、差分 (60,000 文字まで)。

### デイリー (`mode: daily-quiz`)

- 契機は `schedule` / `workflow_dispatch`。日付は JST (`date` で上書き可)。
- 題材は既定ブランチの `README.md`・`spec/architecture.md`・`spec/feature/*.md`
  (通し日数で最大 6 本を巡回)・`spec/domains/*.domain.json` (12 本まで)。
- `aenigma-daily-quiz` ラベルの issue を 1 日 1 件開く。id は `daily-<owner>/<repo>-<日付>`。
- 資料が 1 本も無ければ step を失敗させる (Revisor は次のリポへ回すが、Action は
  1 リポしか見ないので、設定の不足として人に知らせる)。

## 生成

- Claude (`model`、既定 `claude-opus-5-5`、adaptive thinking、`quiz-effort` 既定 medium)。
- 応答を `validateQuestions` (10 問・4 択・両カテゴリ 3 問以上・根拠は題材内) と
  `scanTextForLeaks` にかけ、落ちたら作り直す。3 回で打ち切って step を失敗させる。
- 拒否 (`stop_reason: refusal`) には、対応モデルでサーバ側フォールバックを使う。

## 正解の保管

GitHub Actions にはラン間の保存先が無いので、正解・解説・根拠をクイズ本文に
暗号化して埋め込む。

- 鍵: `HKDF-SHA256(quiz-secret, salt="aenigma-answer-key-v1", info="quiz:<id>")`
- 暗号: AES-256-GCM、IV 12 バイト、AAD はクイズ id
- 書式: `v1.<iv base64url>.<暗号文+tag base64url>`

secret を変えると、それ以前のクイズは採点できなくなる。

## 回答と採点 (`mode: grade`)

- 契機は `issue_comment` の `created`。本文が `/answer` で始まるものだけを読む。
  bot のコメントは読まない (自分の返信で採点が回り続けないため)。
- 形: `/answer ABCDABCDAB`、`/answer A B C ...`、`/answer 1 2 3 ...` (1〜4)、
  `/answer 1A 2C 3B ...`。10 問ぶん揃わなければ理由を返信する。
- 採点対象は、そのスレッドで回答より前に出た最新のクイズ。
- 同じ人の 2 回目以降は `retake` として記録し、成績は最初の回答を正とする。
- `reveal-answers: false` なら正誤だけを返し、正解と解説は出さない。

## 非目標

- 回答の有無・点数でマージを止めない (SPEC-SERVICE-QUIZ-ADVISORY と同じ)。
- 成績の集計画面は持たない。結果コメントのマーカーを集計すれば取り出せる。
- 正解を公開した後の答え写しは防がない。最初の回答を成績にすることで影響を抑える。
