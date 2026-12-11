// Loads every module (parse and link) so a broken import fails CI before a
// workflow run does. main.mjs is excluded: importing it runs the Action.

import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = join(root, "src", "action", "main.mjs");

function modules(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return modules(path);
    return entry.name.endsWith(".mjs") && path !== ENTRY ? [path] : [];
  });
}

const paths = modules(join(root, "src"));
for (const path of paths) await import(pathToFileURL(path).href);
process.stdout.write(`loaded ${paths.length} modules: ${paths.map((path) => relative(root, path)).join(", ")}\n`);
