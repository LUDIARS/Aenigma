import assert from "node:assert/strict";
import test from "node:test";
import { ModelRefusalError, ProviderError } from "../src/action/claude-client.mjs";
import { createOpenAIClient } from "../src/action/openai-client.mjs";

function sse(events, { split = 7 } = {}) {
  const text = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join("");
  const bytes = new TextEncoder().encode(text);
  // Chunks cut mid-event, as a real network read would.
  const chunks = [];
  for (let i = 0; i < bytes.length; i += split) chunks.push(bytes.slice(i, i + split));
  return (async function* () { yield* chunks; })();
}

function fakeFetch(events, { status = 200, body = "" } = {}) {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, init, body: JSON.parse(init.body) });
    if (status !== 200) return { ok: false, status, text: async () => body };
    return { ok: true, status, body: sse(events) };
  };
  return { fetch, requests };
}

const message = (text) => ({ type: "message", content: [{ type: "output_text", text }] });

test("the completed response's text is returned and the request carries effort and instructions", async () => {
  const { fetch, requests } = fakeFetch([
    { type: "response.created", response: {} },
    { type: "response.output_text.delta", delta: "a" },
    { type: "response.completed", response: { output: [{ type: "reasoning" }, message("a"), message("b")] } },
  ]);
  const client = createOpenAIClient({ apiKey: "k", model: "gpt-6.2-sol", fetch });
  assert.equal(await client.complete({ system: "s", prompt: "p", effort: "high" }), "a\nb");
  const [{ url, init, body }] = requests;
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(init.headers.authorization, "Bearer k");
  assert.equal(body.model, "gpt-6.2-sol");
  assert.equal(body.input, "p");
  assert.equal(body.instructions, "s");
  assert.deepEqual(body.reasoning, { effort: "high" });
  assert.equal(body.stream, true);
});

test("streamed deltas are used when the final response carries no output", async () => {
  const { fetch } = fakeFetch([
    { type: "response.output_text.delta", delta: "he" },
    { type: "response.output_text.delta", delta: "llo" },
    { type: "response.completed", response: {} },
  ]);
  assert.equal(await createOpenAIClient({ apiKey: "k", fetch }).complete({ prompt: "p", effort: "low" }), "hello");
});

test("a refusal, a truncated reply, a failed response and an HTTP error are errors", async () => {
  const refused = fakeFetch([
    { type: "response.refusal.delta", delta: "no" },
    { type: "response.completed", response: { output: [] } },
  ]);
  await assert.rejects(createOpenAIClient({ apiKey: "k", fetch: refused.fetch }).complete({ prompt: "p", effort: "low" }), ModelRefusalError);

  const truncated = fakeFetch([{ type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } }]);
  await assert.rejects(createOpenAIClient({ apiKey: "k", fetch: truncated.fetch }).complete({ prompt: "p", effort: "low" }), /max_output_tokens/);

  const failed = fakeFetch([{ type: "response.failed", response: { error: { message: "boom" } } }]);
  await assert.rejects(createOpenAIClient({ apiKey: "k", fetch: failed.fetch }).complete({ prompt: "p", effort: "low" }), /boom/);

  const http = fakeFetch([], { status: 401, body: "bad key" });
  await assert.rejects(createOpenAIClient({ apiKey: "k", fetch: http.fetch }).complete({ prompt: "p", effort: "low" }), /401/);

  const cut = fakeFetch([{ type: "response.output_text.delta", delta: "x" }]);
  await assert.rejects(createOpenAIClient({ apiKey: "k", fetch: cut.fetch }).complete({ prompt: "p", effort: "low" }), /ended before/);
});

test("tokens are counted and an out-of-quota reply is a ProviderError", async () => {
  const { fetch } = fakeFetch([
    { type: "response.completed", response: { usage: { input_tokens: 40, output_tokens: 9 }, output: [message("x")] } },
  ]);
  const client = createOpenAIClient({ apiKey: "k", fetch });
  await client.complete({ prompt: "p", effort: "low" });
  assert.deepEqual(client.usage, { inputTokens: 40, outputTokens: 9 });
  const quota = fakeFetch([], { status: 429, body: "insufficient_quota" });
  await assert.rejects(
    createOpenAIClient({ apiKey: "k", fetch: quota.fetch }).complete({ prompt: "p", effort: "low" }),
    (error) => error instanceof ProviderError && error.status === 429,
  );
});
