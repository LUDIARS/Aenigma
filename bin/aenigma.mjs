#!/usr/bin/env node
// Command-line entry. `npx github:LUDIARS/Aenigma#v1 precheck` runs the score
// locally before a pull request is opened.

import { runPrecheck } from "../src/cli/precheck.mjs";
import { UsageError } from "../src/cli/precheck-args.mjs";

const argv = process.argv.slice(2);
// `precheck` is the only command, so `aenigma --base origin/main` means it too.
const [command, ...args] = argv.length === 0 || argv[0].startsWith("-") ? ["precheck", ...argv] : argv;

try {
  if (command !== "precheck") throw new UsageError(`unknown command '${command}'. available: precheck`);
  process.exitCode = await runPrecheck(args);
} catch (error) {
  process.stderr.write(`aenigma: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = error instanceof UsageError ? 2 : 1;
}
