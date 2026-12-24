// Checks this app's client and schemas against the real Pricemend service.
//
//   npm run verify:live
//
// Reads PRICEMEND_API_KEY from .env.local. Uses about 16 REST calls and 4 MCP
// requests, and prints field names and types, never your key or full records.
import { config } from "dotenv";
import { investigationInputSchema } from "../src/lib/input";
import { factCards } from "../src/server/assistant/facts";
import { toAppError } from "../src/server/errors";
import { interpretDuty } from "../src/server/interpret/duty";
import { interpretEligibility } from "../src/server/interpret/eligibility";
import { interpretPolicy } from "../src/server/interpret/policy";
import { findMatches, interpretRecall } from "../src/server/interpret/recall";
import { readBatch, stockFinding } from "../src/server/interpret/stock";
import { redact } from "../src/server/logger";
import { ALLOWED_TOOLS, PricemendMcp } from "../src/server/mcp/client";
import { PricemendClient } from "../src/server/pricemend/client";

config({ path: [".env.local", ".env"], quiet: true });
process.env.LOG_SILENT = "1";

const baseUrl = (process.env.PRICEMEND_BASE_URL || "https://pricemend.com").replace(/\/+$/, "");
const apiKey = process.env.PRICEMEND_API_KEY || undefined;
const client = new PricemendClient({ baseUrl, apiKey });
let failures = 0;

const shape = (value: unknown): string =>
  value === null ? "null" : Array.isArray(value) ? `[${value.length ? shape(value[0]) : ""}]` : typeof value === "object" ? `{ ${Object.entries(value as object).map(([k, v]) => `${k}: ${v !== null && typeof v === "object" ? shape(v) : v === null ? "null" : typeof v}`).join(", ")} }` : typeof value;

async function check(name: string, run: () => Promise<string>) {
  try {
    console.log(`PASS  ${name}\n      ${await run()}`);
  } catch (error) {
    failures++;
    const message = error instanceof Error && error.name !== "AppError" ? error.message : toAppError(error).message;
    console.log(`FAIL  ${name}\n      ${redact(message)}`);
  }
}
const need = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };

console.log(`Checking ${baseUrl} ${apiKey ? "with your key" : "WITHOUT a key (PRICEMEND_API_KEY is empty)"}\n`);

if (apiKey) await check("API key", async () => `Accepted. Fields: ${shape(await client.usage())}`);

await check("Store search", async () => {
  const { matches } = await client.searchRetailers("best buy");
  need(matches.some((m) => m.id === "best_buy"), "best_buy was not among the matches");
  return `${matches.length} matches, including best_buy`;
});

await check("Return eligibility (Best Buy, bought 2026-11-01)", async () => {
  const f = interpretEligibility(await client.eligibility({ store: "best_buy", purchase_date: "2026-11-01" }), investigationInputSchema.parse({}), { policy: await client.retailer("best_buy") });
  need(f.deadline === "2027-01-15", `Expected the deadline 2027-01-15, got ${f.deadline}. The policy may have changed since December 2026`);
  return `${f.headline}. Return: ${f.canReturn}. Price adjustment: ${f.canAdjust}. Days left: ${f.daysLeft}. Confidence: ${f.confidence}. Sources: ${f.evidence.length}`;
});

await check("Return stays open after the price match ends (Target, bought 60 days ago)", async () => {
  const purchased = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
  const policy = await client.retailer("target");
  const raw = await client.eligibility({ store: "target", purchase_date: purchased, condition: "unopened" });
  const f = interpretEligibility(raw, investigationInputSchema.parse({}), { policy });
  need((policy.window_days ?? 0) <= 60 || f.canReturn === "yes", `Target's window is ${policy.window_days} days, but the app answered: ${f.canReturn}`);
  return `${f.headline}. Price adjustment: ${f.canAdjust}, last day ${f.adjustDeadline}. Pricemend itself said eligible: ${raw.eligible}, deadline: ${raw.deadline}`;
});

await check("Membership at Best Buy", async () => {
  const policy = await client.retailer("best_buy");
  const input = investigationInputSchema.parse({ member: true });
  const f = interpretEligibility(await client.eligibility({ store: "best_buy", purchase_date: "2026-12-20", member_tier: policy.member_tier ?? "member" }), input, { policy });
  need(f.windowDays === policy.member_window_days, `Expected ${policy.member_window_days} days, got ${f.windowDays}`);
  return `${f.headline}. ${f.windowKind}, ${f.windowDays} days`;
});

