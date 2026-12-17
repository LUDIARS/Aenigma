// Command-line arguments of `aenigma precheck`.

const OUTCOMES = new Set(["success", "failure", "skipped", "cancelled"]);

export const USAGE = `usage: aenigma precheck [options]

PR を出す前に、いまのブランチの変更をレビュースコアで採点する (GitHub Action の score と同じ計算)。

  --base <ref>              比較先のブランチ (既定: origin/HEAD、例 origin/main)
  --test-outcome <o>        単体テストの結果 success|failure|skipped
  --runtime-test-outcome <o> 製品を動かすテストの結果 success|failure|skipped
  --review <file>           AI レビューの所見 JSON ({"findings":[...],"needsRuntimeCheck":bool})
  --fail-above <n>          スコアが n を超えたら終了コード 1
  --json                    結果を JSON で出す
  -h, --help                この説明`;

export class UsageError extends Error {}

function outcome(value, flag) {
  if (!OUTCOMES.has(value)) throw new UsageError(`${flag} must be one of ${[...OUTCOMES].join(", ")}.`);
  return value;
}

export function parsePrecheckArgs(argv) {
  const options = {
    base: "",
    testOutcome: null,
    runtimeTestOutcome: null,
    reviewFile: "",
    failAbove: null,
    json: false,
    help: false,
  };
  const rest = [...argv];
  const value = (flag) => {
    const next = rest.shift();
    if (next === undefined || next.startsWith("--")) throw new UsageError(`${flag} needs a value.`);
    return next;
  };
  while (rest.length > 0) {
    const flag = rest.shift();
    switch (flag) {
      case "--base": options.base = value(flag); break;
      case "--test-outcome": options.testOutcome = outcome(value(flag), flag); break;
      case "--runtime-test-outcome": options.runtimeTestOutcome = outcome(value(flag), flag); break;
      case "--review": options.reviewFile = value(flag); break;
      case "--fail-above": {
        const number = Number(value(flag));
        if (!Number.isInteger(number) || number < 0 || number > 100) throw new UsageError("--fail-above must be an integer 0-100.");
        options.failAbove = number;
        break;
      }
      case "--json": options.json = true; break;
      case "-h":
      case "--help": options.help = true; break;
      default: throw new UsageError(`unknown option '${flag}'.`);
    }
  }
  return options;
}
