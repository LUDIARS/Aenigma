import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { FAKE_TOKEN } from "./fakes.mjs";
import { untrackedDiff } from "../src/cli/local-change.mjs";
import { UsageError, parsePrecheckArgs } from "../src/cli/precheck-args.mjs";
import { runPrecheck } from "../src/cli/precheck.mjs";

function gitIn(cwd, ...args) {
  execFileSync("git", args, { cwd, stdio: "pipe" });
}

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "aenigma-precheck-"));
  gitIn(root, "init", "-q", "-b", "main");
  gitIn(root, "config", "user.email", "test@example.invalid");
  gitIn(root, "config", "user.name", "test");
  gitIn(root, "config", "commit.gpgsign", "false");
  writeFileSync(join(root, "README.md"), "# r\n");
  gitIn(root, "add", "-A");
  gitIn(root, "commit", "-q", "-m", "init");
  gitIn(root, "switch", "-q", "-c", "feature");
  return root;
}

function capture() {
  let text = "";
  return { out: { write: (chunk) => { text += chunk; } }, text: () => text };
}

test("arguments are validated up front", () => {
  assert.deepEqual(parsePrecheckArgs(["--base", "origin/main", "--json", "--fail-above", "45"]).failAbove, 45);
  assert.throws(() => parsePrecheckArgs(["--test-outcome", "ok"]), UsageError);
  assert.throws(() => parsePrecheckArgs(["--base"]), /needs a value/);
  assert.throws(() => parsePrecheckArgs(["--nope"]), /unknown option/);
});

test("an untracked file becomes an all-added diff", () => {
  assert.deepEqual(untrackedDiff("a.txt", "x\ny\n").added, 2);
  assert.match(untrackedDiff("a.txt", "x").text, /--- \/dev\/null\n\+\+\+ b\/a\.txt\n@@ -0,0 \+1,1 @@\n\+x/);
});

test("precheck scores committed, uncommitted and untracked changes against the base", async (t) => {
  const root = sandbox();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src", "server.mjs"), "export const a = 1;\n");
  gitIn(root, "add", "-A");
  gitIn(root, "commit", "-q", "-m", "server");
  writeFileSync(join(root, "README.md"), "# r\nmore\n");
  writeFileSync(join(root, "notes.txt"), `token = "${FAKE_TOKEN}"\n`);

  const io = capture();
  const code = await runPrecheck(["--base", "main", "--json", "--fail-above", "50"], { cwd: root, out: io.out });
  const result = JSON.parse(io.text());
  assert.equal(result.changedFiles, 3);
  assert.equal(result.leakage.totalFindings, 1);
  assert.equal(result.score, 100);
  assert.equal(result.runtimeRequired, true);
  assert.equal(code, 1);
});

test("precheck reads a review file and prints the same report as the Action", async (t) => {
  const root = sandbox();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "README.md"), "# r\n説明を追加\n");
  const reviewPath = join(root, "..", `${root.split(/[\\/]/).at(-1)}-review.json`);
  writeFileSync(reviewPath, JSON.stringify({ findings: [{ severity: "advisory", path: "README.md", message: "見出しを足す" }], needsRuntimeCheck: false }));
  t.after(() => rmSync(reviewPath, { force: true }));

  const io = capture();
  const code = await runPrecheck(["--base", "main", "--review", reviewPath], { cwd: root, out: io.out });
  assert.equal(code, 0);
  assert.match(io.text(), /レビュースコア \d+ \/ 100/);
  assert.match(io.text(), /見出しを足す/);
  assert.doesNotMatch(io.text(), /aenigma:score/);
});

test("no change since the base is reported, not scored", async (t) => {
  const root = sandbox();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const io = capture();
  assert.equal(await runPrecheck(["--base", "main"], { cwd: root, out: io.out }), 0);
  assert.match(io.text(), /変更がありません/);
});
