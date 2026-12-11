// Reads and validates the Action's inputs once, at the entry, so a missing secret
// fails the step with a named reason instead of surfacing later as an odd API error.
// action.yml forwards each input as an AENIGMA_* environment variable.

export const MODES = Object.freeze(["score", "merge-quiz", "daily-quiz", "grade"]);
export const DEFAULT_MODEL = "claude-opus-5-5";
const OUTCOMES = new Set(["success", "failure", "skipped", "cancelled"]);
const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);
const MIN_SECRET_CHARS = 16;

export class InputError extends Error {}

function text(env, name) {
  return String(env[`AENIGMA_${name}`] ?? "").trim();
}

function bool(env, name, fallback) {
  const value = text(env, name).toLowerCase();
  if (!value) return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new InputError(`${name.toLowerCase().replace(/_/g, "-")} must be true or false, got '${value}'.`);
}

function score(env, name) {
  const value = text(env, name);
  if (!value) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 100) {
    throw new InputError(`${name.toLowerCase().replace(/_/g, "-")} must be an integer 0-100, got '${value}'.`);
  }
  return number;
}

function outcome(env, name) {
  const value = text(env, name).toLowerCase();
  if (!value) return null;
  if (!OUTCOMES.has(value)) {
    throw new InputError(`${name.toLowerCase().replace(/_/g, "-")} must be one of ${[...OUTCOMES].join(", ")}.`);
  }
  return value;
}

function effort(env, name, fallback) {
  const value = text(env, name).toLowerCase() || fallback;
  if (!EFFORTS.has(value)) throw new InputError(`${name.toLowerCase()} must be one of ${[...EFFORTS].join(", ")}.`);
  return value;
}

function required(value, name, why) {
  if (!value) throw new InputError(`${name} is required ${why}.`);
  return value;
}

export function readInputs(env = process.env) {
  const mode = text(env, "MODE");
  if (!MODES.includes(mode)) throw new InputError(`mode must be one of ${MODES.join(", ")}, got '${mode}'.`);
  const inputs = {
    mode,
    githubToken: required(text(env, "GITHUB_TOKEN"), "github-token", "for every mode"),
    anthropicApiKey: text(env, "ANTHROPIC_API_KEY"),
    model: text(env, "MODEL") || DEFAULT_MODEL,
    review: bool(env, "REVIEW", false),
    reviewEffort: effort(env, "REVIEW_EFFORT", "high"),
    quizEffort: effort(env, "QUIZ_EFFORT", "medium"),
    testOutcome: outcome(env, "TEST_OUTCOME"),
    runtimeTestOutcome: outcome(env, "RUNTIME_TEST_OUTCOME"),
    failAbove: score(env, "FAIL_ABOVE"),
    quizMinScore: score(env, "QUIZ_MIN_SCORE") ?? 100,
    quizSecret: text(env, "QUIZ_SECRET"),
    revealAnswers: bool(env, "REVEAL_ANSWERS", true),
    audience: text(env, "AUDIENCE") || "サービス",
    date: text(env, "DATE"),
  };
  const needsModel = mode === "merge-quiz" || mode === "daily-quiz" || (mode === "score" && inputs.review);
  if (needsModel) required(inputs.anthropicApiKey, "anthropic-api-key", `for mode '${mode}'${mode === "score" ? " with review: true" : ""}`);
  if (mode === "merge-quiz" || mode === "daily-quiz" || mode === "grade") {
    required(inputs.quizSecret, "quiz-secret", `for mode '${mode}'`);
    if (inputs.quizSecret.length < MIN_SECRET_CHARS) {
      throw new InputError(`quiz-secret must be at least ${MIN_SECRET_CHARS} characters.`);
    }
  }
  return inputs;
}
