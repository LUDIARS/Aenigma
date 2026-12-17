// A pull request's change as the core expects it, built from the files listing.
// The listing carries per-file patches and counts, which is enough for the score
// and avoids the diff endpoint's hard size limit.

/**
 * Unified diff text from the files listing. GitHub omits `patch` for binary and
 * oversized files; those still count by path and line totals, but contribute no
 * text to the leakage scan or the quiz material (`truncatedPaths` names them).
 */
export function synthesizeDiff(files) {
  const parts = [];
  const truncatedPaths = [];
  for (const file of files) {
    const previous = file.previous_filename ?? file.filename;
    if (typeof file.patch !== "string") {
      if (file.additions + file.deletions > 0) truncatedPaths.push(file.filename);
      continue;
    }
    parts.push(
      `diff --git a/${previous} b/${file.filename}`,
      `--- ${file.status === "added" ? "/dev/null" : `a/${previous}`}`,
      `+++ ${file.status === "removed" ? "/dev/null" : `b/${file.filename}`}`,
      file.patch,
    );
  }
  return { unifiedDiff: parts.length ? `${parts.join("\n")}\n` : "", truncatedPaths };
}

export function changeFromFiles(files) {
  const { unifiedDiff, truncatedPaths } = synthesizeDiff(files);
  const added = files.reduce((total, file) => total + (file.additions ?? 0), 0);
  const removed = files.reduce((total, file) => total + (file.deletions ?? 0), 0);
  return {
    changedPaths: files.map((file) => file.filename),
    unifiedDiff,
    truncatedPaths,
    lineStats: { added, removed, changedLines: added + removed },
  };
}

export async function fetchPullRequestChange(github, number) {
  return changeFromFiles(await github.listPullRequestFiles(number));
}
