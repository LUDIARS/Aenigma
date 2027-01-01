import assert from "node:assert/strict";
import test from "node:test";
import { ModelRefusalError, ProviderError, createClaudeClient } from "../src/action/claude-client.mjs";

function fakeSdk(message) {
  const requests = [];
  return {
    requests,
    beta: { messages: { stream: (request) => { requests.push(request); return { finalMessage: async () => message }; } } },
  };
}

test("text blocks are joined and the request uses adaptive thinking with fallbacks", async () => {
  const sdk = fakeSdk({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "a" }, { type: "text", text: "b" }] });
  const claude = createClaudeClient({ model: "claude-opus-5-5", client: sdk });
  assert.equal(await claude.complete({ prompt: "p", effort: "medium" }), "a\nb");
  const [request] = sdk.requests;
  assert.deepEqual(request.thinking, { type: "adaptive" });
  assert.deepEqual(request.output_config, { effort: "medium" });
  assert.equal(request.fallbacks, "default");
  assert.deepEqual(request.betas, ["server-side-fallback-2026-07-01"]);
});

test("models without server-side fallback are called without it", async () => {
  const sdk = fakeSdk({ stop_reason: "end_turn", content: [{ type: "text", text: "x" }] });
  await createClaudeClient({ model: "claude-haiku-5-5", client: sdk }).complete({ prompt: "p", effort: "low" });
  assert.equal("fallbacks" in sdk.requests[0], false);
});

test("a refusal or a truncated reply is an error, not an empty answer", async () => {
  const refused = createClaudeClient({ model: "claude-opus-5-5", client: fakeSdk({ stop_reason: "refusal", stop_details: { category: "cyber" }, content: [] }) });
  await assert.rejects(refused.complete({ prompt: "p", effort: "low" }), ModelRefusalError);
  const truncated = createClaudeClient({ model: "claude-opus-5-5", client: fakeSdk({ stop_reason: "max_tokens", content: [] }) });
  await assert.rejects(truncated.complete({ prompt: "p", effort: "low" }), /max_tokens/);
});

test("tokens are counted and an API failure is a ProviderError the pool can retry", async () => {
  const sdk = fakeSdk({ stop_reason: "end_turn", usage: { input_tokens: 30, output_tokens: 12 }, content: [{ type: "text", text: "x" }] });
  const claude = createClaudeClient({ model: "claude-opus-5-5", client: sdk });
  await claude.complete({ prompt: "p", effort: "low" });
  assert.deepEqual(claude.usage, { inputTokens: 30, outputTokens: 12 });
  const failing = {
    beta: { messages: { stream: () => ({ finalMessage: async () => { throw Object.assign(new Error("credit balance is too low"), { status: 400 }); } }) } },
  };
  const broke = createClaudeClient({ model: "claude-opus-5-5", client: failing });
  await assert.rejects(broke.complete({ prompt: "p", effort: "low" }), (error) => error instanceof ProviderError && error.status === 400);
});
