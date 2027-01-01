// The model client the commands see. It calls the first provider in order and,
// when that provider cannot answer at all (no credit left, bad key, outage) and
// fallback is on, retries the same request on the next registered provider.
// A refusal or an unusable reply is not retried: the other model would be asked
// the same thing for the same reason.

import { ProviderError } from "./claude-client.mjs";

export function createModelPool({ clients, fallback = true, log }) {
  if (clients.length === 0) throw new Error("createModelPool needs at least one client.");
  let current = 0;
  return {
    get model() {
      return clients[current].model;
    },
    get provider() {
      return clients[current].provider;
    },
    /** Tokens each provider used in this run. */
    usage() {
      const totals = {};
      for (const client of clients) {
        totals[client.provider] = (totals[client.provider] ?? 0) + client.usage.inputTokens + client.usage.outputTokens;
      }
      return totals;
    },
    async complete(request) {
      for (;;) {
        const client = clients[current];
        try {
          return await client.complete(request);
        } catch (error) {
          const next = current + 1;
          if (!(error instanceof ProviderError) || !fallback || next >= clients.length) throw error;
          log.warning(`${client.provider} could not answer (${error.message}); retrying with ${clients[next].provider}.`);
          current = next;
        }
      }
    },
  };
}
