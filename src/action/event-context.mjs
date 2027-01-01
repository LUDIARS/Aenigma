// The workflow run's identity: repository, event name and payload.

import { readFileSync } from "node:fs";

export function readEventContext(env = process.env, read = readFileSync) {
  const repository = String(env.GITHUB_REPOSITORY ?? "");
  const [owner, repo] = repository.split("/");
  if (!owner || !repo) throw new Error("GITHUB_REPOSITORY is not set; Aenigma must run inside GitHub Actions.");
  const eventName = String(env.GITHUB_EVENT_NAME ?? "");
  const payloadPath = env.GITHUB_EVENT_PATH;
  if (!payloadPath) throw new Error("GITHUB_EVENT_PATH is not set; Aenigma must run inside GitHub Actions.");
  const payload = JSON.parse(read(payloadPath, "utf8"));
  return {
    owner,
    repo,
    repository,
    eventName,
    payload,
    apiUrl: String(env.GITHUB_API_URL || "https://api.github.com"),
    serverUrl: String(env.GITHUB_SERVER_URL || "https://github.com"),
    runNumber: Number.parseInt(env.GITHUB_RUN_NUMBER ?? "", 10) || 0,
  };
}

/** The pull request a `pull_request` / `pull_request_target` event is about. */
export function pullRequestOf(context) {
  const pullRequest = context.payload?.pull_request;
  if (!pullRequest || !Number.isInteger(pullRequest.number)) {
    throw new Error(`event '${context.eventName}' carries no pull request; run this mode on pull_request.`);
  }
  return pullRequest;
}
