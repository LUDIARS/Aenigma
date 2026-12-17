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

// The provider could not answer at all (no credit left, bad key, rate limit,
// outage, a cut stream). The other provider's key may still work, so a run with
// both keys can retry there; a refusal or a malformed reply is not this.
export class ProviderError extends Error {
  constructor(message, { status = null, cause } = {}) {
    super(message, { cause });
    this.status = status;
  }
}

export function createClaudeClient({ apiKey, model, client = new Anthropic({ apiKey }) }) {
  const usage = { inputTokens: 0, outputTokens: 0 };
  return {
    model,
    provider: "anthropic",
    /** Tokens this client has used in this run. */
    usage,
    /** @returns {Promise<string>} the reply's text blocks joined. */
    async complete({ system, prompt, effort }) {
      const fallback = FALLBACK_MODELS.has(model)
        ? { betas: [FALLBACK_BETA], fallbacks: "default" }
        : {};
      let message;
      try {
        message = await client.beta.messages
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
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : null;
        throw new ProviderError(`Anthropic API call failed${status ? ` (${status})` : ""}: ${error?.message ?? error}`, { status, cause: error });
      }
      usage.inputTokens += message.usage?.input_tokens ?? 0;
      usage.outputTokens += message.usage?.output_tokens ?? 0;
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
