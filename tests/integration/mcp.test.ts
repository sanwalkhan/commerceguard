import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PricemendMcp, readContent } from "@/server/mcp/client";
import type { CallRecord } from "@/server/pricemend/client";
import { startStub, TEST_KEY } from "../stub/server";

describe("MCP client over Streamable HTTP", () => {
  let stub: Awaited<ReturnType<typeof startStub>>;
  let mcp: PricemendMcp;
  const calls: CallRecord[] = [];
  beforeAll(async () => {
    stub = await startStub();
    mcp = await PricemendMcp.connect({ url: `${stub.url}/mcp`, apiKey: TEST_KEY, onCall: (r) => void calls.push(r) });
  });
  afterAll(async () => { await mcp.close(); await stub.close(); });

  it("offers the assistant only the allowed lookups", async () => {
    expect((await mcp.listAllTools()).map((t) => t.name)).toContain("prepare_claim");
    expect((await mcp.listTools()).map((t) => t.name)).toEqual(["find_store", "store_policy", "eligibility", "check_recall"]);
    await expect(mcp.callTool("prepare_claim", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("calls a tool with the key and records it", async () => {
    const result = await mcp.callTool("eligibility", { store: "northline_us", purchase_date: "2026-12-01" });
    expect(result).toMatchObject({ ok: true, data: { eligible: true } });
    expect(stub.seen.filter((s) => s.method === "POST").every((s) => s.authorized)).toBe(true);
    expect(calls.at(-1)).toMatchObject({ operation: "eligibility", ok: true });
  });

  it("reports a tool error as a failed lookup", async () => {
    expect(await mcp.callTool("eligibility", { store: "x", purchase_date: "2026-12-01" })).toMatchObject({ ok: false });
    expect(await mcp.callTool("store_policy", { store: "gone_us" })).toMatchObject({ ok: false, data: { error: "no such store" } });
  });

  it("explains an unreachable server", async () => {
    await expect(PricemendMcp.connect({ url: "http://127.0.0.1:1/mcp", timeoutMs: 1000 })).rejects.toMatchObject({ code: "PRICEMEND_UNREACHABLE" });
  });

  it("prefers structured content, then JSON text, then plain text", () => {
    expect(readContent({ structuredContent: { a: 1 }, content: [] })).toEqual({ a: 1 });
    expect(readContent({ content: [{ type: "text", text: '{"a":1}' }] })).toEqual({ a: 1 });
    expect(readContent({ content: [{ type: "text", text: "hello" }, { type: "text", text: "2" }] })).toEqual(["hello", 2]);
  });
});
