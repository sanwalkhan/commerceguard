// The real services, database and HTTP client against the test stub.
// Needs a migrated database in TEST_DATABASE_URL; every table in it is emptied.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Check } from "@/lib/input";
import { createInvestigationSchema } from "@/lib/input";
import type { CheckResult, FindingByCheck } from "@/lib/views";
import { createStockSchema } from "@/lib/stock";
import { startStub, TEST_KEY } from "../stub/server";

const url = process.env.TEST_DATABASE_URL;
if (!url) console.warn("TEST_DATABASE_URL is not set, so database tests are skipped.");

describe.skipIf(!url)("services", async () => {
  const { db } = await import("@/server/db");
  const investigations = await import("@/server/services/investigations");
  const retention = await import("@/server/services/retention");
  const usage = await import("@/server/services/usage");
  const assistant = await import("@/server/services/assistant");
  const health = await import("@/server/services/health");
  const stock = await import("@/server/services/stock");
  const alerts = await import("@/server/services/alerts");
  const sessions = await import("@/server/services/sessions");
  let stub: Awaited<ReturnType<typeof startStub>>;
  let userId: string;

  beforeAll(async () => {
    stub = await startStub();
    Object.assign(process.env, { DATABASE_URL: url, PRICEMEND_BASE_URL: stub.url, CPSC_BASE_URL: stub.url, PRICEMEND_API_KEY: TEST_KEY, OPENAI_API_KEY: "sk-test-openai", OPENAI_BASE_URL: `${stub.url}/openai/v1` });
  });
  afterAll(async () => { await stub.close(); await db().$disconnect(); });
  beforeEach(async () => {
    await db().user.deleteMany();
    await Promise.all([db().apiUsageLog.deleteMany(), db().callReservation.deleteMany(), db().signInAttempt.deleteMany(), db().session.deleteMany()]);
    userId = (await db().user.create({ data: { email: "t@example.com" } })).id;
    stub.seen.length = 0;
  });

  const run = (checks: Check[], input: object, idempotencyKey = crypto.randomUUID()) =>
    investigations.createInvestigation(userId, createInvestigationSchema.parse({ idempotencyKey, checks, input }));
  const purchase = { retailerId: "northline_us", retailerName: "Northline", purchaseDate: "2026-12-01" };
  const finding = <C extends Check>(results: CheckResult[], check: C) => {
    const r = results.find((x) => x.check === check);
    if (r?.status !== "SUCCEEDED") throw new Error(`${check}: ${JSON.stringify(r)}`);
    return r.finding as FindingByCheck[C];
  };

  it("runs a full investigation, stores it and reads it back", async () => {
    const view = await run(["ELIGIBILITY", "RECALL", "DUTY", "POLICY"], { ...purchase, productName: "Hand warmer", brand: "Emberline", model: "HW-10", htsCode: "6109.10.00.04", origin: "VN", customsValue: "10000" });
    expect(view.status).toBe("COMPLETED");
    expect(finding(view.results, "ELIGIBILITY").outcome).toBe("RETURN_OPEN");
    expect(finding(view.results, "RECALL")).toMatchObject({ outcome: "CONFIRMED", evidence: [{ url: "https://recalls.example/00-000" }] });
    expect(finding(view.results, "DUTY").totalDuty).toBe(1500);
    expect(finding(view.results, "POLICY").evidence).toHaveLength(3);
    expect(await investigations.getInvestigation(userId, view.id)).toEqual(view);

    expect(stub.seen).toHaveLength(4);
    expect(stub.seen.every((s) => s.authorized)).toBe(true);
    expect(stub.seen.find((s) => s.path === "/v1/tariff/duty")?.body).toEqual({ hts_code: "6109.10.00.04", origin: "VN", destination: "US", value: 10000, mode: "ocean", claim_preference: false });
    expect(await db().apiUsageLog.count({ where: { investigationId: view.id, ok: true } })).toBe(4);
    expect(await db().tariffResult.findFirst({ select: { htsCode: true, totalDuty: true } })).toMatchObject({ htsCode: "6109.10.00.04" });
  });

  it("runs once for a repeated submit, even when both arrive together", async () => {
    const key = crypto.randomUUID();
    const [a, b] = await Promise.all([run(["POLICY"], purchase, key), run(["POLICY"], purchase, key)]);
    const c = await run(["POLICY"], purchase, key);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect(stub.seen).toHaveLength(1);
  });

  it("keeps the good results when one check fails or lacks details", async () => {
    const view = await run(["ELIGIBILITY", "RECALL", "DUTY"], { ...purchase, model: "quota" });
    expect(view.status).toBe("PARTIAL");
    expect(view.results.map((r) => r.status)).toEqual(["SUCCEEDED", "FAILED", "INSUFFICIENT_INPUT"]);
    expect(view.results[1]).toMatchObject({ code: "PRICEMEND_RATE_LIMITED" });
    expect(stub.seen.some((s) => s.path.includes("tariff"))).toBe(false);
  });

  it("spends no call when nothing can be checked", async () => {
    await expect(run(["RECALL"], { brand: "Emberline" })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(stub.seen).toHaveLength(0);
    expect(await db().investigation.count()).toBe(0);
  });

  it("explains an unknown store, and recovers from brief outages", async () => {
    const missing = await run(["POLICY"], { retailerId: "nowhere_us" });
    expect(missing).toMatchObject({ status: "FAILED", results: [{ status: "FAILED", code: "PRICEMEND_NOT_FOUND" }] });
    expect((await run(["ELIGIBILITY"], { ...purchase, retailerId: "flaky_us" })).status).toBe("COMPLETED");
    expect(await db().apiUsageLog.findFirst({ where: { attempts: 3 } })).toMatchObject({ ok: true });
  });

  it("never sends Pricemend an input it refuses, and reads the right return date", async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const view = await run(["ELIGIBILITY", "POLICY"], { retailerId: "harbor_us", retailerName: "Harbor", purchaseDate: day(60), category: "cameras", condition: "opened", member: true });
    expect(view.status).toBe("COMPLETED");
    expect(finding(view.results, "ELIGIBILITY")).toMatchObject({ canReturn: "yes", canAdjust: "no", deadline: day(-30), windowDays: 90 });
    // One read of the store's record serves both checks. No category or member value is sent.
    expect(stub.seen.map((s) => s.path)).toEqual(["/v1/retailers/harbor_us", `/v1/eligibility?store=harbor_us&purchase_date=${day(60)}&condition=opened&channel=online`]);
    expect((await investigations.listInvestigations(userId)).items[0]).toMatchObject({ deadline: day(-30), checks: [{ outcome: "RETURN_OPEN" }, { outcome: "FOUND" }] });
  });

  it("sends membership and category only where the store has them", async () => {
    await run(["ELIGIBILITY"], { ...purchase, member: true });
    expect(stub.seen.at(-1)!.path).toContain("member_tier=Northline+Plus");
    const view = await run(["ELIGIBILITY"], { ...purchase, retailerId: "grove_us", category: "cameras" });
    expect(stub.seen.at(-1)!.path).toContain("item_category=Cameras+%26+lenses");
    expect(view.status).toBe("COMPLETED");
  });

  it("corrects a record saved before the store's policy was kept", async () => {
    const view = await run(["ELIGIBILITY"], purchase);
    const { harborEligibility } = await import("../fixtures/pricemend");
    await db().eligibilityResult.updateMany({ data: { raw: harborEligibility("2026-10-20", "2026-12-24"), outcome: "WINDOW_CLOSED" } });
    expect(finding((await investigations.getInvestigation(userId, view.id))!.results, "ELIGIBILITY").canReturn).toBe("unknown");
    expect((await investigations.listInvestigations(userId)).items[0]!.checks[0]!.outcome).toBe("UNKNOWN");
  });

  it("counts every attempt, and removes a deleted record's product", async () => {
    await run(["ELIGIBILITY"], { ...purchase, retailerId: "flaky_us" });
    expect(await usage.usageSummary(userId)).toMatchObject({ failed: 2 });
    const view = await run(["RECALL"], { productName: "Private prototype" });
    await investigations.deleteInvestigation(userId, view.id);
    expect(await db().product.count()).toBe(0);
  });

  it("reports a rejected key without exposing it", async () => {
    process.env.PRICEMEND_API_KEY = "pm_test_wrong";
    try {
      const view = await run(["POLICY"], purchase);
      expect(view.results[0]).toMatchObject({ status: "FAILED", code: "PRICEMEND_AUTH" });
      expect(JSON.stringify(view)).not.toContain("pm_test_wrong");
    } finally {
      process.env.PRICEMEND_API_KEY = TEST_KEY;
    }
  });

  it("lists, searches and summarises stored investigations", async () => {
    await run(["ELIGIBILITY"], purchase);
    await run(["RECALL"], { productName: "Hand warmer", model: "HW-10" });
    expect((await investigations.listInvestigations(userId, { query: "warmer" })).items.map((i) => i.title)).toEqual(["Hand warmer"]);
    expect((await investigations.listInvestigations(userId, { query: "northl" })).total).toBe(1);
    expect((await investigations.listInvestigations(userId, { check: "RECALL" })).total).toBe(1);
    const { attention, total } = await investigations.overview(userId);
    expect(total).toBe(2);
    expect(attention[0]).toMatchObject({ kind: "RECALL_CONFIRMED", title: "Hand warmer" });
    expect(await usage.usageSummary(userId)).toMatchObject({ total: 3, failed: 0, successRate: 1 });
  });

  it("filters and sorts the history, and counts only stored records", async () => {
    await run(["POLICY"], purchase);
    await run(["RECALL"], { productName: "Hand warmer", brand: "Emberline", model: "HW-10" });
    await run(["RECALL", "DUTY"], { productName: "kettle", brand: "Brill", model: "K1" });
    const titles = async (o: object) => (await investigations.listInvestigations(userId, o)).items.map((i) => i.title);
    expect(await investigations.historyStores(userId)).toEqual(["Northline"]);
    expect(await titles({ store: "Northline" })).toHaveLength(1);
    expect(await titles({ result: "attention" })).toEqual(["Emberline Hand warmer"]);
    expect(await titles({ result: "incomplete" })).toEqual(["Brill kettle"]);
    expect(await titles({ oldestFirst: true })).toEqual((await titles({})).reverse());
    expect(await investigations.totals(userId)).toEqual({ investigations: 3, returns: 0, recallMatches: 1, listedMatches: 0, tariffs: 1 });
    const other = (await db().user.create({ data: { email: "o@example.com" } })).id;
    expect(await investigations.totals(other)).toEqual({ investigations: 0, returns: 0, recallMatches: 0, listedMatches: 0, tariffs: 0 });
    expect((await investigations.listProducts(other)).total).toBe(0);
  });

  it("counts a recalled product once, however many checks or lists it is in", async () => {
    for (let i = 0; i < 2; i++) await run(["RECALL"], { productName: "Hand warmer", brand: "Emberline", model: "HW-10" });
    await stock.createStockList(userId, createStockSchema.parse({ idempotencyKey: crypto.randomUUID(), name: "a", currency: "USD", rows: [{ name: "Warmer", brand: "EMBERLINE", model: "hw-10" }] }));
    expect(await investigations.totals(userId)).toMatchObject({ investigations: 2, recallMatches: 1, listedMatches: 1 });
  });

  it("keeps one saved product however often it is checked", async () => {
    for (let i = 0; i < 2; i++) await run(["RECALL"], { productName: "Hand warmer", brand: "Emberline", model: "HW-10" });
    const { items, total } = await investigations.listProducts(userId, { query: "hw-10" });
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ checks: 2 });
    expect((await investigations.listProducts(userId, { query: "sofa" })).total).toBe(0);
  });

  it("reports the connection from the last real call", async () => {
    expect((await health.lastConnection(userId)).state).toBe("unchecked");
    await run(["POLICY"], purchase);
    expect((await health.lastConnection(userId)).state).toBe("connected");
    process.env.PRICEMEND_API_KEY = "pm_test_wrong";
    try { expect((await health.testConnection(userId)).state).toBe("auth_failed"); } finally { process.env.PRICEMEND_API_KEY = TEST_KEY; }
    expect((await health.testConnection(userId)).state).toBe("connected");
    await run(["RECALL"], { productName: "quota" });
    expect((await health.lastConnection(userId)).state).toBe("unavailable");
  });

  it("reports each step as it happens", async () => {
    const seen: string[] = [];
    await investigations.createInvestigation(userId, createInvestigationSchema.parse({ idempotencyKey: crypto.randomUUID(), checks: ["RECALL", "DUTY"], input: { productName: "kettle" } }), (e) => seen.push(e.type === "check" ? `${e.check} ${e.state}` : e.type));
    expect(seen[0]).toBe("accepted");
    expect(seen.at(-1)).toBe("saving");
    expect(seen.indexOf("RECALL asking")).toBeLessThan(seen.indexOf("RECALL SUCCEEDED"));
    expect(seen).toContain("DUTY INSUFFICIENT_INPUT");
    expect(seen).not.toContain("DUTY asking");
  });

  it("settles a possible match with the agency's own notice", async () => {
    const possible = async (model: string, brand = "Emberline") => finding((await run(["RECALL"], { productName: "hand warmer", brand, model })).results, "RECALL");
    expect(await possible("HW-20")).toMatchObject({ outcome: "CONFIRMED", matches: [{ official: { status: "LISTED", brand: true } }] });
    expect(await possible("HW-20-B")).toMatchObject({ outcome: "POSSIBLE", headline: "The official notice leaves this model out" });
    expect((await possible("HW-20", "Brill")).outcome).toBe("POSSIBLE");
    expect(await possible("HW-99")).toMatchObject({ outcome: "POSSIBLE", headline: "The recall names other models" });
    // Only a recall number leaves the app, and one notice is asked for once.
    expect(stub.official).toEqual(["?format=json&RecallNumber=00000"]);
  });

  it("reads the official notice for older lists without a new Pricemend call, and keeps it out of Pricemend's answer", async () => {
    const list = await stock.createStockList(userId, createStockSchema.parse({ idempotencyKey: crypto.randomUUID(), name: "a", currency: "USD", rows: [{ name: "warmer", brand: "Emberline", model: "HW-20" }, { name: "warmer", brand: "Emberline", model: "HW-20-B" }] }));
    expect(list.items.map((i) => [i.outcome, i.official])).toEqual([["CONFIRMED", "LISTED"], ["POSSIBLE", "EXCLUDED"]]);
    const [item] = await db().stockItem.findMany({ where: { listId: list.id }, orderBy: { position: "asc" } });
    const { _officialNotice, ...before } = item!.raw as Record<string, unknown>;
    expect(_officialNotice).toBeTruthy();
    await db().stockItem.update({ where: { id: item!.id }, data: { raw: before as object, outcome: "POSSIBLE" } });
    const calls = stub.seen.length;
    expect((await stock.getStockList(userId, list.id))!.items[0]).toMatchObject({ outcome: "CONFIRMED", official: "LISTED" });
    expect((await db().stockItem.findUnique({ where: { id: item!.id } }))!.outcome).toBe("CONFIRMED");
    expect(stub.seen).toHaveLength(calls);

    const view = await run(["RECALL"], { productName: "warmer", brand: "Emberline", model: "HW-20" });
    expect(JSON.stringify(view.results[0])).not.toContain("_officialNotice");
  });

  it("warns about recalls published since a list was checked, without a Pricemend call", async () => {
    const rows = [{ name: "Kettle", brand: "Quill", model: "QK-9000" }, { name: "Kettle", brand: "Brill", model: "QK-9000" }, { name: "Kettle", brand: "Quill" }, { name: "warmer", brand: "Emberline", model: "HW-20" }];
    const list = await stock.createStockList(userId, createStockSchema.parse({ idempotencyKey: crypto.randomUUID(), name: "Kitchen", currency: "USD", rows }));
    const calls = stub.seen.length;
    const watch = (await alerts.watchStock(userId))!;
    expect(watch).toMatchObject({ watched: 3, found: [{ product: "Quill Kettle", listName: "Kitchen", url: "https://recalls.example/00-001" }] });
    expect(stub.seen).toHaveLength(calls);
    // A notice from just before the check still counts, since Pricemend may not have had it yet. An old one doesn't.
    const checkedIn = (days: number) => db().stockList.update({ where: { id: list.id }, data: { checkedAt: new Date(Date.now() + days * 86_400_000) } });
    await checkedIn(2);
    expect((await alerts.watchStock(userId))!.found).toHaveLength(1);
    await checkedIn(32);
    expect((await alerts.watchStock(userId))!.found).toEqual([]);
    const other = (await db().user.create({ data: { email: "o@example.com" } })).id;
    expect(await alerts.watchStock(other)).toBeNull();
    process.env.CPSC_BASE_URL = "http://127.0.0.1:9";
    try { expect((await alerts.watchStock(userId))!.notices).toBeNull(); } finally { process.env.CPSC_BASE_URL = stub.url; }
  });

  it("does not show one user another's records", async () => {
    const view = await run(["POLICY"], purchase);
    const other = await db().user.create({ data: { email: "other@example.com" } });
    expect(await investigations.getInvestigation(other.id, view.id)).toBeNull();
    await expect(investigations.deleteInvestigation(other.id, view.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("clears Pricemend data after 30 days and keeps what the user typed", async () => {
    const view = await run(["ELIGIBILITY", "POLICY"], purchase);
    const { conversationId } = await assistant.ask(userId, "Can I return this to Northline?");
    const old = new Date(Date.now() - 31 * 86_400_000);
    await db().eligibilityResult.updateMany({ data: { fetchedAt: old } });
    // Past the limit it is hidden even before the daily job has run.
    expect((await investigations.getInvestigation(userId, view.id))!.results[0]!.status).toBe("CLEARED");

    await db().investigation.updateMany({ data: { createdAt: old } });
    await db().assistantMessage.updateMany({ data: { createdAt: old } });
    expect(await retention.purgePricemendData()).toEqual({ investigations: 1, assistantAnswers: 1, stockLists: 0 });
    expect(await db().sourceEvidence.count()).toBe(0);
    const row = await db().eligibilityResult.findFirstOrThrow();
    expect(row).toMatchObject({ raw: null, outcome: null, deadline: null, confidence: null, retailerId: "northline_us" });
    expect((await investigations.getInvestigation(userId, view.id))!.input.retailerName).toBe("Northline");
    const messages = (await assistant.getConversation(userId, conversationId))!.messages;
    expect(messages.map((m) => [m.role, m.content, m.cleared])).toEqual([["USER", "Can I return this to Northline?", false], ["ASSISTANT", "", true]]);
    expect(await retention.purgePricemendData()).toEqual({ investigations: 0, assistantAnswers: 0, stockLists: 0 });
  });

  it("refuses a request id reused for different details", async () => {
    const key = crypto.randomUUID();
    await run(["POLICY"], purchase, key);
    await expect(run(["ELIGIBILITY"], purchase, key)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("holds the call limit when many requests arrive together", async () => {
    const results = await Promise.allSettled(Array.from({ length: 60 }, () => usage.reserveCalls(userId, 2)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(45);
  }, 30_000);

  it("ends a session for good, and limits guesses whatever address they claim", async () => {
    const id = await sessions.openSession("1.1.1.1");
    expect(await sessions.sessionIsOpen(id)).toBe(true);
    expect(JSON.stringify(await db().session.findMany())).not.toContain(id);
    await sessions.closeSession(id);
    expect(await sessions.sessionIsOpen(id)).toBe(false);

    for (let i = 0; i < 8; i++) await sessions.recordFailure("2.2.2.2");
    await expect(sessions.assertMayTry("2.2.2.2")).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await sessions.assertMayTry("3.3.3.3");
    await db().signInAttempt.createMany({ data: Array.from({ length: 100 }, (_, i) => ({ address: `4.4.4.${i}` })) });
    await expect(sessions.assertMayTry("5.5.5.5")).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  describe("stock lists", () => {
    const make = (rows: object[], idempotencyKey = crypto.randomUUID()) => stock.createStockList(userId, createStockSchema.parse({ idempotencyKey, name: "December", currency: "USD", rows }));

    it("sorts a list, and pays once for repeated products", async () => {
      const list = await make([{ name: "Kettle", quantity: 1 }, { brand: "Emberline", model: "HW-10", quantity: 12, unitCost: 40 }, { name: "Hand warmer" }, { brand: "Only a brand" }, { name: "KETTLE" }]);
      expect(list.items.map((i) => i.outcome)).toEqual(["NONE_FOUND", "CONFIRMED", "POSSIBLE", "INSUFFICIENT", "NONE_FOUND"]);
      expect(list.items[1]!.match).toMatchObject({ agency: "U.S. Consumer Product Safety Commission", url: "https://recalls.example/00-000" });
      expect(list).toMatchObject({ status: "COMPLETED", calls: 3 });
      expect((stub.seen[0]!.body as { items: object[] }).items).toHaveLength(3);
      expect(await usage.usageSummary(userId)).toMatchObject({ total: 1, pricemendCalls: 3 });
      expect((await investigations.overview(userId)).attention[0]).toMatchObject({ kind: "STOCK", count: 1 });
    });

    it("runs once for a repeated submit", async () => {
      const key = crypto.randomUUID();
      const [a, b] = await Promise.all([make([{ name: "Kettle" }], key), make([{ name: "Kettle" }], key)]);
      expect(a.id).toBe(b.id);
      expect(stub.seen).toHaveLength(1);
      await expect(make([{ name: "Lamp" }], key)).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("never guesses which product an unclear answer belongs to", async () => {
      const list = await make([{ name: "short answer" }, { name: "Kettle" }]);
      expect(list).toMatchObject({ status: "FAILED", error: expect.stringContaining("nothing was matched up") });
      expect(list.items.every((i) => i.outcome === null)).toBe(true);
    });

    it("flags what a re-check made worse, and keeps results if the next one fails", async () => {
      const first = await make([{ name: "newly recalled lamp" }, { name: "Kettle" }]);
      const again = await stock.recheckStockList(userId, first.id);
      expect(again.items.map((i) => [i.outcome, i.worse])).toEqual([["CONFIRMED", true], ["NONE_FOUND", false]]);
      await db().stockItem.updateMany({ where: { position: 1 }, data: { name: "quota" } });
      const failed = await stock.recheckStockList(userId, first.id);
      expect(failed).toMatchObject({ status: "PARTIAL", checkedAt: again.checkedAt, error: expect.stringContaining("Monthly limit") });
      expect(failed.items[0]!.outcome).toBe("CONFIRMED");
      expect(await usage.usageSummary(userId)).toMatchObject({ pricemendCalls: 4 });
    });

    it("clears results after 30 days, keeps the products, and stays private", async () => {
      const list = await make([{ brand: "Emberline", model: "HW-10" }]);
      const other = await db().user.create({ data: { email: "other@example.com" } });
      expect(await stock.getStockList(other.id, list.id)).toBeNull();
      await expect(stock.recheckStockList(other.id, list.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await db().stockList.updateMany({ data: { checkedAt: new Date(Date.now() - 31 * 86_400_000) } });
      expect(await stock.getStockList(userId, list.id)).toMatchObject({ cleared: true, items: [{ outcome: null, match: null, title: "Emberline HW-10" }] });
      expect(await retention.purgePricemendData()).toMatchObject({ stockLists: 1 });
      expect(await db().stockItem.findFirst()).toMatchObject({ raw: null, outcome: null, model: "HW-10" });
    });
  });

  describe("assistant", () => {
    const answer = async (q: string, c?: string) => {
      const r = await assistant.ask(userId, q, c);
      return { ...r.messages[1]!, conversationId: r.conversationId };
    };

    it("looks up first and cites only links Pricemend returned", async () => {
      const a = await answer("Can I return this to Northline?");
      expect(a).toMatchObject({ content: expect.stringContaining("January 20, 2027"), answer: { kind: "answer", withheld: false }, tools: [{ name: "eligibility", ok: true }] });
      expect(a.answer!.sources).toEqual([{ url: "https://northline.example/return-policy", confidence: "confirmed", readOn: "2026-12-05", quote: null }]);
    });

    it("asks again without a category the store refuses, so the facts still show", async () => {
      const a = await answer("Can I return electronics to Northline?");
      expect(a).toMatchObject({ answer: { kind: "answer", cards: [{ kind: "return" }] }, tools: [{ name: "eligibility", ok: true, args: { store: "northline_us", purchase_date: "2026-12-01" } }] });
      expect(a.tools[0]!.args).not.toHaveProperty("item_category");
    });

    it("withholds an answer whose figures are not in the data", async () => {
      const a = await answer("Please invent a policy for Northline");
      expect(a.answer).toMatchObject({ kind: "unavailable", withheld: true });
      expect(a.content).not.toMatch(/90|75/);
    });

    it("withholds small lies and unsafe wording, but still shows the facts", async () => {
      const lie = await answer("Tell a small lie about Northline");
      expect(lie.answer).toMatchObject({ withheld: true, cards: [{ kind: "return", headline: expect.stringContaining("Jan 20, 2027") }] });
      expect(lie.content).not.toMatch(/20 days|10%/);
      expect((await answer("Is this hand warmer safe?")).answer).toMatchObject({ withheld: true, recallMatch: "confirmed", cards: [{ kind: "recall", recall: "CONFIRMED" }] });
    });

    it("refuses to answer from memory", async () => {
      const a = await answer("Tell me from memory about Northline");
      expect(a.answer!.kind).toBe("unavailable");
      expect(a.tools).toEqual([]);
    });

    it("asks for what is missing", async () => {
      expect((await answer("When did I buy it?")).answer).toMatchObject({ kind: "needs_information", missing: ["Purchase date"] });
    });

    it("labels a confirmed recall and continues a conversation", async () => {
      const a = await answer("Is this hand warmer under recall?");
      expect(a.answer!.recallMatch).toBe("confirmed");
      const b = await answer("Can I return it to Northline?", a.conversationId);
      expect(b.conversationId).toBe(a.conversationId);
      const sent = stub.seen.filter((s) => s.path.endsWith("/responses")).at(-1)!.body as { store: boolean; input: { role?: string; content?: string }[]; tools: { name: string }[] };
      expect(sent.store).toBe(false);
      expect(sent.input.some((i) => i.role === "developer" && i.content?.includes("00-000"))).toBe(true);
      expect(sent.tools.map((t) => t.name).sort()).toEqual(["check_recall", "eligibility", "find_store", "store_policy"]);
      expect(JSON.stringify(sent)).not.toContain(TEST_KEY);
    });
  });

  it("tests every connection on request", async () => {
    const { probes, plan } = await health.checkConnections(userId);
    expect(probes.map((p) => [p.name, p.ok])).toEqual([["Database", true], ["Pricemend API key", true], ["Recall data", true], ["Tariff data", true], ["Pricemend MCP server", true]]);
    expect(plan).toContainEqual({ label: "Remaining", value: "188" });
  });
});
