---
name: aenigma-precheck
description: PR を出す前・push する前に、いまのブランチの変更を Aenigma のレビュースコア (GitHub Action と同じ計算) で事前チェックし、秘密情報の混入・テスト失敗・高リスク要因を直してから出す。「PR 出して」「push して」「レビュー前に確認して」「スコア見て」と言われたとき、または PR を作る直前に使う。
---

# aenigma-precheck — PR 前の事前チェック

このリポジトリの PR には GitHub Actions の Aenigma がレビュースコア (0〜100) を付ける。
同じ計算を手元で先に走らせ、PR に出る前に直せるものを直す。スコアは助言であり、
数字を下げるために必要な変更を削ったり、テストを消したりしてはいけない。

## 手順

### 0. 導入の確認 (初回だけ)

`.github/workflows/` に `uses: LUDIARS/Aenigma@v1` を含むワークフローがあり、
`permissions` に `pull-requests: write` と `issues: write` があるかを見る。無ければ
https://github.com/LUDIARS/Aenigma/tree/main/examples の雛形を勧める (勝手に追加しない)。
secret (`ANTHROPIC_API_KEY` か `OPENAI_API_KEY` / `AENIGMA_QUIZ_SECRET`) は手元からは見えないので、
登録済みかを利用者に確認するだけにする。

### 1. 比較先を決める

PR を出す先のブランチ (普通は `origin/main`)。`git fetch origin` で最新にしてから使う。

### 2. テストを実行する

プロジェクトのテストを実行し、結果を覚えておく。

- 単体テスト (例: `npm test`、Unity の EditMode テスト) → 通れば `success`、落ちれば `failure`
- 製品を実際に動かすテスト (例: E2E、Unity の PlayMode テスト) があれば同じく
- テストが無い・実行できないときは渡さない (テストが無いこと自体がスコアに出る)

テストが落ちたら、先に直すかどうかを利用者に聞く。黙って先へ進まない。

### 3. AI レビューを自分で行う

`git diff <merge-base>` と未追跡ファイルを読み、GitHub 側の AI レビューと同じ基準で所見を作る。

- **blocker**: このままマージすると壊れる・データを失う・秘密が漏れる・セキュリティ上の穴が開く、
  と差分から確かめられるもの。推測だけのものは blocker にしない。
- **advisory**: 直した方がよい点 (読みにくさ、テスト不足、境界条件の見落とし)。
- **needsRuntimeCheck**: 差分のテストだけでは動作を保証できず、人が実際に動かして確かめる必要があるとき true。

所見を一時ファイル (リポジトリの外、例: OS の一時フォルダ) に JSON で書く。message に秘密の値を写さない。

```json
{"findings": [{"severity": "blocker", "path": "src/a.ts", "message": "..."}], "needsRuntimeCheck": false, "runtimeReason": ""}
```

### 4. スコアを計算する

```sh
npx --yes github:LUDIARS/Aenigma#v1 precheck --base origin/main \
  --test-outcome success \
  --runtime-test-outcome success \
  --review <所見 JSON のパス>
```

テストを実行していなければ `--test-outcome` / `--runtime-test-outcome` を付けない。
所見が無ければ `--review` を付けない。`--json` で機械向けの出力になる。

### 5. 結果を読んで伝える

内訳の要因ごとに、何をすれば下がるか (または下げるべきでないか) を利用者に説明する。

| 要因 | 対応 |
|---|---|
| `leakage` (秘密情報の候補) | **最優先で止める。** 値を消し、本物の鍵ならローテーションを利用者に頼む。コミット済みなら履歴からも消す必要があると伝える |
| `blocking_reasons` | blocker を直す。直せないなら PR 本文に理由を書くよう勧める |
| `failed_tests` | テストを直す |
| `runtime_verification` | 実際に動かして確かめた手順と結果を PR 本文に書くよう勧める。動かすテストを足せるならそれが一番よい |
| `diff_size` | 無関係な変更が混ざっていれば分ける。必要な大きさなら分けなくてよい |
| `change_surface` | 変更の種類で決まる点数なので、下げる必要はない |
| `advisories` | 直せるものは直す |

### 6. 判断を利用者に返す

スコア・帯・動作確認の要否・直したことをまとめ、PR を出してよいかを利用者に確認する。
リスクが「高」(46 以上) なら、直してから出すか、そのまま出して理由を PR に書くかを選んでもらう。

## 注意

- 計算は Action の `score` と同じだが、GitHub 側の AI レビューは別に走るので最終スコアは変わりうる。
- 所見 JSON はリポジトリに置かない・コミットしない。
- このスキルは PR を作ったり push したりしない。それは利用者の確認の後で行う。
