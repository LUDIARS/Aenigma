// GitHub Actions workflow commands. The runner reads these from stdout, so this is
// the Action's logger (a shared service logger has no place inside a runner job).

function escapeData(value) {
  return String(value).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export function createLog(write = (line) => process.stdout.write(`${line}\n`)) {
  return {
    info: (message) => write(String(message)),
    notice: (message) => write(`::notice::${escapeData(message)}`),
    warning: (message) => write(`::warning::${escapeData(message)}`),
    error: (message) => write(`::error::${escapeData(message)}`),
    // Registers a value the runner must mask in every later log line.
    mask: (value) => {
      if (value) write(`::add-mask::${escapeData(value)}`);
    },
  };
}
