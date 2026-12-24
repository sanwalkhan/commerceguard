import "server-only";
import { db } from "../db";
import { getEnv, isNonLiveSource } from "../env";
import { toAppError } from "../errors";
import { leftoverFacts } from "../interpret/shared";
import { ALLOWED_TOOLS, PricemendMcp } from "../mcp/client";
import { pricemendFor, recordCall } from "./usage";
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

/** Whether each setting is present. Never the value. */
export function configuration() {
  const env = getEnv();
  return {
    pricemendKey: Boolean(env.PRICEMEND_API_KEY),
    pricemendUrl: env.PRICEMEND_BASE_URL,
    mcpUrl: env.mcpUrl,
    openaiKey: Boolean(env.OPENAI_API_KEY),
    openaiModel: env.OPENAI_MODEL,
    password: Boolean(env.APP_PASSWORD && env.SESSION_SECRET),
    cron: Boolean(env.CRON_SECRET),
    ownerEmail: env.OWNER_EMAIL,
    nonLive: isNonLiveSource(env),
  };
}
