import "server-only";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { dutyCurrency } from "@/lib/countries";
import { listWords, missingFor, parseStoredInput, type Check, type createInvestigationSchema, type InvestigationInput } from "@/lib/input";
import type { CheckResult, Evidence, FindingByCheck, InvestigationEvent, InvestigationView } from "@/lib/views";
import { checkOfficial } from "../cpsc";
import { db } from "../db";
import { AppError, toAppError } from "../errors";
import { interpretDuty } from "../interpret/duty";
import { interpretEligibility } from "../interpret/eligibility";
import { interpretPolicy } from "../interpret/policy";
import { OFFICIAL_KEY } from "../interpret/official";
import { interpretRecall } from "../interpret/recall";
import { log } from "../logger";
import type { PricemendClient } from "../pricemend/client";
import { dutySchema, eligibilitySchema, recallCheckSchema, retailerSchema, type RetailerResponse } from "../pricemend/schemas";
import { clearsOn, isExpired } from "./retention";
import { reserveCalls, pricemendFor } from "./usage";

const RESULTS = { eligibility: true, recall: true, tariff: true, policy: true, evidence: { orderBy: { position: "asc" } } } as const satisfies Prisma.InvestigationInclude;
type Stored = Prisma.InvestigationGetPayload<{ include: typeof RESULTS }>;

const RELATION = { ELIGIBILITY: "eligibility", RECALL: "recall", DUTY: "tariff", POLICY: "policy" } as const satisfies Record<Check, keyof Stored>;

/** Long enough for every check to time out and retry; past this the server must have stopped. */
const STALE_RUN_MS = 3 * 60_000;

/**
 * The category as this store spells it, or undefined when the store has one
 * window for everything. Pricemend refuses the whole request otherwise.
 */
export function matchCategory(wanted: string | undefined, policy: RetailerResponse | null): string | undefined {
  if (!wanted) return undefined;
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const names = (policy?.categories_available ?? []).flatMap((c) => {
    const value = typeof c === "string" ? c : c && typeof c === "object" ? Object.values(c).find((v) => typeof v === "string") : null;
    return typeof value === "string" ? [value] : [];
  });
  return names.find((n) => norm(n) === norm(wanted)) ?? names.find((n) => norm(n).includes(norm(wanted)));
}

type Calls = { client: PricemendClient; input: InvestigationInput; policy: () => Promise<RetailerResponse> };

async function call(check: Check, { client, input, policy }: Calls): Promise<unknown> {
  switch (check) {
    case "ELIGIBILITY": {
      // The store's record says which inputs it takes and what its return window is.
      const store = await policy();
      const eligibility = await client.eligibility({
        store: input.retailerId!,
        purchase_date: input.purchaseDate!,
        item_category: matchCategory(input.category, store),
        condition: input.condition,
        member_tier: input.member && store.member_window_days != null ? (store.member_tier ?? "member") : undefined,
        channel: input.channel,
      });
      return { eligibility, policy: store };
    }
    case "RECALL":
      return client.checkRecall({
        upc: input.upc,
        lot: input.lot,
        title: input.productName,
        model: input.model,
        brand: input.brand,
        // Both are needed for Pricemend to add the store's return deadline.
        ...(input.retailerId && input.purchaseDate ? { retailer_id: input.retailerId, purchase_date: input.purchaseDate, channel: input.channel } : {}),
      });
    case "DUTY":
      return client.duty({
        hts_code: input.htsCode!,
        origin: input.origin!,
        destination: input.destination,
        value: input.customsValue!,
        quantity: input.quantity,
        unit: input.unit,
        mode: input.mode,
        entry_date: input.entryDate,
        claim_preference: input.claimPreference,
      });
    case "POLICY": {
      const store = await policy();
      const category = matchCategory(input.category, store);
      return category ? client.retailer(input.retailerId!, category) : store;
    }
  }
}

/** Records saved before the store's policy was kept alongside hold the bare answer. */
const eligibilityRecord = z.union([z.object({ eligibility: eligibilitySchema, policy: retailerSchema }), eligibilitySchema.transform((eligibility) => ({ eligibility, policy: null }))]);

