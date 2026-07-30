type Level = "debug" | "info" | "warn" | "error";

const PREFIX: Record<Level, string> = {
  debug: "[debug]",
  info: "[info]",
  warn: "[warn]",
  error: "[error]",
};

export function log(level: Level, msg: string, extra?: unknown): void {
  const ts = new Date().toISOString();
  const line = `${ts} ${PREFIX[level]} ${msg}`;
  // eslint-disable-next-line no-console
  console[level === "error" ? "error" : "log"](line);
  if (extra !== undefined) {
    // eslint-disable-next-line no-console
    console.log(extra instanceof Error ? extra.stack : JSON.stringify(extra));
  }
}

export const logger = {
  debug: (msg: string, extra?: unknown) => log("debug", msg, extra),
  info: (msg: string, extra?: unknown) => log("info", msg, extra),
  warn: (msg: string, extra?: unknown) => log("warn", msg, extra),
  error: (msg: string, extra?: unknown) => log("error", msg, extra),
};
