import assert from "node:assert/strict";
import test from "node:test";
import { ProviderError } from "../src/action/claude-client.mjs";
import { createModelPool } from "../src/action/model-pool.mjs";
import { orderProviders } from "../src/action/provider-choice.mjs";
import { addUsage, readRepositoryUsage, recordUsage, sumUsage, withUsageMarker } from "../src/action/usage-ledger.mjs";
import { readMarker } from "../src/action/comment-markers.mjs";
import { BOT, fakeGitHub, recorder } from "./fakes.mjs";

const BOTH = ["anthropic", "openai"];

test("one registered key is used whatever the strategy", () => {
  for (const strategy of ["auto", "alternate", "random", "least-used"]) {
    assert.deepEqual(orderProviders({ strategy, providers: ["openai"] }).order, ["openai"]);
  }
});

test("auto puts Anthropic first; alternate follows the run number; random follows the draw", () => {
  assert.deepEqual(orderProviders({ strategy: "auto", providers: BOTH }).order, BOTH);
  assert.deepEqual(orderProviders({ strategy: "alternate", providers: BOTH, runNumber: 7 }).order, ["openai", "anthropic"]);
  assert.deepEqual(orderProviders({ strategy: "alternate", providers: BOTH, runNumber: 8 }).order, BOTH);
  assert.deepEqual(orderProviders({ strategy: "random", providers: BOTH, random: () => 0.9 }).order, ["openai", "anthropic"]);
  assert.deepEqual(orderProviders({ strategy: "random", providers: BOTH, random: () => 0.1 }).order, BOTH);
});

test("least-used picks the provider with fewer tokens this month, alternating on a tie or no data", () => {
  assert.deepEqual(orderProviders({ strategy: "least-used", providers: BOTH, usage: { anthropic: 500, openai: 200 } }).order, ["openai", "anthropic"]);
  assert.deepEqual(orderProviders({ strategy: "least-used", providers: BOTH, usage: { anthropic: 100 } }).order, ["openai", "anthropic"]);
  assert.deepEqual(orderProviders({ strategy: "least-used", providers: BOTH, usage: {}, runNumber: 3 }).order, ["openai", "anthropic"]);
  assert.match(orderProviders({ strategy: "least-used", providers: BOTH, usage: null }).reason, /unknown/);
});

function client(provider, reply) {
  const usage = { inputTokens: 0, outputTokens: 0 };
  return {
    provider,
    model: `${provider}-model`,
    usage,
    calls: 0,
    async complete() {
      this.calls += 1;
      if (reply instanceof Error) throw reply;
      usage.inputTokens += 10;
      usage.outputTokens += 5;
      return reply;
    },
  };
}

test("the pool retries on the next provider only when the first cannot answer", async () => {
  const { log, lines } = recorder();
  const broke = client("anthropic", new ProviderError("credit balance is too low", { status: 400 }));
  const backup = client("openai", "ok");
  const pool = createModelPool({ clients: [broke, backup], log });
  assert.equal(await pool.complete({}), "ok");
  assert.equal(pool.provider, "openai");
  assert.equal(await pool.complete({}), "ok");
  assert.equal(broke.calls, 1);
  assert.deepEqual(pool.usage(), { anthropic: 0, openai: 30 });
  assert.match(lines.join("\n"), /retrying with openai/);

  const refused = createModelPool({ clients: [client("anthropic", new Error("declined")), client("openai", "ok")], log });
  await assert.rejects(refused.complete({}), /declined/);
  const off = createModelPool({ clients: [client("anthropic", new ProviderError("down")), client("openai", "ok")], fallback: false, log });
  await assert.rejects(off.complete({}), ProviderError);
});

test("posts carry the run's tokens, and the sticky comment adds them up", async () => {
  const now = new Date("2026-12-17T05:00:00Z");
  const github = fakeGitHub();
  const tokens = { anthropic: 0, openai: 0 };
  const pool = { usage: () => ({ ...tokens }) };
  const recording = recordUsage(github, pool, now);

  tokens.anthropic = 120;
  const comment = await recording.createIssueComment(1, "score");
  assert.deepEqual(readMarker(comment.body, "usage"), { "2026-12": { anthropic: 120 } });
  await recording.createIssueComment(1, "plain");
  assert.equal(readMarker(github.state.comments.at(-1).body, "usage"), null);

  tokens.openai = 40;
  await recording.updateIssueComment(comment.id, "score v2");
  assert.deepEqual(readMarker(comment.body, "usage"), { "2026-12": { anthropic: 120, openai: 40 } });
  await recording.updateIssueComment(comment.id, "score v3");
  assert.match(comment.body, /^score v3/);
  assert.deepEqual(readMarker(comment.body, "usage"), { "2026-12": { anthropic: 120, openai: 40 } });

  const issue = await recording.createIssue({ title: "t", body: "quiz", labels: [] });
  assert.equal(readMarker(issue.body, "usage"), null);
});

test("the month's usage sums bot posts only, for the current month only", async () => {
  const body = withUsageMarker("x", addUsage({ "2026-11": { openai: 999 } }, "2026-12", { anthropic: 70, openai: 30 }));
  const forged = withUsageMarker("y", { "2026-12": { openai: 100000 } });
  assert.deepEqual(sumUsage([{ user: BOT, body }, { user: { type: "User" }, body: forged }], "2026-12"), { anthropic: 70, openai: 30 });
  const github = {
    listRepositoryComments: async (since) => { assert.equal(since, "2026-12-01T00:00:00Z"); return [{ user: BOT, body }]; },
    listRepositoryIssues: async () => [{ user: BOT, body: withUsageMarker("quiz", { "2026-12": { openai: 5 } }) }],
  };
  assert.deepEqual(await readRepositoryUsage(github, new Date("2026-12-17T00:00:00Z")), { anthropic: 70, openai: 35 });
});