await check("Retailer policy (Best Buy)", async () => {
  const f = interpretPolicy(await client.retailer("best_buy"));
  need(f.outcome === "FOUND", "Only a partial record came back");
  return `${f.headline}. Sources: ${f.evidence.length}. Pages watched: ${f.sourceChecks.length}`;
});

await check("Recall check (Pricemend's documented example)", async () => {
  const raw = await client.checkRecall({ title: "CLAM Outdoors rechargeable hand warmer OCH01", brand: "CLAM Outdoors", model: "OCH01" });
  const f = interpretRecall(raw);
  console.log(`      Shape: ${shape(raw)}`);
  need(f.outcome !== "UNCLEAR", "The verdict was not recognised");
  need(f.outcome === "NONE_FOUND" || findMatches(raw).length, "A recall matched but its notice was not found in the response. Send the shape above to whoever maintains interpret/recall.ts");
  return `${f.headline}. Match: ${f.confidence}. Notices read: ${f.matches.length}`;
});

await check("Recall check for a list (uses 2 calls)", async () => {
  const raw = await client.checkRecalls([{ title: "plain wooden pencil" }, { title: "CLAM Outdoors rechargeable hand warmer OCH01", brand: "CLAM Outdoors", model: "OCH01" }]);
  console.log(`      Shape: ${shape(raw)}`);
  const results = readBatch(raw, 2);
  need(results, "The answer could not be matched to the products. Send the shape above");
  const outcomes = results!.map((r) => stockFinding(r).outcome);
  need(outcomes[1] === "CONFIRMED" && outcomes[0] !== "CONFIRMED", `Expected the second product to be recalled and not the first, got: ${outcomes.join(", ")}`);
  return `Results line up with the products: ${outcomes.join(", ")}`;
});

await check("Tariff code search", async () => `${(await client.searchHts("headphones", 3)).results.length} results`);

for (const [destination, name] of [["US", "United States"], ["GB", "United Kingdom"]] as const) {
  await check(`Import duty into the ${name} (6109.10, from Vietnam, 12,000)`, async () => {
    const input = investigationInputSchema.parse({ origin: "VN", destination, customsValue: 12000, htsCode: destination === "US" ? "6109.10.00.04" : "610910" });
    const raw = await client.duty({ hts_code: input.htsCode!, origin: "VN", destination, value: 12000 });
    const f = interpretDuty(raw, input);
    console.log(`      Shape: ${shape(raw)}`);
    need(f.outcome !== "INCOMPLETE", "No total_duty field came back");
    return `${f.headline}. Total with fees: ${f.totalWithFees ?? "not returned"}. Total with tax: ${f.totalWithTax ?? "not returned"}. Still needed: ${f.missing.length}. Extra fields shown: ${f.other.length}`;
  });
}

await check("MCP server", async () => {
  const mcp = await PricemendMcp.connect({ url: process.env.PRICEMEND_MCP_URL || `${baseUrl}/mcp`, apiKey });
  try {
    const tools = await mcp.listAllTools();
    const names = tools.map((t) => t.name);
    const missing = ALLOWED_TOOLS.filter((t) => !names.includes(t));
    const result = await mcp.callTool("eligibility", { store: "best_buy", purchase_date: "2026-11-01" });
    need(result.ok, "The eligibility tool returned an error");
    const fields = Object.keys((tools.find((t) => t.name === "check_recall")?.inputSchema.properties ?? {}) as object);
    const wanted: Record<string, string> = { title: "CLAM Outdoors rechargeable hand warmer OCH01", brand: "CLAM Outdoors", model: "OCH01" };
    const known = fields.filter((f) => f in wanted);
    const recallArgs = known.length ? Object.fromEntries(known.map((f) => [f, wanted[f]])) : { [fields[0] ?? "title"]: wanted.title };
    const recall = await mcp.callTool("check_recall", recallArgs);
    const [card] = factCards([{ name: "check_recall", args: {}, ok: recall.ok, data: recall.data }], "2026-12-25");
    need(card?.recall && card.recall !== "UNCLEAR", `The assistant's recall card could not be built from the MCP answer: ${shape(recall.data).slice(0, 600)}`);
    return `${names.length} tools. Called "eligibility": ${shape(result.data).slice(0, 160)}…${missing.length ? ` Not offered: ${missing.join(", ")}` : ""}`;
  } finally {
    await mcp.close();
  }
});

console.log(failures ? `\n${failures} failed.` : "\nEverything passed.");
process.exitCode = failures ? 1 : 0;
