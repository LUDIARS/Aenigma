// Entry point of the GitHub Action: validate the environment, wire the clients,
// run one mode, and turn any failure into a failed step with a named reason.

import { createClaudeClient } from "./claude-client.mjs";
import { runDailyQuiz } from "./commands/daily-quiz.mjs";
import { runGrade } from "./commands/grade.mjs";
import { runMergeQuiz } from "./commands/merge-quiz.mjs";
import { runScore } from "./commands/score.mjs";
import { readEventContext } from "./event-context.mjs";
import { createGitHubClient } from "./github-client.mjs";
import { needsModel, readInputs } from "./inputs.mjs";
import { createLog } from "./log.mjs";
import { createModelPool } from "./model-pool.mjs";
import { createOpenAIClient } from "./openai-client.mjs";
import { createOutputs } from "./outputs.mjs";
import { orderProviders } from "./provider-choice.mjs";
import { readRepositoryUsage, recordUsage } from "./usage-ledger.mjs";

const MIN_NODE_MAJOR = 20;

const COMMANDS = {
  score: runScore,
  "merge-quiz": runMergeQuiz,
  "daily-quiz": runDailyQuiz,
  grade: runGrade,
};

function createClient(provider, inputs) {
  return provider === "anthropic"
    ? createClaudeClient({ apiKey: inputs.anthropicApiKey, model: inputs.model })
    : createOpenAIClient({ apiKey: inputs.openaiApiKey, model: inputs.openaiModel });
}

async function modelPool({ inputs, context, github, log, now }) {
  let usage = null;
  if (inputs.providerStrategy === "least-used" && inputs.providers.length > 1) {
    try {
      usage = await readRepositoryUsage(github, now);
    } catch (error) {
      log.warning(`could not read this month's usage (${error instanceof Error ? error.message : error}); alternating instead.`);
    }
  }
  const { order, reason } = orderProviders({
    strategy: inputs.providerStrategy,
    providers: inputs.providers,
    runNumber: context.runNumber,
    usage,
  });
  const pool = createModelPool({ clients: order.map((provider) => createClient(provider, inputs)), fallback: inputs.fallback, log });
  const backup = order.length > 1 && inputs.fallback ? `, then ${order.slice(1).join(", ")} if it cannot answer` : "";
  log.info(`model: ${pool.provider} ${pool.model} (${reason}${backup})`);
  return pool;
}

async function main() {
  const log = createLog();
  try {
    const major = Number(process.versions.node.split(".")[0]);
    if (major < MIN_NODE_MAJOR) throw new Error(`Aenigma needs Node.js ${MIN_NODE_MAJOR}+, found ${process.versions.node}.`);
    const inputs = readInputs();
    log.mask(inputs.quizSecret);
    log.mask(inputs.anthropicApiKey);
    log.mask(inputs.openaiApiKey);
    const context = readEventContext();
    const github = createGitHubClient({
      token: inputs.githubToken,
      apiUrl: context.apiUrl,
      owner: context.owner,
      repo: context.repo,
    });
    const now = new Date();
    // The commands call `claude.complete(...)`; either provider's client, or the
    // pool of both, fits that shape.
    const claude = needsModel(inputs) ? await modelPool({ inputs, context, github, log, now }) : null;
    const result = await COMMANDS[inputs.mode]({
      inputs,
      context,
      github: claude ? recordUsage(github, claude, now) : github,
      claude,
      log,
      outputs: createOutputs(),
      now,
    });
    if (result?.failed) {
      log.error(result.message);
      process.exitCode = 1;
    }
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

await main();
