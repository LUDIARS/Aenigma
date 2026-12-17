// One text completion from OpenAI through the Responses API, with the same
// `complete({ system, prompt, effort })` shape as the Claude client so the
// commands do not care which provider answers.
//
// Plain fetch keeps the Action free of a second SDK. The reply is streamed (SSE)
// so a long reasoning run stays clear of HTTP idle timeouts.

import { ModelRefusalError, ProviderError } from "./claude-client.mjs";
import { DEFAULT_OPENAI_MODEL } from "./inputs.mjs";
const ENDPOINT = "https://api.openai.com/v1/responses";
const MAX_OUTPUT_TOKENS = 32_000;

/** Splits an SSE byte stream into parsed `data:` JSON payloads. */
async function* sseEvents(body) {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let boundary;
    while ((boundary = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/, "");
      const data = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (!data || data === "[DONE]") continue;
      yield JSON.parse(data);
    }
  }
}

/** The text of a finished response: every output_text part of its message items. */
function outputText(response) {
  const parts = [];
  for (const item of response?.output ?? []) {
    if (item.type !== "message") continue;
    for (const part of item.content ?? []) {
      if (part.type === "output_text") parts.push(part.text);
      if (part.type === "refusal") throw new ModelRefusalError(`the model declined the request (${part.refusal}).`);
    }
  }
  return parts.join("\n");
}

export function createOpenAIClient({ apiKey, model = DEFAULT_OPENAI_MODEL, fetch: fetchImpl = globalThis.fetch }) {
  const usage = { inputTokens: 0, outputTokens: 0 };
  const count = (response) => {
    usage.inputTokens += response?.usage?.input_tokens ?? 0;
    usage.outputTokens += response?.usage?.output_tokens ?? 0;
  };
  return {
    model,
    provider: "openai",
    /** Tokens this client has used in this run. */
    usage,
    /** @returns {Promise<string>} the reply's text. */
    async complete({ system, prompt, effort }) {
      let response;
      try {
        response = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model,
            input: prompt,
            ...(system ? { instructions: system } : {}),
            reasoning: { effort },
            max_output_tokens: MAX_OUTPUT_TOKENS,
            store: false,
            stream: true,
          }),
        });
      } catch (error) {
        throw new ProviderError(`OpenAI API call failed: ${error?.message ?? error}`, { cause: error });
      }
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new ProviderError(`OpenAI API returned ${response.status}: ${detail.slice(0, 500)}`, { status: response.status });
      }

      let streamed = "";
      let refusal = "";
      for await (const event of sseEvents(response.body)) {
        switch (event.type) {
          case "response.output_text.delta":
            streamed += event.delta ?? "";
            break;
          case "response.refusal.delta":
            refusal += event.delta ?? "";
            break;
          case "response.completed": {
            count(event.response);
            const text = outputText(event.response);
            if (refusal) throw new ModelRefusalError(`the model declined the request (${refusal}).`);
            return text || streamed;
          }
          case "response.incomplete": {
            count(event.response);
            const reason = event.response?.incomplete_details?.reason ?? "unknown";
            if (reason === "max_output_tokens") {
              throw new Error(`the model reply hit max_output_tokens (${MAX_OUTPUT_TOKENS}) before finishing.`);
            }
            if (reason === "content_filter") throw new ModelRefusalError("the model declined the request (content_filter).");
            throw new Error(`the model reply ended incomplete (${reason}).`);
          }
          case "response.failed":
            throw new ProviderError(`OpenAI response failed: ${event.response?.error?.message ?? "unknown error"}`);
          case "error":
            throw new ProviderError(`OpenAI stream error: ${event.message ?? event.error?.message ?? "unknown error"}`);
          default:
            break;
        }
      }
      throw new ProviderError("the OpenAI stream ended before the response completed.");
    },
  };
}
