import "server-only";
import { db } from "../db";
import { getEnv, isNonLiveSource } from "../env";
import { toAppError } from "../errors";
import { leftoverFacts } from "../interpret/shared";
import { ALLOWED_TOOLS, PricemendMcp } from "../mcp/client";
import { pricemendFor, recordCall } from "./usage";
import { accessMode } from "@/lib/session";
import type { Fact } from "@/lib/views";

export type Probe = { name: string; ok: boolean; detail: string; durationMs: number };

async function probe(name: string, run: () => Promise<string>): Promise<Probe> {
  const started = performance.now();
  const finish = (ok: boolean, detail: string) => ({ name, ok, detail, durationMs: Math.round(performance.now() - started) });
  try {
    return finish(true, await run());
  } catch (error) {
    return finish(false, toAppError(error).message);
  }
}

/** Runs only when asked: it makes up to four Pricemend calls, and trial keys have 200. */
export async function checkConnections(userId: string) {
  const env = getEnv();
  const pricemend = pricemendFor({ userId });
  let plan: Fact[] = [];
  const probes = await Promise.all([
    probe("Database", async () => {
      await db().$queryRaw`SELECT 1`;
      return "Connected";
    }),
    probe("Pricemend API key", async () => {
      if (!env.PRICEMEND_API_KEY) throw new Error("no key");
      plan = leftoverFacts(await pricemend.usage(), []);
      return "Key accepted";
    }).then((p) => (env.PRICEMEND_API_KEY ? p : { ...p, detail: "PRICEMEND_API_KEY is not set. Pricemend answers a few calls a day without one, with full records only for its example stores." })),
    probe("Recall data", async () => {
      const { synced } = await pricemend.recallStatus();
      const latest = Object.values(synced ?? {}).filter((v) => v !== null).sort().at(-1);
      return latest ? `Last synced ${latest.replace("T", " ").replace("Z", " UTC")}` : "Reachable";
    }),
    probe("Tariff data", async () => {
      const s = await pricemend.tariffStatus();
      return s.hts_revision ? `HTS ${s.hts_revision}` : "Reachable";
    }),
    probe("Pricemend MCP server", async () => {
      const mcp = await PricemendMcp.connect({ url: env.mcpUrl, apiKey: env.PRICEMEND_API_KEY, onCall: (r) => recordCall("MCP", r, { userId }) });
      try {
        const names = (await mcp.listAllTools()).map((t) => t.name);
        const usable = ALLOWED_TOOLS.filter((t) => names.includes(t)).length;
        return `${names.length} tools offered, ${usable} used by the assistant`;
      } finally {
        await mcp.close();
      }
    }),
  ]);
  return { checkedAt: new Date().toISOString(), probes, plan };
}

export type Connection = { state: "connected" | "not_configured" | "auth_failed" | "unavailable" | "unchecked"; detail: string; at: string | null };

const AUTH_CODES = ["PRICEMEND_AUTH", "PRICEMEND_PLAN"];

/** What the last real call showed. Nothing is assumed when there has been none. */
export async function lastConnection(userId: string): Promise<Connection> {
  if (!getEnv().PRICEMEND_API_KEY) return { state: "not_configured", detail: "Add PRICEMEND_API_KEY on the server to use your own plan.", at: null };
  const last = await db().apiUsageLog.findFirst({ where: { userId, channel: "REST" }, orderBy: { createdAt: "desc" } });
  if (!last) return { state: "unchecked", detail: "No calls have been made yet.", at: null };
  const at = last.createdAt.toISOString();
  if (last.ok) return { state: "connected", detail: "The last lookup worked.", at };
  if (AUTH_CODES.includes(last.errorCode ?? "")) return { state: "auth_failed", detail: "Pricemend refused the key or the plan has ended.", at };
  if (["PRICEMEND_NOT_FOUND", "PRICEMEND_REJECTED"].includes(last.errorCode ?? "")) return { state: "connected", detail: "Pricemend answered, but couldn't use the last request.", at };
  if (last.errorCode === "PRICEMEND_RATE_LIMITED") return { state: "unavailable", detail: "Pricemend's call limit was reached.", at };
  return { state: "unavailable", detail: "The last lookup didn't get an answer.", at };
}

/** Tests the key alone, with one call. */
export async function testConnection(userId: string): Promise<Connection> {
  if (getEnv().PRICEMEND_API_KEY) await pricemendFor({ userId }).usage().catch(() => undefined);
  return lastConnection(userId);
}

/** Whether each setting is present. Never the value. */
export function configuration() {
  const env = getEnv();
  return {
    pricemendKey: Boolean(env.PRICEMEND_API_KEY),
    pricemendUrl: env.PRICEMEND_BASE_URL,
    mcpUrl: env.mcpUrl,
    openaiKey: Boolean(env.OPENAI_API_KEY),
    openaiModel: env.OPENAI_MODEL,
    password: accessMode(env) === "password",
    cron: Boolean(env.CRON_SECRET),
    ownerEmail: env.OWNER_EMAIL,
    nonLive: isNonLiveSource(env),
  };
}
