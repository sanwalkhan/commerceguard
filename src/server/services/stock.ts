import "server-only";
import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { canCheck, type createStockSchema, type StockItemView, type StockListView, type StockOutcome } from "@/lib/stock";
import { checkOfficial } from "../cpsc";
import { db } from "../db";
import { AppError, toAppError } from "../errors";
import { namesOtherBrand, readBatch, stockFinding } from "../interpret/stock";
import { log } from "../logger";
import type { RecallQuery } from "../pricemend/client";
import { isExpired } from "./retention";
import { pricemendFor, reserveCalls } from "./usage";

const ITEMS = { items: { orderBy: { position: "asc" } } } as const satisfies Prisma.StockListInclude;
type Stored = Prisma.StockListGetPayload<{ include: typeof ITEMS }>;
type StoredItem = Stored["items"][number];

const STALE_MS = 3 * 60_000;
const isStale = (l: { status: string; startedAt: Date }) => l.status === "RUNNING" && Date.now() - l.startedAt.getTime() > STALE_MS;

const toQuery = (i: StoredItem): RecallQuery => ({ upc: i.upc ?? undefined, title: i.name ?? undefined, model: i.model ?? undefined, brand: i.brand ?? undefined, lot: i.lot ?? undefined });

/** Rows for the same product share one lookup, since each lookup is charged. */
function groupByQuery(items: StoredItem[]) {
  const groups = new Map<string, { query: RecallQuery; items: StoredItem[] }>();
  for (const item of items.filter(canCheck)) {
    const query = toQuery(item);
    const key = JSON.stringify(Object.values(query).map((v) => v?.toLowerCase() ?? null));
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { query, items: [item] });
  }
  return [...groups.values()];
}

async function runList(userId: string, list: Stored): Promise<Stored> {
  const groups = groupByQuery(list.items);
  const save = (item: StoredItem, outcome: StockOutcome, raw: unknown) =>
    db().stockItem.update({
      where: { id: item.id },
      // A failed re-check must not wipe what was already known to compare with.
      data: { previousOutcome: item.outcome && item.outcome !== "FAILED" ? item.outcome : item.previousOutcome, outcome, raw: raw === null ? Prisma.DbNull : (raw as Prisma.InputJsonValue) },
    });
  const finish = (writes: Prisma.PrismaPromise<unknown>[], data: Prisma.StockListUpdateInput) => db().$transaction([...writes, db().stockList.update({ where: { id: list.id }, data })]);

  try {
    const response = groups.length ? await pricemendFor({ userId }).checkRecalls(groups.map((g) => g.query)) : [];
    const results = groups.length ? readBatch(response, groups.length) : [];
    if (!results) throw new AppError("PRICEMEND_BAD_RESPONSE", "Pricemend answered, but not with one clear result per product, so nothing was matched up. Run npm run verify:live to see the format it used.", 502);

    const checked = await checkOfficial(results.map((raw, i) => ({ raw, model: groups[i]!.query.model, brand: groups[i]!.query.brand })));
    let failed = 0;
    const writes = list.items.filter((i) => !canCheck(i)).map((i) => save(i, "INSUFFICIENT", null));
    groups.forEach((group, i) => {
      const raw = checked[i] ?? null;
      if (!raw) failed++;
      const { outcome } = stockFinding(raw, group.query.model);
      for (const item of group.items) writes.push(save(item, outcome, raw));
    });
    await finish(writes, { status: failed ? "PARTIAL" : "COMPLETED", checkedAt: new Date(), purgedAt: null, errorMessage: failed ? `${failed} products could not be read from Pricemend's answer.` : null });
  } catch (error) {
    const appError = toAppError(error);
    if (appError.code === "INTERNAL") log.error("stock.unexpected", { listId: list.id, error });
    // Earlier results stay as they were, with their own date.
    await finish([], { status: list.checkedAt ? "PARTIAL" : "FAILED", errorMessage: appError.message });
  }
  return db().stockList.findUniqueOrThrow({ where: { id: list.id }, include: ITEMS });
}

export async function createStockList(userId: string, payload: z.output<typeof createStockSchema>): Promise<StockListView> {
  const { idempotencyKey, name, currency, rows } = payload;
  const where = { userId_idempotencyKey: { userId, idempotencyKey } };
  if (!rows.some(canCheck)) throw new AppError("VALIDATION", "None of these products has a name, model or barcode to look up.", 422);

  const repeat = await db().stockList.findUnique({ where, include: ITEMS });
  if (repeat) {
    const same = isDeepStrictEqual(repeat.items.map((i) => [i.name, i.brand, i.model, i.upc]), rows.map((r) => [r.name ?? null, r.brand ?? null, r.model ?? null, r.upc ?? null]));
    if (!same) throw new AppError("CONFLICT", "That request id was already used for a different list. Send it again.", 409);
    return toView(repeat);
  }
  const distinct = new Set(rows.filter(canCheck).map((r) => JSON.stringify([r.name, r.brand, r.model, r.upc, r.lot].map((v) => v?.toLowerCase()))));
  await reserveCalls(userId, distinct.size);
  try {
    const list = await db().stockList.create({ data: { userId, idempotencyKey, name, currency, items: { create: rows.map((r, position) => ({ position, ...r })) } }, include: ITEMS });
    return toView(await runList(userId, list));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return toView(await db().stockList.findUniqueOrThrow({ where, include: ITEMS }));
    throw error;
  }
}

