// Public surface of the Aenigma core: pure, dependency-free functions shared by
// the GitHub Action and by Revisor. Nothing here reads the network, the disk,
// the clock or the environment; callers inject what they fetched.

export {
  CHANGE_KINDS,
  classifyChange,
  classifyPath,
  diffLineStats,
  isDependencyOnlyChange,
  isDocsOnlyChange,
  isDocsOrConfigOnlyChange,
  isNativeSource,
} from "./change-classification.mjs";
export {
  RISK_BANDS,
  RUNTIME_CHECK_MARKER,
  RUNTIME_VERIFICATION_REQUIRED_SCORE,
  assessMergeRisk,
  assessRuntimeVerification,
  riskBandOf,
  scoreFactors,
} from "./merge-risk.mjs";
export { redactSecretLines, scanAddedDiffForLeaks, scanTextForLeaks } from "./leakage.mjs";
export {
  CHOICE_COUNT,
  MIN_PER_CATEGORY,
  QUIZ_CATEGORIES,
  QUIZ_SIZE,
  publicQuiz,
  scoreAttempt,
  validateAttempt,
  validateQuestions,
} from "./quiz-model.mjs";
export { parseQuizReply, quizPrompt } from "./quiz-prompt.mjs";
export {
  MAX_MATERIAL_CHARS,
  boundDocuments,
  buildDailyMaterial,
  buildMergeMaterial,
  evidencePaths,
  selectDailyPaths,
} from "./quiz-material.mjs";
export { dayNumber, isQuizDate, jstDate, pickFeatureDocs } from "./quiz-rotation.mjs";
export { extractJsonObjects, parseJsonObjects } from "./json-objects.mjs";
