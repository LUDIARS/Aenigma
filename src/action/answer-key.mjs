// Seals a quiz's answer key into the public comment that poses it.
//
// GitHub Actions has no storage between runs, so the key travels with the quiz:
// AES-256-GCM under a key derived from the repository secret `quiz-secret`. The
// quiz id is the associated data, so a sealed key copied onto another quiz fails
// to open, and the GCM tag means a key forged without the secret fails too.

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes as defaultRandomBytes } from "node:crypto";

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const SALT = "aenigma-answer-key-v1";

export class AnswerKeyError extends Error {}

function deriveKey(secret, quizId) {
  return Buffer.from(hkdfSync("sha256", Buffer.from(secret, "utf8"), SALT, `quiz:${quizId}`, 32));
}

export function sealAnswerKey({ quizId, questions }, secret, { randomBytes = defaultRandomBytes } = {}) {
  const payload = {
    quizId,
    questions: questions.map((question) => ({
      category: question.category,
      answer: question.answer,
      explanation: question.explanation,
      evidence: question.evidence,
    })),
  };
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, deriveKey(secret, quizId), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(quizId, "utf8"));
  const sealed = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `${VERSION}.${iv.toString("base64url")}.${sealed.toString("base64url")}`;
}

export function openAnswerKey(token, quizId, secret) {
  const [version, ivText, sealedText] = String(token ?? "").split(".");
  if (version !== VERSION || !ivText || !sealedText) throw new AnswerKeyError("answer key has an unknown format.");
  const iv = Buffer.from(ivText, "base64url");
  const sealed = Buffer.from(sealedText, "base64url");
  if (iv.length !== IV_BYTES || sealed.length <= TAG_BYTES) throw new AnswerKeyError("answer key is truncated.");
  try {
    const decipher = createDecipheriv(ALGORITHM, deriveKey(secret, quizId), iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(quizId, "utf8"));
    decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
    const plain = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - TAG_BYTES)), decipher.final()]);
    const payload = JSON.parse(plain.toString("utf8"));
    if (payload.quizId !== quizId || !Array.isArray(payload.questions)) {
      throw new AnswerKeyError("answer key does not belong to this quiz.");
    }
    return payload;
  } catch (error) {
    if (error instanceof AnswerKeyError) throw error;
    // GCM authentication failure: wrong secret, tampered text, or another quiz's key.
    throw new AnswerKeyError("answer key failed authentication.");
  }
}
