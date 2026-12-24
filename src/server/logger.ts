const SECRET_KEYS = /^(authorization|x-api-key|api[-_]?key|password|secret|token|cookie|set-cookie)$/i;
const SECRET_VALUES = /\b(pm_(?:live|test|trial)_[\w-]+|sk-[\w-]{8,})|(Bearer\s+)[^\s"',]+|(postgres(?:ql)?:\/\/)[^\s"']+/gi;

/** Removes credentials from anything about to be logged, stored or shown. */
export function redact<T>(value: T, depth = 0): T {
  if (typeof value === "string") {
    return value.replace(SECRET_VALUES, (_m, _key, bearer?: string, pg?: string) => `${bearer ?? pg ?? ""}[redacted]`) as T;
  }
  if (depth > 6 || value === null || typeof value !== "object") return value;
  if (value instanceof Error) {
    return { name: value.name, message: redact(value.message), stack: redact(value.stack ?? "") } as T;
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1)) as T;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) ? "[redacted]" : redact(v, depth + 1)]),
  ) as T;
}

type Level = "info" | "warn" | "error";

/** One JSON object per line, which Vercel and most log tools index by field. */
function write(level: Level, event: string, fields: Record<string, unknown> = {}) {
  if (process.env.LOG_SILENT === "1") return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...redact(fields) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields?: Record<string, unknown>) => write("info", event, fields),
  warn: (event: string, fields?: Record<string, unknown>) => write("warn", event, fields),
  error: (event: string, fields?: Record<string, unknown>) => write("error", event, fields),
};
