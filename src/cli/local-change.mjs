// The change a branch would bring in a pull request, read from the local checkout:
// everything since the merge base with the target branch, committed or not, plus
// untracked files (a new file not yet `git add`ed is still part of the PR to come).

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const MAX_GIT_OUTPUT = 256 * 1024 * 1024;
// Untracked files bigger than this are counted by path only, like GitHub's
// patchless files, so a stray build artefact cannot balloon the scan.
const MAX_UNTRACKED_BYTES = 1024 * 1024;

export async function git(cwd, args) {
  const { stdout } = await run("git", args, { cwd, encoding: "utf8", maxBuffer: MAX_GIT_OUTPUT, windowsHide: true });
  return stdout;
}

function lines(text) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

/** `origin/HEAD`'s target, e.g. `origin/main`. Fails with a named reason when unset. */
export async function defaultBase(cwd, runGit = git) {
  try {
    return (await runGit(cwd, ["rev-parse", "--abbrev-ref", "origin/HEAD"])).trim();
  } catch {
    throw new Error("could not find the default branch (origin/HEAD); pass --base <branch>, e.g. --base origin/main.");
  }
}

/** Unified diff text for a file that git does not track yet. */
export function untrackedDiff(path, content) {
  const body = content.endsWith("\n") ? content.slice(0, -1) : content;
  const added = body === "" ? [] : body.split("\n");
  return {
    text: [
      `diff --git a/${path} b/${path}`,
      "new file mode 100644",
      "--- /dev/null",
      `+++ b/${path}`,
      `@@ -0,0 +1,${added.length} @@`,
      ...added.map((line) => `+${line}`),
    ].join("\n"),
    added: added.length,
  };
}

function numstatTotals(numstat) {
  let added = 0;
  let removed = 0;
  for (const line of lines(numstat)) {
    const [plus, minus] = line.split("\t");
    // Binary files report `-`: they count by path, not by lines.
    added += Number(plus) || 0;
    removed += Number(minus) || 0;
  }
  return { added, removed };
}

export async function collectLocalChange({ cwd, base, runGit = git, read = readFile }) {
  const root = (await runGit(cwd, ["rev-parse", "--show-toplevel"])).trim();
  const target = base || await defaultBase(root, runGit);
  const mergeBase = (await runGit(root, ["merge-base", target, "HEAD"])).trim();
  const [names, diff, numstat, untrackedList] = await Promise.all([
    runGit(root, ["diff", "--name-only", "-M", mergeBase]),
    runGit(root, ["diff", "--no-color", "--no-ext-diff", "-M", mergeBase]),
    runGit(root, ["diff", "--numstat", "-M", mergeBase]),
    runGit(root, ["ls-files", "--others", "--exclude-standard"]),
  ]);
  const changedPaths = lines(names);
  const totals = numstatTotals(numstat);
  const extraDiffs = [];
  const truncatedPaths = [];
  for (const path of lines(untrackedList)) {
    changedPaths.push(path);
    const bytes = await read(join(root, path));
    if (bytes.length > MAX_UNTRACKED_BYTES || bytes.includes(0)) {
      truncatedPaths.push(path);
      continue;
    }
    const synthesized = untrackedDiff(path, bytes.toString("utf8"));
    extraDiffs.push(synthesized.text);
    totals.added += synthesized.added;
  }
  const unifiedDiff = [diff.trimEnd(), ...extraDiffs].filter(Boolean).join("\n");
  return {
    root,
    base: target,
    mergeBase,
    change: {
      changedPaths,
      unifiedDiff: unifiedDiff ? `${unifiedDiff}\n` : "",
      truncatedPaths,
      lineStats: { ...totals, changedLines: totals.added + totals.removed },
    },
  };
}