/** Rebuilds the finding from the stored response, so wording can improve without a new lookup. */
export function interpret<C extends Check>(check: C, raw: unknown, input: InvestigationInput, fetchedAt = new Date()): FindingByCheck[C] {
  const build = (): FindingByCheck[Check] => {
    switch (check as Check) {
      case "ELIGIBILITY":
        {
          const { eligibility, policy } = eligibilityRecord.parse(raw);
          return interpretEligibility(eligibility, input, { policy, asOf: fetchedAt.toISOString().slice(0, 10) });
        }
      case "RECALL":
        return interpretRecall(recallCheckSchema.parse(raw), input.model);
      case "DUTY":
        return interpretDuty(dutySchema.parse(raw), input);
      case "POLICY":
        return interpretPolicy(retailerSchema.parse(raw));
    }
  };
  return build() as FindingByCheck[C];
}

/** "Show full response" is Pricemend's answer alone. */
function withoutOfficial(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return raw;
  // "_official" is an earlier name for the same thing.
  return Object.fromEntries(Object.entries(raw).filter(([key]) => key !== OFFICIAL_KEY && key !== "_official"));
}

type Outcome =
  | { status: "SUCCEEDED"; raw: Prisma.InputJsonValue; finding: FindingByCheck[Check] }
  | { status: "INSUFFICIENT_INPUT"; message: string }
  | { status: "FAILED"; code: string; message: string };

async function runCheck(check: Check, calls: Calls): Promise<Outcome & { durationMs: number }> {
  const started = performance.now();
  const done = (outcome: Outcome) => ({ ...outcome, durationMs: Math.round(performance.now() - started) });
  const { input } = calls;
  const missing = missingFor(check, input);
  if (missing.length) return done({ status: "INSUFFICIENT_INPUT", message: `Not checked. Add ${listWords(missing)}.` });
  try {
    const answer = await call(check, calls);
    const raw = check === "RECALL" ? (await checkOfficial([{ raw: answer, model: input.model, brand: input.brand }]))[0] : answer;
    return done({ status: "SUCCEEDED", raw: raw as Prisma.InputJsonValue, finding: interpret(check, raw, input) });
  } catch (error) {
    const appError = toAppError(error);
    if (appError.code === "INTERNAL") log.error("check.unexpected", { check, error });
    return done({ status: "FAILED", code: appError.code, message: appError.message });
  }
}

async function saveCheck(investigationId: string, check: Check, input: InvestigationInput, result: Awaited<ReturnType<typeof runCheck>>) {
  const ok = result.status === "SUCCEEDED" ? result : null;
  const base = {
    investigationId,
    status: result.status,
    durationMs: result.durationMs,
    outcome: ok?.finding.outcome ?? null,
    confidence: ok?.finding.confidence ?? null,
    raw: ok ? ok.raw : Prisma.DbNull,
    errorCode: result.status === "FAILED" ? result.code : null,
    errorMessage: result.status === "SUCCEEDED" ? null : result.message,
  };
  const evidenceRows = (ok?.finding.evidence ?? []).map((e: Evidence, position) => ({ investigationId, check, position, ...e }));

  const writes: Prisma.PrismaPromise<unknown>[] = [];
  switch (check) {
    case "ELIGIBILITY": {
      const finding = ok?.finding as FindingByCheck["ELIGIBILITY"] | undefined;
      const deadline = finding?.outcome === "ADJUSTMENT_ONLY" ? finding.adjustDeadline : finding?.deadline;
      const date = deadline && !Number.isNaN(Date.parse(deadline)) ? new Date(deadline) : null;
      writes.push(db().eligibilityResult.create({ data: { ...base, retailerId: input.retailerId, deadline: date } }));
      break;
    }
    case "RECALL":
      writes.push(db().recallResult.create({ data: { ...base, matchCount: (ok?.finding as FindingByCheck["RECALL"] | undefined)?.matches.length } }));
      break;
    case "DUTY": {
      const finding = ok?.finding as FindingByCheck["DUTY"] | undefined;
      writes.push(db().tariffResult.create({ data: { ...base, htsCode: finding?.htsCode, totalDuty: finding?.totalDuty } }));
      break;
    }
    case "POLICY":
      writes.push(db().retailerPolicy.create({ data: { ...base, retailerId: input.retailerId } }));
      break;
  }
  if (evidenceRows.length) writes.push(db().sourceEvidence.createMany({ data: evidenceRows }));
  await db().$transaction(writes);
}

