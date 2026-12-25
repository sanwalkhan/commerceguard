// Client for Pricemend's remote MCP server. Independent of the assistant, the
// database and Next.js, so it can be tested and scripted on its own.
//
// Transport and auth follow https://pricemend.com/mcp: Streamable HTTP with an
// optional bearer key. Pricemend ignores a wrong key there instead of rejecting
// it, so test the key with the REST GET /v1/usage call, not with this.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { AppError } from "../errors";
import type { CallRecord } from "../pricemend/client";

export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown> };
export type McpToolResult = { ok: boolean; data: unknown };

/** The lookups the assistant may use. Tools that draft claims or notices are left out. */
export const ALLOWED_TOOLS = [
  "find_store",
  "store_policy",
  "return_deadline",
  "eligibility",
  "price_adjustment_rules",
  "statutory_rights",
  "check_recall",
  "lookup_hts_code",
  "search_hts_codes",
  "import_duty",
  "import_check",
  "landed_return_cost",
  "coverage",
] as const;

export type McpOptions = {
  url: string;
  apiKey?: string;
  timeoutMs?: number;
  onCall?: (record: CallRecord) => void | Promise<void>;
};

export class PricemendMcp {
  private constructor(
    private readonly client: Client,
    private readonly options: McpOptions,
  ) {}

  static async connect(options: McpOptions): Promise<PricemendMcp> {
    const transport = new StreamableHTTPClientTransport(new URL(options.url), {
      requestInit: { headers: options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}, redirect: "error" },
    });
    const client = new Client({ name: "commerceguard", version: "1.0.0" });
    const mcp = new PricemendMcp(client, options);
    await mcp.tracked("connect", () => client.connect(transport, { timeout: mcp.timeout }));
    return mcp;
  }

  private get timeout() {
    return this.options.timeoutMs ?? 20_000;
  }

  /** Every tool the server offers. */
  async listAllTools(): Promise<McpTool[]> {
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.tracked("tools/list", () => this.client.listTools({ cursor }, { timeout: this.timeout }));
      tools.push(...page.tools.map((t) => ({ name: t.name, description: t.description ?? "", inputSchema: t.inputSchema as Record<string, unknown> })));
      cursor = page.nextCursor;
    } while (cursor && tools.length < 500);
    return tools;
  }

  /** The offered tools the assistant may use. Names and schemas come from the server. */
  async listTools(): Promise<McpTool[]> {
    const allowed = new Set<string>(ALLOWED_TOOLS);
    return (await this.listAllTools()).filter((t) => allowed.has(t.name));
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    if (!(ALLOWED_TOOLS as readonly string[]).includes(name)) throw new AppError("FORBIDDEN", `The assistant may not use "${name}".`, 403);
    return this.tracked(name, async () => {
      const result = await this.client.callTool({ name, arguments: args }, undefined, { timeout: this.timeout });
      const data = readContent(result);
      return { ok: result.isError !== true && !isRefusal(data), data };
    });
  }

  async close() {
    await this.client.close().catch(() => undefined);
  }

  private async tracked<T>(operation: string, run: () => Promise<T>): Promise<T> {
    const started = performance.now();
    let errorCode: string | null = null;
    try {
      const value = await run();
      if ((value as { ok?: boolean } | undefined)?.ok === false) errorCode = "PRICEMEND_REJECTED";
      return value;
    } catch (error) {
      if (error instanceof AppError) throw error;
      const timedOut = error instanceof Error && /timed? ?out/i.test(error.message);
      errorCode = timedOut ? "PRICEMEND_TIMEOUT" : "PRICEMEND_UNREACHABLE";
      throw new AppError(errorCode as "PRICEMEND_TIMEOUT", timedOut ? "Pricemend's MCP server did not answer in time." : "Could not use Pricemend's MCP server. Try again shortly.", 502);
    } finally {
      await this.options.onCall?.({
        operation,
        statusCode: null,
        ok: errorCode === null,
        errorCode,
        durationMs: Math.round(performance.now() - started),
        attempts: 1,
      });
    }
  }
}

/** Pricemend can refuse a lookup without setting `isError`, and say so in the body. */
function isRefusal(data: unknown): boolean {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return false;
  const { error, detail } = data as Record<string, unknown>;
  return [error, detail].some((v) => typeof v === "string" && v !== "") && Object.keys(data).length <= 3;
}

/** Prefers structured output; otherwise parses text blocks as JSON where they are JSON. */
export function readContent(result: Record<string, unknown>): unknown {
  if (result.structuredContent !== undefined) return result.structuredContent;
  const blocks = Array.isArray(result.content) ? (result.content as { type: string; text?: string }[]) : [];
  const parsed = blocks
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => {
      try {
        return JSON.parse(b.text!) as unknown;
      } catch {
        return b.text;
      }
    });
  return parsed.length === 1 ? parsed[0] : parsed;
}
