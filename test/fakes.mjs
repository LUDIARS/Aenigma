// In-memory GitHub and Claude stand-ins for command tests.

export const BOT = { login: "github-actions[bot]", type: "Bot" };

export function fakeGitHub({ files = [], comments = [], issues = [], tree = [], fileContents = {} } = {}) {
  const state = { comments: [...comments], issues: [...issues], nextId: 1000 };
  let clock = Date.parse("2026-12-10T00:00:00Z");
  const stamp = () => new Date((clock += 1000)).toISOString();
  return {
    state,
    listPullRequestFiles: async () => files,
    listIssueComments: async () => state.comments,
    createIssueComment: async (number, body) => {
      const comment = { id: (state.nextId += 1), body, user: BOT, created_at: stamp(), number };
      state.comments.push(comment);
      return comment;
    },
    getIssueComment: async (id) => state.comments.find((entry) => entry.id === id),
    listRepositoryComments: async () => state.comments,
    listRepositoryIssues: async () => state.issues,
    updateIssueComment: async (id, body) => {
      const comment = state.comments.find((entry) => entry.id === id);
      comment.body = body;
      return comment;
    },
    listIssuesByLabel: async () => state.issues,
    createIssue: async ({ title, body, labels }) => {
      const issue = { number: (state.nextId += 1), title, body, labels, user: BOT, created_at: stamp() };
      state.issues.push(issue);
      return issue;
    },
    getRepository: async () => ({ default_branch: "main" }),
    listTree: async () => ({ truncated: false, tree: tree.map((path) => ({ path, type: "blob" })) }),
    getRawFile: async (path) => fileContents[path] ?? "",
  };
}

export function fakeClaude(replies) {
  const queue = [...replies];
  const calls = [];
  return {
    calls,
    complete: async (request) => {
      calls.push(request);
      if (queue.length === 0) throw new Error("no fake reply left");
      return queue.shift();
    },
  };
}

export function recorder() {
  const outputs = {};
  const summaries = [];
  const lines = [];
  return {
    outputs,
    summaries,
    lines,
    sink: { set: (name, value) => { outputs[name] = value; }, summary: (markdown) => summaries.push(markdown) },
    log: {
      info: (message) => lines.push(message),
      notice: (message) => lines.push(message),
      warning: (message) => lines.push(message),
      error: (message) => lines.push(message),
      mask: () => {},
    },
  };
}

// Built at runtime so this repository's own diff carries no token-shaped literal
// (Aenigma's leakage scan runs on its own pull requests).
export const FAKE_TOKEN = `ghp_${"a".repeat(30)}`;