async function saveProduct(userId: string, input: InvestigationInput) {
  const fields = { name: input.productName, brand: input.brand, upc: input.upc, model: input.model, category: input.category };
  if (!fields.name && !fields.upc && !fields.model) return null;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(Object.values(fields).map((v) => v?.toLowerCase() ?? null)))
    .digest("hex");
  const product = await db().product.upsert({
    where: { userId_fingerprint: { userId, fingerprint } },
    create: { userId, fingerprint, ...fields },
    update: {},
  });
  return product.id;
}

export async function createInvestigation(userId: string, payload: z.output<typeof createInvestigationSchema>, onEvent: (event: InvestigationEvent) => void = () => undefined): Promise<InvestigationView> {
  const { checks, input, idempotencyKey } = payload;
  const byKey = { userId_idempotencyKey: { userId, idempotencyKey } };
  const repeat = await db().investigation.findUnique({ where: byKey, include: RESULTS });
  if (repeat) {
    if (!isDeepStrictEqual([repeat.checks, repeat.input], [checks, JSON.parse(JSON.stringify(input))])) {
      throw new AppError("CONFLICT", "That request id was already used for different details. Send the form again.", 409);
    }
    return toView(repeat);
  }

  if (checks.every((c) => missingFor(c, input).length)) {
    const needs = [...new Set(checks.flatMap((c) => missingFor(c, input)))];
    throw new AppError("VALIDATION", `Add ${listWords(needs)} to run ${checks.length === 1 ? "this check" : "these checks"}.`, 422);
  }
  const ready = checks.filter((c) => !missingFor(c, input).length);
  await reserveCalls(userId, ready.length + (ready.includes("ELIGIBILITY") && !ready.includes("POLICY") ? 1 : 0));

  const started = performance.now();
  const productId = await saveProduct(userId, input);
  let id: string;
  try {
    ({ id } = await db().investigation.create({ data: { userId, productId, idempotencyKey, checks, input } }));
  } catch (error) {
    // Two identical submits arrived together; the other one is doing the work.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return toView(await db().investigation.findUniqueOrThrow({ where: byKey, include: RESULTS }));
    }
    throw error;
  }

  onEvent({ type: "accepted" });
  const client = pricemendFor({ userId, investigationId: id });
  // Returns and policy both read the store's record; fetch it once.
  let store: Promise<RetailerResponse> | null = null;
  const calls: Calls = { client, input, policy: () => (store ??= client.retailer(input.retailerId!)) };
  try {
    const results = await Promise.all(
      checks.map(async (check) => {
        if (!missingFor(check, input).length) onEvent({ type: "check", check, state: "asking" });
        const result = await runCheck(check, calls);
        await saveCheck(id, check, input, result);
        onEvent({ type: "check", check, state: result.status });
        return result.status;
      }),
    );
    onEvent({ type: "saving" });
    const succeeded = results.filter((s) => s === "SUCCEEDED").length;
    const status = succeeded === results.length ? "COMPLETED" : succeeded > 0 ? "PARTIAL" : "FAILED";
    const stored = await db().investigation.update({
      where: { id },
      data: { status, completedAt: new Date(), durationMs: Math.round(performance.now() - started) },
      include: RESULTS,
    });
    return toView(stored);
  } catch (error) {
    await db().investigation.update({ where: { id }, data: { status: "FAILED", completedAt: new Date() } }).catch(() => undefined);
    throw error;
  }
}

function toResult(check: Check, stored: Stored, input: InvestigationInput): CheckResult | null {
  const row = stored[RELATION[check]];
  if (!row) return null;
  const base = { check, fetchedAt: row.fetchedAt.toISOString(), durationMs: row.durationMs };
  if (row.status === "INSUFFICIENT_INPUT") return { ...base, status: "INSUFFICIENT_INPUT", message: row.errorMessage ?? "Not enough detail was given." } as CheckResult;
  if (row.status === "FAILED") return { ...base, status: "FAILED", code: row.errorCode ?? "INTERNAL", message: row.errorMessage ?? "This check failed." } as CheckResult;
  if (row.raw === null || stored.purgedAt || isExpired(row.fetchedAt)) return { ...base, status: "CLEARED" } as CheckResult;
  try {
    const finding = interpret(check, row.raw, input, row.fetchedAt);
    const evidence = stored.evidence
      .filter((e) => e.check === check)
      .map(({ claim, quote, url, sourceName, confidence, readOn }) => ({ claim, quote, url, sourceName, confidence, readOn }));
    return { ...base, status: "SUCCEEDED", finding: { ...finding, evidence }, raw: withoutOfficial(row.raw) } as CheckResult;
  } catch (error) {
    log.error("result.unreadable", { investigationId: stored.id, check, error });
    return { ...base, status: "FAILED", code: "INTERNAL", message: "This stored result can't be read by the current version. Run the check again." } as CheckResult;
  }
}

