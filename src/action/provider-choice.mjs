// Which provider a run calls first when more than one key is registered.
// The rest of the list is where the run turns if the first cannot answer.

/**
 * @param {object} options
 * @param {string} options.strategy one of PROVIDER_STRATEGIES
 * @param {string[]} options.providers registered providers, Anthropic first
 * @param {number} [options.runNumber] GITHUB_RUN_NUMBER, for `alternate`
 * @param {() => number} [options.random] for `random`
 * @param {Record<string, number> | null} [options.usage] tokens this month, for `least-used`
 * @returns {{ order: string[], reason: string }}
 */
export function orderProviders({ strategy, providers, runNumber = 0, random = Math.random, usage = null }) {
  if (providers.length < 2) return { order: [...providers], reason: strategy };
  const rotate = (first) => [providers[first], ...providers.filter((_, index) => index !== first)];
  const alternate = () => rotate(Math.abs(runNumber) % providers.length);
  switch (strategy) {
    case "alternate":
      return { order: alternate(), reason: `alternate (run #${runNumber})` };
    case "random":
      return { order: rotate(Math.floor(random() * providers.length) % providers.length), reason: "random" };
    case "least-used": {
      if (!usage) return { order: alternate(), reason: "least-used (usage unknown, alternating)" };
      const tokens = providers.map((name) => usage[name] ?? 0);
      const summary = providers.map((name, index) => `${name} ${tokens[index]}`).join(" / ");
      const fewest = Math.min(...tokens);
      const tied = tokens.filter((value) => value === fewest).length > 1;
      const order = tied ? alternate() : rotate(tokens.indexOf(fewest));
      return { order, reason: `least-used (tokens this month: ${summary})` };
    }
    default:
      return { order: [...providers], reason: strategy };
  }
}
