// The handful of GitHub REST calls Aenigma makes, over the runner's fetch.

const PAGE_SIZE = 100;
// GitHub's pull request files listing stops at 3000 files.
const MAX_FILE_PAGES = 30;
const MAX_COMMENT_PAGES = 20;
// The month's posts across the repository, for `provider: least-used`.
const MAX_REPOSITORY_PAGES = 10;

export class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export function createGitHubClient({ token, apiUrl, owner, repo, fetchImpl = fetch }) {
  const base = `${apiUrl.replace(/\/$/, "")}/repos/${owner}/${repo}`;

  async function request(method, path, { body, accept = "application/vnd.github+json" } = {}) {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept,
        "x-github-api-version": "2022-11-28",
        "user-agent": "aenigma-action",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new GitHubError(`GitHub ${method} ${path} failed with ${response.status}: ${detail.slice(0, 300)}`, response.status);
    }
    if (accept.endsWith("+json")) return response.status === 204 ? null : response.json();
    return response.text();
  }

  async function paginate(path, maxPages) {
    const items = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const separator = path.includes("?") ? "&" : "?";
      const batch = await request("GET", `${path}${separator}per_page=${PAGE_SIZE}&page=${page}`);
      items.push(...batch);
      if (batch.length < PAGE_SIZE) break;
    }
    return items;
  }

  return {
    getPullRequest: (number) => request("GET", `/pulls/${number}`),
    listPullRequestFiles: (number) => paginate(`/pulls/${number}/files`, MAX_FILE_PAGES),
    getIssue: (number) => request("GET", `/issues/${number}`),
    listIssueComments: (number) => paginate(`/issues/${number}/comments`, MAX_COMMENT_PAGES),
    createIssueComment: (number, body) => request("POST", `/issues/${number}/comments`, { body: { body } }),
    getIssueComment: (id) => request("GET", `/issues/comments/${id}`),
    listRepositoryComments: (since) =>
      paginate(`/issues/comments?since=${encodeURIComponent(since)}&sort=updated&direction=desc`, MAX_REPOSITORY_PAGES),
    listRepositoryIssues: (since) =>
      paginate(`/issues?state=all&since=${encodeURIComponent(since)}&sort=updated&direction=desc`, MAX_REPOSITORY_PAGES),
    updateIssueComment: (id, body) => request("PATCH", `/issues/comments/${id}`, { body: { body } }),
    listIssuesByLabel: (label) =>
      request("GET", `/issues?labels=${encodeURIComponent(label)}&state=all&per_page=${PAGE_SIZE}`),
    createIssue: ({ title, body, labels }) => request("POST", "/issues", { body: { title, body, labels } }),
    getRepository: () => request("GET", ""),
    listTree: (ref) => request("GET", `/git/trees/${encodeURIComponent(ref)}?recursive=1`),
    getRawFile: (path, ref) =>
      request("GET", `/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`, {
        accept: "application/vnd.github.raw",
      }),
  };
}