function toView(stored: Stored): InvestigationView {
  const input = parseStoredInput(stored.input);
  const results = stored.checks.map((c) => toResult(c, stored, input)).filter((r) => r !== null);
  const stale = stored.status === "RUNNING" && Date.now() - stored.createdAt.getTime() > STALE_RUN_MS;
  return {
    id: stored.id,
    status: stale ? "FAILED" : stored.status,
    createdAt: stored.createdAt.toISOString(),
    durationMs: stored.durationMs,
    checks: stored.checks,
    input,
    results,
    clearsOn: clearsOn(stored.createdAt).toISOString(),
    cleared: results.length > 0 && results.some((r) => r.status === "CLEARED"),
  };
}

export async function getInvestigation(userId: string, id: string): Promise<InvestigationView | null> {
  const stored = await db().investigation.findFirst({ where: { id, userId }, include: RESULTS });
  if (!stored) return null;
  const { recall } = stored;
  // Records made before official notices were read get them once, without a new Pricemend call.
  if (recall?.raw && (recall.outcome === "CONFIRMED" || recall.outcome === "POSSIBLE")) {
    const input = parseStoredInput(stored.input);
    const [raw] = await checkOfficial([{ raw: recall.raw, model: input.model, brand: input.brand }]);
    if (raw !== recall.raw) {
      const { outcome } = interpretRecall(recallCheckSchema.parse(raw), input.model);
      await db().recallResult.updateMany({ where: { investigationId: id, NOT: { raw: { equals: Prisma.DbNull } } }, data: { raw: raw as Prisma.InputJsonValue, outcome } });
      Object.assign(recall, { raw, outcome });
    }
  }
  return toView(stored);
}

export async function deleteInvestigation(userId: string, id: string) {
  const { count } = await db().investigation.deleteMany({ where: { id, userId } });
  if (!count) throw new AppError("NOT_FOUND", "That investigation no longer exists.", 404);
  // What the user typed about the item goes too, once no record uses it.
  await db().product.deleteMany({ where: { userId, investigations: { none: {} } } });
}

const SUMMARY = {
  product: true,
  eligibility: { select: { status: true, outcome: true, deadline: true, raw: true, fetchedAt: true } },
  recall: { select: { status: true, outcome: true, raw: true, fetchedAt: true } },
  tariff: { select: { status: true, outcome: true, totalDuty: true, raw: true, fetchedAt: true } },
  policy: { select: { status: true, outcome: true, raw: true, fetchedAt: true } },
} as const satisfies Prisma.InvestigationInclude;
type StoredSummary = Prisma.InvestigationGetPayload<{ include: typeof SUMMARY }>;

export type InvestigationSummary = {
  id: string;
  title: string;
  retailer: string | null;
  status: InvestigationView["status"];
  createdAt: string;
  checks: { check: Check; status: string; outcome: string | null }[];
  deadline: string | null;
  duty: { amount: number; currency: string } | null;
};

export function investigationTitle(input: InvestigationInput): string {
  const product = [input.brand, input.productName ?? input.model].filter(Boolean).join(" ");
  if (product) return product;
  if (input.upc) return `Barcode ${input.upc}`;
  if (input.retailerName || input.retailerId) return `${input.retailerName ?? input.retailerId} purchase`;
  return input.htsCode ? `Tariff code ${input.htsCode}` : "Untitled";
}

/** Read from the saved response, so a list never disagrees with the record it links to. */
function currentOutcome(check: Check, row: { status: string; outcome: string | null; raw: unknown; fetchedAt: Date }, input: InvestigationInput): string | null {
  if (row.status !== "SUCCEEDED" || row.raw === null) return row.outcome;
  try {
    return interpret(check, row.raw, input, row.fetchedAt).outcome;
  } catch {
    return row.outcome;
  }
}

