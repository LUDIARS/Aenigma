// Step outputs and the job summary, written to the files the runner names.

import { appendFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

export function createOutputs(env = process.env, append = appendFileSync) {
  return {
    set(name, value) {
      const file = env.GITHUB_OUTPUT;
      if (!file) return;
      // Heredoc form: a value may contain newlines; the delimiter cannot collide with it.
      const delimiter = `aenigma_${randomUUID()}`;
      append(file, `${name}<<${delimiter}\n${value}\n${delimiter}\n`, "utf8");
    },
    summary(markdown) {
      const file = env.GITHUB_STEP_SUMMARY;
      if (!file) return;
      append(file, `${markdown}\n`, "utf8");
    },
  };
}
