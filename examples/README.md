# ワークフローのサンプル

使うものを 1 つ選び、自分のリポの `.github/workflows/` にコピーする。

| ファイル | 向き | 必要な secret |
|---|---|---|
| [`aenigma-score-only.yml`](workflows/aenigma-score-only.yml) | まず試す。スコアだけ (AI なし) | なし |
| [`aenigma-node.yml`](workflows/aenigma-node.yml) | Node.js / Web。`npm test` と E2E の結果を入れる | `ANTHROPIC_API_KEY` か `OPENAI_API_KEY`, `AENIGMA_QUIZ_SECRET` |
| [`aenigma-unity.yml`](workflows/aenigma-unity.yml) | Unity。EditMode / PlayMode テストの結果を入れる | 上の 2 つ + `UNITY_LICENSE`, `UNITY_EMAIL`, `UNITY_PASSWORD` |
| [`aenigma.yml`](workflows/aenigma.yml) | 言語を問わない雛形。テスト step を自分で書く | `ANTHROPIC_API_KEY` か `OPENAI_API_KEY`, `AENIGMA_QUIZ_SECRET` |

PR を出す前に手元で同じ採点をしたいときは、`npx --yes github:LUDIARS/Aenigma#v1 precheck`
か、Claude Code のスキル [`skills/aenigma-precheck`](../skills/aenigma-precheck/SKILL.md) を使う。

## secret の登録

リポの **Settings → Secrets and variables → Actions → New repository secret**。

- `ANTHROPIC_API_KEY` — Claude Console (https://console.anthropic.com) で発行した API キー
- `OPENAI_API_KEY` — OpenAI Platform (https://platform.openai.com) で発行した API キー。
  `ANTHROPIC_API_KEY` の代わりに使える。どちらか片方を登録すればよく、両方あるときは Anthropic を使う
  (ワークフローで `provider: openai` を指定すれば OpenAI を使う)。
- `AENIGMA_QUIZ_SECRET` — 16 文字以上のランダムな文字列。例: `openssl rand -base64 32` の出力。
  変えると、それより前に出したクイズは採点できなくなる。

## 動きの確認

1. PR を開くと、スコアのコメントが付く。
2. `quiz-min-score` 以上のスコアの PR をマージすると、その PR にクイズが付く。
3. Actions タブから `Aenigma` を `Run workflow` すると、その日のデイリークイズ issue が立つ。
4. クイズに `/answer ABCDABCDAB` と返信すると、採点結果が返ってくる。

`quiz-min-score` はサンプルでは 45 (リスク「中」を超えたら出題) にしている。
Revisor と同じ「止めるべきだった変更だけ」にするなら 100、全マージで出すなら 0。
