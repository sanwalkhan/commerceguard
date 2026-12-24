import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { log } from "../logger";
import { clearOldSessions } from "./sessions";

/** Pricemend's terms (#api, "Caching"): a record may be cached for up to 30 days. */
export const RETENTION_DAYS = 30;
const LOG_DAYS = 180;
const RETENTION_MS = RETENTION_DAYS * 86_400_000;

export const isExpired = (fetchedAt: Date, now = Date.now()) => fetchedAt.getTime() + RETENTION_MS <= now;
export const clearsOn = (createdAt: Date) => new Date(createdAt.getTime() + RETENTION_MS);

/**
 * Clears everything derived from Pricemend that was fetched before `cutoff`.
 * What the user typed, statuses, timings and retailer ids stay.
 *
 * The daily job clears at 29 days so that nothing passes 30 between runs. Reads
 * also refuse expired records, so a missed run does not show stale data.
 */
export async function purgePricemendData(options: { cutoff?: Date; userId?: string } = {}) {
  const cutoff = options.cutoff ?? new Date(Date.now() - RETENTION_MS + 86_400_000);
  const investigation = { createdAt: { lte: cutoff }, purgedAt: null, ...(options.userId ? { userId: options.userId } : {}) };
  const conversation = options.userId ? { userId: options.userId } : {};
  const cleared = { outcome: null, confidence: null, raw: Prisma.DbNull, errorMessage: null };

  const list = { checkedAt: { lte: cutoff }, purgedAt: null, ...(options.userId ? { userId: options.userId } : {}) };

  const results = await db().$transaction([
    db().eligibilityResult.updateMany({ where: { investigation }, data: { ...cleared, deadline: null } }),
    db().recallResult.updateMany({ where: { investigation }, data: { ...cleared, matchCount: null } }),
    db().tariffResult.updateMany({ where: { investigation }, data: { ...cleared, htsCode: null, totalDuty: null } }),
    db().retailerPolicy.updateMany({ where: { investigation }, data: cleared }),
    db().sourceEvidence.deleteMany({ where: { investigation } }),
    db().investigation.updateMany({ where: investigation, data: { purgedAt: new Date() } }),
    db().assistantMessage.updateMany({
      where: { role: "ASSISTANT", createdAt: { lte: cutoff }, purgedAt: null, conversation },
      data: { content: "", answer: Prisma.DbNull, toolCalls: Prisma.DbNull, purgedAt: new Date() },
    }),
    db().stockItem.updateMany({ where: { list }, data: { outcome: null, previousOutcome: null, raw: Prisma.DbNull } }),
    db().stockList.updateMany({ where: list, data: { purgedAt: new Date() } }),
  ]);
  const summary = { investigations: results[5].count, assistantAnswers: results[6].count, stockLists: results[8].count };
  if (!options.userId) {
    await clearOldSessions();
    // Our own call log is useful for a while, then only takes up space.
    await db().apiUsageLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - LOG_DAYS * 86_400_000) } } });
  }
  log.info("retention.purged", { cutoff: cutoff.toISOString(), ...summary });
  return summary;
}
