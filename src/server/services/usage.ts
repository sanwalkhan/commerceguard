import "server-only";
import type { ApiChannel } from "@/generated/prisma/enums";
import { db } from "../db";
import { getEnv } from "../env";
import { AppError } from "../errors";
import { log } from "../logger";
import { PricemendClient, type CallRecord } from "../pricemend/client";

export type UsageContext = { userId: string; investigationId?: string };

/** Records an outbound call. A logging failure never fails the user's request. */
export async function recordCall(channel: ApiChannel, record: CallRecord, context: UsageContext) {
  try {
    await db().apiUsageLog.create({ data: { channel, units: 0, ...record, ...context } });
  } catch (error) {
    log.error("usage.write_failed", { error });
  }
}

export function pricemendFor(context: UsageContext): PricemendClient {
  const env = getEnv();
  return new PricemendClient({
    baseUrl: env.PRICEMEND_BASE_URL,
    apiKey: env.PRICEMEND_API_KEY,
    timeoutMs: env.PRICEMEND_TIMEOUT_MS,
    onCall: (record) => recordCall("REST", record, context),
  });
}

/** Below the 100 a minute that Pricemend's smallest paid plan allows. */
const CALLS_PER_MINUTE = 90;
/** A list check may use a whole minute's allowance by itself. */
export const MAX_LIST_SIZE = 100;

/**
 * Reserves calls before they are made. The lock makes simultaneous requests
 * queue for the count, so together they cannot pass the limit. Stops a runaway
 * script from draining the plan's quota.
 */
export async function reserveCalls(userId: string, calls: number, limit = CALLS_PER_MINUTE) {
  await db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
    const recent = await tx.callReservation.aggregate({ where: { userId, createdAt: { gte: new Date(Date.now() - 60_000) } }, _sum: { calls: true } });
    const used = recent._sum.calls ?? 0;
    // A list larger than the usual limit may run, but only when nothing else has.
    if (used > 0 && used + calls > limit) throw new AppError("TOO_MANY_REQUESTS", "That's a lot of lookups in one minute. Wait a moment, then try again.", 429);
    await tx.callReservation.create({ data: { userId, calls } });
  }, { maxWait: 10_000, timeout: 10_000 });
}

export type DayBucket = { day: string; ok: number; failed: number };

type Totals = { total: bigint; failed: bigint; median: number | null };
type Spent = Totals & { units: bigint };

/**
 * Counted in the database, so no history is too long to count. A call that was
 * retried counts once per attempt, because each attempt can use quota.
 */
export async function usageSummary(userId: string, days = 14) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const since = new Date(today.getTime() - (days - 1) * 86_400_000);
  const [totals, daily, operations, recentErrors] = await Promise.all([
    db().$queryRaw<Spent[]>`
      SELECT coalesce(sum(attempts), 0)::bigint AS total,
             coalesce(sum(units) FILTER (WHERE channel = 'REST'), 0)::bigint AS units,
             coalesce(sum(CASE WHEN ok THEN attempts - 1 ELSE attempts END), 0)::bigint AS failed,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY "durationMs") AS median
      FROM "ApiUsageLog" WHERE "userId" = ${userId} AND "createdAt" >= ${since}`,
    db().$queryRaw<{ day: string; ok: bigint; failed: bigint }[]>`
      SELECT to_char("createdAt", 'YYYY-MM-DD') AS day,
             count(*) FILTER (WHERE ok)::bigint AS ok,
             sum(CASE WHEN ok THEN attempts - 1 ELSE attempts END)::bigint AS failed
      FROM "ApiUsageLog" WHERE "userId" = ${userId} AND "createdAt" >= ${since} GROUP BY 1`,
    db().$queryRaw<({ operation: string; channel: ApiChannel } & Totals)[]>`
      SELECT operation, channel::text AS channel, sum(attempts)::bigint AS total,
             sum(CASE WHEN ok THEN attempts - 1 ELSE attempts END)::bigint AS failed,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY "durationMs") AS median
      FROM "ApiUsageLog" WHERE "userId" = ${userId} AND "createdAt" >= ${since}
      GROUP BY operation, channel ORDER BY total DESC LIMIT 50`,
    db().apiUsageLog.findMany({ where: { userId, ok: false }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const total = Number(totals[0]?.total ?? 0);
  const failed = Number(totals[0]?.failed ?? 0);
  const ms = (v: number | null | undefined) => (v == null ? null : Math.round(v));
  return {
    days,
    total,
    failed,
    /** Pricemend's own unit: one per lookup, one per product in a batch, none when refused. */
    pricemendCalls: Number(totals[0]?.units ?? 0),
    successRate: total ? (total - failed) / total : null,
    medianMs: ms(totals[0]?.median),
    daily: Array.from({ length: days }, (_, i): DayBucket => {
      const day = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10);
      return { day, ok: Number(byDay.get(day)?.ok ?? 0), failed: Number(byDay.get(day)?.failed ?? 0) };
    }),
    operations: operations.map((o) => ({ operation: o.operation, channel: o.channel, calls: Number(o.total), failed: Number(o.failed), medianMs: ms(o.median) })),
    recentErrors: recentErrors.map((e) => ({
      id: e.id,
      operation: e.operation,
      channel: e.channel,
      errorCode: e.errorCode,
      statusCode: e.statusCode,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}
