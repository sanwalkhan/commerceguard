// Stand-in for Pricemend (REST and MCP) and OpenAI, for automated tests only.
// Nothing in src/ imports this, and the app shows a "Not live data" banner
// whenever its base URL is not pricemend.com.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import * as fx from "../fixtures/pricemend.ts";

export const TEST_KEY = "pm_test_stubkey";
export type Seen = { method: string; path: string; body: unknown; authorized: boolean };

const readBody = async (req: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString();
  return text ? (JSON.parse(text) as unknown) : undefined;
};
const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(body));
};

function mcpServer() {
  const server = new McpServer({ name: "pricemend-stub", version: "0" });
  const text = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }] });
  server.registerTool("find_store", { description: "Resolve a shop name", inputSchema: { query: z.string() } }, async () => text(fx.search));
  server.registerTool("store_policy", { description: "Policy", inputSchema: { store: z.string() } }, async ({ store }) => text(store === "gone_us" ? { error: "no such store" } : store === "harbor_us" ? fx.harbor : fx.retailer));
  server.registerTool("eligibility", { description: "Eligibility", inputSchema: { store: z.string(), purchase_date: z.string(), item_category: z.string().optional() } }, async ({ store, item_category }) =>
    item_category ? { content: [{ type: "text" as const, text: "item_category was refused: that retailer publishes one general return window." }] } : store === "harbor_us" ? text(fx.harborEligibility("2026-10-20", new Date().toISOString().slice(0, 10))) : store === "northline_us" ? text(fx.eligibility) : { ...text({ error: "no such store" }), isError: true });
  server.registerTool("check_recall", { description: "Recall check", inputSchema: { query: z.string().optional() } }, async () => text(fx.recallConfirmed));
  server.registerTool("prepare_claim", { description: "Must never reach the assistant" }, async () => text({}));
  return server;
}

