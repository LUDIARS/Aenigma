// One text completion from Claude through the official SDK.

import Anthropic from "@anthropic-ai/sdk";

// Streaming keeps a long reply clear of HTTP timeouts; the cap leaves room for
// adaptive thinking ahead of a 10-question JSON reply.
const MAX_TOKENS = 32_000;

// Models that take the server-side refusal fallback. On a policy decline the API
// re-runs the request on a fallback model inside the same call instead of failing.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);

export class ModelRefusalError extends Error {}

export function createClaudeClient({ apiKey, model, client = new Anthropic({ apiKey }) }) {
  return {
    model,
    /** @returns {Promise<string>} the reply's text blocks joined. */
    async complete({ system, prompt, effort }) {
      const fallback = FALLBACK_MODELS.has(model)
        ? { betas: [FALLBACK_BETA], fallbacks: "default" }
        : {};
      const message = await client.beta.messages
        .stream({
          model,
          max_tokens: MAX_TOKENS,
          thinking: { type: "adaptive" },
          output_config: { effort },
          ...(system ? { system } : {}),
          messages: [{ role: "user", content: prompt }],
          ...fallback,
        })
        .finalMessage();
      if (message.stop_reason === "refusal") {
        const category = message.stop_details?.category ?? "unknown";
        throw new ModelRefusalError(`the model declined the request (category: ${category}).`);
      }
      if (message.stop_reason === "max_tokens") {
        throw new Error(`the model reply hit max_tokens (${MAX_TOKENS}) before finishing.`);
      }
      return message.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n");
    },
  };
}