function toSummary(stored: StoredSummary): InvestigationSummary {
  const input = parseStoredInput(stored.input);
  const expired = stored.purgedAt !== null || isExpired(stored.createdAt);
  const checks = stored.checks.flatMap((check) => {
    const row = stored[RELATION[check]];
    return row ? [{ check, status: row.status, outcome: expired ? null : currentOutcome(check, row, input) }] : [];
  });
  const stale = stored.status === "RUNNING" && Date.now() - stored.createdAt.getTime() > STALE_RUN_MS;
  return {
    id: stored.id,
    title: investigationTitle(input),
    retailer: input.retailerName ?? input.retailerId ?? null,
    status: stale ? "FAILED" : stored.status,
    createdAt: stored.createdAt.toISOString(),
    checks,
    deadline: expired ? null : (stored.eligibility?.deadline?.toISOString().slice(0, 10) ?? null),
    duty: !expired && stored.tariff?.totalDuty ? { amount: stored.tariff.totalDuty.toNumber(), currency: dutyCurrency(input.destination) } : null,
  };
}

export const PAGE_SIZE = 20;

export const HISTORY_RESULTS = {
  attention: "Needs attention",
  completed: "All checks completed",
  incomplete: "Some checks missing or failed",
} as const;
export type HistoryResult = keyof typeof HISTORY_RESULTS;
export type HistoryFilters = { page?: number; query?: string; check?: Check; store?: string; result?: HistoryResult; oldestFirst?: boolean };

const RESULT_FILTER: Record<HistoryResult, Prisma.InvestigationWhereInput> = {
  attention: { purgedAt: null, recall: { is: { outcome: { in: ["CONFIRMED", "POSSIBLE"] } } } },
  completed: { status: "COMPLETED" },
  incomplete: { status: { in: ["PARTIAL", "FAILED"] } },
};

/** Stores that appear in this person's history, for the filter. */
export async function historyStores(userId: string): Promise<string[]> {
  const rows = await db().$queryRaw<{ name: string }[]>`
    SELECT DISTINCT input->>'retailerName' AS name FROM "Investigation"
    WHERE "userId" = ${userId} AND input->>'retailerName' IS NOT NULL ORDER BY 1 LIMIT 200`;
  return rows.map((r) => r.name);
}