/** A scripted model: looks up first, then answers from the lookup. */
function model(body: { input: { type?: string; role?: string; content?: unknown }[]; tools: { name: string }[] }) {
  const question = String(body.input.findLast((i) => i.role === "user")?.content ?? "").toLowerCase();
  const lastUser = body.input.findLastIndex((i) => i.role === "user");
  const looked = body.input.slice(lastUser).some((i) => i.type === "function_call_output");
  const base = { id: "resp_1", object: "response", created_at: 0, status: "completed", model: "stub", error: null, incomplete_details: null };
  const message = (a: object) => ({ ...base, output: [{ id: "msg_1", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", annotations: [], text: JSON.stringify({ kind: "answer", answer: "", missing_information: [], source_urls: [], ...a }) }] }] });
  if (question.includes("when did i buy")) return message({ kind: "needs_information", answer: "What was the purchase date?", missing_information: ["Purchase date"] });
  if (question.includes("from memory")) return message({ answer: "Northline gives you a while to return things." });
  if (!looked) {
    const recall = question.includes("recall") || question.includes("safe");
    return { ...base, output: [{ id: "fc_1", type: "function_call", call_id: "call_1", status: "completed", name: recall ? "check_recall" : "eligibility", arguments: JSON.stringify(recall ? { query: "hand warmer" } : { store: "northline_us", purchase_date: "2026-12-01", ...(question.includes("electronics") ? { item_category: "electronics" } : {}) }) }] };
  }
  if (question.includes("small lie")) return message({ answer: "You have 20 days and pay a 10% fee." });
  if (question.includes("safe")) return message({ answer: "No recall was found, so it is safe to sell." });
  if (question.includes("invent")) return message({ answer: "You have 90 days and pay a $75 fee." });
  if (question.includes("recall")) return message({ answer: "This matches a recall dated October 2, 2026. Stop using it and ask for a refund.", source_urls: ["https://recalls.example/00-000"] });
  return message({ answer: "Yes. You can return it until January 20, 2027. A 12% restocking fee applies to opened cameras.", source_urls: ["https://northline.example/return-policy", "https://made-up.example/"] });
}

export async function startStub(port = 0): Promise<{ url: string; seen: Seen[]; official: string[]; close: () => Promise<void>; server: Server }> {
  const seen: Seen[] = [];
  const official: string[] = [];
  let batches = 0;
  const flaky = new Map<string, number>();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://stub");
    const { pathname, searchParams: q } = url;
    const authorized = req.headers.authorization === `Bearer ${TEST_KEY}`;
    const body = await readBody(req);
    // The safety commission's own service: no key, and only a recall number is sent.
    if (pathname === "/RestWebServices/Recall") {
      official.push(url.search);
      if (q.get("RecallDateStart")) return send(res, 200, [fx.officialNotice, fx.newNotice()]);
      return send(res, 200, q.get("RecallNumber") === "00000" ? [fx.officialNotice] : []);
    }
    seen.push({ method: req.method ?? "", path: pathname + url.search, body, authorized });

    if (pathname === "/mcp") {
      if (req.method !== "POST") return send(res, 405, {});
      const mcp = mcpServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => void mcp.close());
      await mcp.connect(transport);
      return transport.handleRequest(req, res, body);
    }
    if (pathname === "/openai/v1/responses") return send(res, 200, model(body as Parameters<typeof model>[0]));

    if (req.headers.authorization && !authorized) return send(res, 401, { detail: "This key isn't valid." });
    const fields = (body ?? {}) as Record<string, string | undefined>;
    switch (`${req.method} ${pathname}`) {
      case "GET /v1/usage":
        return authorized ? send(res, 200, fx.usage) : send(res, 401, { detail: "This endpoint needs a key." });
      case "GET /v1/search":
        return send(res, 200, q.get("q")?.startsWith("north") ? fx.search : q.get("q")?.startsWith("harb") ? { query: "harbor", matches: [{ id: "harbor_us", name: "Harbor", country: "US" }] } : { query: q.get("q"), matches: [] });
      case "GET /v1/hts/search":
        return send(res, 200, fx.htsSearch);
      case "GET /v1/recalls/status":
        return send(res, 200, fx.recallStatus);
      case "GET /v1/tariff/status":
        return send(res, 200, fx.tariffStatus);
      case "GET /v1/eligibility": {
        const store = q.get("store") ?? "";
        if (store === "flaky_us") {
          const n = (flaky.get(store) ?? 0) + 1;
          flaky.set(store, n);
          return n % 3 !== 0 ? send(res, 502, { detail: "bad gateway" }) : send(res, 200, fx.eligibility);
        }
        // The real service refuses these, so the stand-in must too.
        const condition = q.get("condition");
        if (condition && !["unopened", "opened", "used"].includes(condition)) return send(res, 422, { detail: `condition was '${condition}'. Use 'unopened', 'opened', or 'used'.` });
        const category = q.get("item_category");
        if (category && !(store === "grove_us" && fx.grove.categories_available.includes(category))) return send(res, 422, { detail: `item_category was '${category}', but that retailer publishes one general return window rather than a per-category chart.` });
        if (store === "harbor_us") return send(res, 200, fx.harborEligibility(q.get("purchase_date") ?? "", new Date().toISOString().slice(0, 10)));
        if (store === "grove_us") return send(res, 200, { ...fx.eligibility, store, name: "Grove", item_category: category });
        if (store !== "northline_us") return send(res, 404, { detail: `There is no retailer called '${store}'.` });
        // Any text at all counts as a member.
        if (q.get("member_tier")) return send(res, 200, fx.memberEligibility);
        if (!q.get("purchase_date")) return send(res, 422, { detail: "purchase_date is needed." });
        return send(res, 200, fx.eligibility);
      }
      case "GET /v1/retailers/northline_us":
      case "GET /v1/retailers/flaky_us":
      case "GET /v1/retailers/harbor_us":
      case "GET /v1/retailers/grove_us": {
        const record = pathname.endsWith("harbor_us") ? fx.harbor : pathname.endsWith("grove_us") ? fx.grove : fx.retailer;
        const category = q.get("category");
        if (category && !(record === fx.grove && fx.grove.categories_available.includes(category))) return send(res, 422, { detail: `category was '${category}', but there is nothing to narrow.` });
        return send(res, 200, category ? { ...record, window_days: 30 } : record);
      }
      case "POST /v1/recalls/check": {
        const words = `${fields.title ?? ""} ${fields.model ?? ""} ${fields.brand ?? ""}`.toLowerCase();
        if (words.includes("quota")) return send(res, 429, { detail: "Monthly limit reached." }, { "Retry-After": "86400" });
        return send(res, 200, words.includes("hw-10") ? fx.recallConfirmed : words.includes("warmer") ? fx.recallPossible : fx.recallNone);
      }
      case "POST /v1/recalls/check/batch": {
        const items = (body as { items?: Record<string, string>[] }).items ?? [];
        if (!items.length || items.length > 100) return send(res, 422, { detail: "Send 1 to 100 items." });
        const words = items.map((i) => `${i.title ?? ""} ${i.model ?? ""}`.toLowerCase());
        if (words.some((w) => w.includes("quota"))) return send(res, 429, { detail: "Monthly limit reached." }, { "Retry-After": "86400" });
        if (words.some((w) => w.includes("short answer"))) return send(res, 200, { results: [fx.recallConfirmed] });
        if (words.some((w) => w.includes("newly recalled"))) batches++;
        // "newly recalled" is clean the first time and recalled after that.
        return send(res, 200, { count: items.length, results: words.map((w) => (w.includes("hw-10") || (w.includes("newly recalled") && batches > 1) ? fx.recallConfirmed : w.includes("warmer") ? fx.recallPossible : fx.recallNone)) });
      }
      case "POST /v1/tariff/duty":
        return send(res, 200, fields.destination === "GB" ? fx.dutyGB : fx.dutyUS);
      default:
        return send(res, 404, { detail: "Not Found" });
    }
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen,
    official,
    server,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startStub(Number(process.env.STUB_PORT ?? 4010));
  console.log(`Test stub listening on ${url}`);
}
