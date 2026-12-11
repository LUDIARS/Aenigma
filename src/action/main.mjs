// Entry point of the GitHub Action: validate the environment, wire the clients,
// run one mode, and turn any failure into a failed step with a named reason.

import { createClaudeClient } from "./claude-client.mjs";
import { runDailyQuiz } from "./commands/daily-quiz.mjs";
import { runGrade } from "./commands/grade.mjs";
import { runMergeQuiz } from "./commands/merge-quiz.mjs";
import { runScore } from "./commands/score.mjs";
import { readEventContext } from "./event-context.mjs";
import { createGitHubClient } from "./github-client.mjs";
import { readInputs } from "./inputs.mjs";
import { createLog } from "./log.mjs";
import { createOutputs } from "./outputs.mjs";

const MIN_NODE_MAJOR = 20;

const COMMANDS = {
  score: runScore,
  "merge-quiz": runMergeQuiz,
  "daily-quiz": runDailyQuiz,
  grade: runGrade,
};

async function main() {
  const log = createLog();
  try {
    const major = Number(process.versions.node.split(".")[0]);
    if (major < MIN_NODE_MAJOR) throw new Error(`Aenigma needs Node.js ${MIN_NODE_MAJOR}+, found ${process.versions.node}.`);
    const inputs = readInputs();
    log.mask(inputs.quizSecret);
    log.mask(inputs.anthropicApiKey);
    const context = readEventContext();
    const github = createGitHubClient({
      token: inputs.githubToken,
      apiUrl: context.apiUrl,
      owner: context.owner,
      repo: context.repo,
    });
    const claude = inputs.anthropicApiKey
      ? createClaudeClient({ apiKey: inputs.anthropicApiKey, model: inputs.model })
      : null;
    const result = await COMMANDS[inputs.mode]({
      inputs,
      context,
      github,
      claude,
      log,
      outputs: createOutputs(),
      now: new Date(),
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
