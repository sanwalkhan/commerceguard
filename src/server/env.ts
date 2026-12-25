import "server-only";
import { z } from "zod";

const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PRICEMEND_API_KEY: optional(z.string()),
  PRICEMEND_BASE_URL: z.preprocess(blankToUndefined, z.url().default("https://pricemend.com")),
  CPSC_BASE_URL: z.preprocess(blankToUndefined, z.url().default("https://www.saferproducts.gov")),
  PRICEMEND_MCP_URL: optional(z.url()),
  PRICEMEND_TIMEOUT_MS: z.preprocess(blankToUndefined, z.coerce.number().int().min(100).max(25_000).default(15_000)),
  OPENAI_API_KEY: optional(z.string()),
  OPENAI_MODEL: z.preprocess(blankToUndefined, z.string().default("gpt-5.6-terra")),
  DATABASE_URL: optional(z.string()),
  APP_PASSWORD: optional(z.string().min(12, "APP_PASSWORD must be at least 12 characters")),
  SESSION_SECRET: optional(z.string().min(32, "SESSION_SECRET must be at least 32 characters")),
  PUBLIC_ACCESS: optional(z.string()),
  OWNER_EMAIL: z.preprocess(blankToUndefined, z.email().default("owner@example.com")),
  CRON_SECRET: optional(z.string().min(16, "CRON_SECRET must be at least 16 characters")),
});

export type Env = z.infer<typeof envSchema> & { mcpUrl: string };

/** Reads and validates the environment. Error messages name variables, never values. */
export function getEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration. ${problems}`);
  }
  const base = parsed.data.PRICEMEND_BASE_URL.replace(/\/+$/, "");
  return { ...parsed.data, PRICEMEND_BASE_URL: base, mcpUrl: parsed.data.PRICEMEND_MCP_URL ?? `${base}/mcp` };
}

/** True when data comes from somewhere other than Pricemend itself, such as a test server. */
export function isNonLiveSource(env: Env = getEnv()): boolean {
  const live = (url: string) => {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && (hostname === "pricemend.com" || hostname.endsWith(".pricemend.com"));
  };
  return !live(env.PRICEMEND_BASE_URL) || !live(env.mcpUrl);
}