export async function listInvestigations(userId: string, options: HistoryFilters = {}) {
  const page = Math.max(1, options.page ?? 1);
  const contains = options.query ? { contains: options.query, mode: "insensitive" as const } : null;
  const where: Prisma.InvestigationWhereInput = {
    userId,
    ...(options.check ? { checks: { has: options.check } } : {}),
    AND: [options.store ? { input: { path: ["retailerName"], equals: options.store } } : {}, options.result ? RESULT_FILTER[options.result] : {}],
    ...(contains
      ? {
          OR: [
            { product: { is: { OR: [{ name: contains }, { brand: contains }, { model: contains }, { upc: contains }] } } },
            { input: { path: ["retailerName"], string_contains: options.query, mode: "insensitive" } },
            { input: { path: ["htsCode"], string_contains: options.query } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db().investigation.count({ where }),
    db().investigation.findMany({ where, include: SUMMARY, orderBy: { createdAt: options.oldestFirst ? "asc" : "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), items: rows.map(toSummary) };
}

export type AttentionItem = { id: string; title: string; kind: "STOCK" | "RECALL_CONFIRMED" | "RECALL_POSSIBLE" | "DEADLINE"; count?: number; deadline: string | null; createdAt: string };

/** Overview: only what stored investigations support. */
export async function overview(userId: string) {
  const live = { userId, purgedAt: null, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } };
  const today = new Date(new Date().toISOString().slice(0, 10));
  const soon = new Date(today.getTime() + 14 * 86_400_000);
  const [stock, total, recent, recalls, deadlines] = await Promise.all([
    db().stockList.findMany({
      where: { userId, purgedAt: null, checkedAt: { gte: live.createdAt.gte }, items: { some: { outcome: "CONFIRMED" } } },
      select: { id: true, name: true, createdAt: true, _count: { select: { items: { where: { outcome: "CONFIRMED" } } } } },
      orderBy: { checkedAt: "desc" },
      take: 10,
    }),
    db().investigation.count({ where: { userId } }),
    db().investigation.findMany({ where: { userId }, include: SUMMARY, orderBy: { createdAt: "desc" }, take: 6 }),
    db().investigation.findMany({ where: { ...live, recall: { is: { outcome: { in: ["CONFIRMED", "POSSIBLE"] } } } }, include: SUMMARY, orderBy: { createdAt: "desc" }, take: 20 }),
    db().investigation.findMany({
      where: { ...live, eligibility: { is: { outcome: { in: ["RETURN_OPEN", "ADJUSTMENT_ONLY"] }, deadline: { gte: today, lte: soon } } } },
      include: SUMMARY,
      orderBy: { eligibility: { deadline: "asc" } },
      take: 20,
    }),
  ]);
  const lists = await db().stockList.count({ where: { userId } });
  const attention: AttentionItem[] = [
    ...stock.map((l) => ({ id: l.id, title: l.name, kind: "STOCK" as const, count: l._count.items, deadline: null, createdAt: l.createdAt.toISOString() })),
    ...[
    ...recalls
      .map((r) => ({ kind: r.recall?.outcome === "CONFIRMED" ? ("RECALL_CONFIRMED" as const) : ("RECALL_POSSIBLE" as const), ...toSummary(r) }))
      .sort((a, b) => a.kind.localeCompare(b.kind)),
    ...deadlines.map((d) => ({ kind: "DEADLINE" as const, ...toSummary(d) })),
  ].map(({ id, title, kind, deadline, createdAt }) => ({ id, title, kind, deadline, createdAt })),
  ];
  return { total, lists, recent: recent.map(toSummary), attention };
}

export type Totals = { investigations: number; returns: number; recallMatches: number; listedMatches: number; tariffs: number };

/** Dashboard counts. Each one is a count of stored records, never an estimate. A product found in several checks counts once. */
export async function totals(userId: string): Promise<Totals> {
  const matched = { outcome: { in: ["CONFIRMED", "POSSIBLE"] } };
  const identity = { name: true, brand: true, model: true, upc: true } as const;
  const key = (p: { name: string | null; brand: string | null; model: string | null; upc: string | null }) =>
    (p.model ? [p.brand, p.model] : p.upc ? [p.upc] : [p.brand, p.name]).map((v) => (v ?? "").trim().toLowerCase()).join("|");
  const [investigations, returns, recalls, listed, tariffs] = await Promise.all([
    db().investigation.count({ where: { userId } }),
    db().investigation.count({ where: { userId, checks: { has: "ELIGIBILITY" } } }),
    db().investigation.findMany({ where: { userId, purgedAt: null, recall: { is: matched } }, select: { product: { select: identity } } }),
    db().stockItem.findMany({ where: { ...matched, list: { userId, purgedAt: null } }, select: identity }),
    db().investigation.count({ where: { userId, checks: { has: "DUTY" } } }),
  ]);
  return { investigations, returns, recallMatches: new Set([...recalls.flatMap((r) => (r.product ? [r.product] : [])), ...listed].map(key)).size, listedMatches: listed.length, tariffs };
}

export type SavedProduct = { id: string; title: string; detail: string; checks: number; latest: InvestigationSummary | null };

/** Every product that has been looked up, with its latest check. */
export async function listProducts(userId: string, options: { page?: number; query?: string } = {}) {
  const page = Math.max(1, options.page ?? 1);
  const contains = options.query ? { contains: options.query, mode: "insensitive" as const } : null;
  const where: Prisma.ProductWhereInput = {
    userId,
    investigations: { some: {} },
    ...(contains ? { OR: [{ name: contains }, { brand: contains }, { model: contains }, { upc: contains }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db().product.count({ where }),
    db().product.findMany({
      where,
      include: { _count: { select: { investigations: true } }, investigations: { include: SUMMARY, orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return {
    total,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: rows.map((p): SavedProduct => ({
      id: p.id,
      title: [p.brand, p.name ?? p.model].filter(Boolean).join(" ") || `Barcode ${p.upc}`,
      detail: [p.name && p.model ? `Model ${p.model}` : null, p.upc ? `Barcode ${p.upc}` : null].filter(Boolean).join(", "),
      checks: p._count.investigations,
      latest: p.investigations[0] ? toSummary(p.investigations[0]) : null,
    })),
  };
}