export async function recheckStockList(userId: string, id: string): Promise<StockListView> {
  const list = await db().stockList.findFirst({ where: { id, userId }, include: ITEMS });
  if (!list) throw new AppError("NOT_FOUND", "That list no longer exists.", 404);
  const calls = groupByQuery(list.items).length;
  await reserveCalls(userId, calls);
  // Only one check may hold the list, however many times the button is pressed.
  const { count } = await db().stockList.updateMany({
    where: { id, userId, OR: [{ status: { not: "RUNNING" } }, { startedAt: { lt: new Date(Date.now() - STALE_MS) } }] },
    data: { status: "RUNNING", startedAt: new Date(), errorMessage: null },
  });
  if (!count) throw new AppError("CONFLICT", "This list is already being checked.", 409);
  return toView(await runList(userId, list));
}

const RANK: Partial<Record<string, number>> = { NONE_FOUND: 0, UNCLEAR: 1, POSSIBLE: 2, CONFIRMED: 3 };

function toView(list: Stored): StockListView {
  const cleared = list.purgedAt !== null || (list.checkedAt !== null && isExpired(list.checkedAt));
  return {
    id: list.id,
    name: list.name,
    currency: list.currency,
    status: isStale(list) ? "FAILED" : list.status,
    createdAt: list.createdAt.toISOString(),
    checkedAt: list.checkedAt?.toISOString() ?? null,
    error: isStale(list) ? "The last check stopped before it finished. Check the list again." : list.errorMessage,
    cleared,
    calls: groupByQuery(list.items).length,
    items: list.items.map((i): StockItemView => {
      const finding = !cleared && i.raw !== null ? stockFinding(i.raw, i.model) : null;
      const outcome = cleared ? null : (finding?.outcome ?? (i.outcome as StockOutcome | null));
      const m = finding?.match;
      return {
        id: i.id,
        title: [i.brand, i.name ?? i.model].filter(Boolean).join(" ") || (i.upc ? `Barcode ${i.upc}` : "Unnamed product"),
        detail: [i.name && i.model ? `Model ${i.model}` : null, i.upc ? `Barcode ${i.upc}` : null, i.lot ? `Lot ${i.lot}` : null].filter(Boolean).join(", "),
        quantity: i.quantity,
        unitCost: i.unitCost?.toNumber() ?? null,
        unitPrice: i.unitPrice?.toNumber() ?? null,
        outcome,
        worse: outcome !== null && i.previousOutcome !== null && (RANK[outcome] ?? -1) > (RANK[i.previousOutcome] ?? 9),
        match: m && outcome !== "NONE_FOUND" ? { title: m.title, agency: m.agency, recallDate: m.recallDate, hazards: m.hazards, remedies: m.remedies, url: m.url, reasons: m.reasons, official: m.official } : null,
        others: finding && outcome !== "NONE_FOUND" ? finding.others.map((o) => ({ title: o.title, recallDate: o.recallDate, url: o.url })) : [],
        modelListed: finding?.modelListed ?? false,
        official: finding?.official ?? null,
        otherBrand: outcome === "POSSIBLE" && Boolean(m) && !finding!.modelListed && !finding!.official && namesOtherBrand(i.brand, [m!, ...finding!.others]),
      };
    }),
  };
}

/** Lists checked before official notices were read get them once, without a new Pricemend call. */
async function readOlder(list: Stored): Promise<Stored> {
  if (list.purgedAt || list.status === "RUNNING") return list;
  const items = list.items.filter((i) => i.raw !== null && (i.outcome === "CONFIRMED" || i.outcome === "POSSIBLE"));
  const checked = await checkOfficial(items);
  const changed = items.flatMap((i, n) => (checked[n] === i.raw ? [] : [{ id: i.id, raw: checked[n] as Prisma.JsonValue, outcome: stockFinding(checked[n], i.model).outcome }]));
  if (!changed.length) return list;
  await db().$transaction(changed.map((c) => db().stockItem.updateMany({ where: { id: c.id, NOT: { raw: { equals: Prisma.DbNull } } }, data: { raw: c.raw as Prisma.InputJsonValue, outcome: c.outcome } })));
  return { ...list, items: list.items.map((i) => ({ ...i, ...changed.find((c) => c.id === i.id) })) };
}

export async function getStockList(userId: string, id: string) {
  const list = await db().stockList.findFirst({ where: { id, userId }, include: ITEMS });
  if (!list) return null;
  return toView(await readOlder(list));
}

export async function listStockLists(userId: string) {
  const lists = await db().stockList.findMany({ where: { userId }, include: ITEMS, orderBy: { createdAt: "desc" }, take: 50 });
  return lists.map(toView);
}

export async function deleteStockList(userId: string, id: string) {
  const { count } = await db().stockList.deleteMany({ where: { id, userId } });
  if (!count) throw new AppError("NOT_FOUND", "That list no longer exists.", 404);
}

/** The list the dashboard leads with. */
export async function latestStockList(userId: string) {
  const latest = await db().stockList.findFirst({ where: { userId, checkedAt: { not: null } }, orderBy: { checkedAt: "desc" }, select: { id: true } });
  return latest ? getStockList(userId, latest.id) : null;
}
