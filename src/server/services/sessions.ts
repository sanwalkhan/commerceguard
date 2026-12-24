import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { SESSION_MAX_AGE } from "@/lib/session";
import { db } from "../db";
import { AppError } from "../errors";

const WINDOW_MS = 10 * 60_000;
const PER_ADDRESS = 8;
/** Across every address, because an address header can be made up. */
const OVERALL = 100;

const hash = (id: string) => createHash("sha256").update(id).digest("hex");

/** Kept in the database, so the limit holds across server instances and restarts. */
export async function assertMayTry(address: string) {
  const createdAt = { gte: new Date(Date.now() - WINDOW_MS) };
  const [mine, all] = await Promise.all([db().signInAttempt.count({ where: { address, createdAt } }), db().signInAttempt.count({ where: { createdAt } })]);
  if (mine >= PER_ADDRESS || all >= OVERALL) throw new AppError("TOO_MANY_REQUESTS", "Too many attempts. Wait 10 minutes, then try again.", 429);
}

export const recordFailure = (address: string) => db().signInAttempt.create({ data: { address: address.slice(0, 100) } });

export async function openSession(address: string): Promise<string> {
  const id = randomBytes(32).toString("hex");
  await db().$transaction([
    db().session.create({ data: { id: hash(id), expiresAt: new Date(Date.now() + SESSION_MAX_AGE * 1000) } }),
    db().signInAttempt.deleteMany({ where: { address: address.slice(0, 100) } }),
  ]);
  return id;
}

export const sessionIsOpen = async (id: string) => (await db().session.count({ where: { id: hash(id), expiresAt: { gt: new Date() } } })) > 0;
export const closeSession = (id: string) => db().session.deleteMany({ where: { id: hash(id) } });

export async function clearOldSessions() {
  const now = Date.now();
  await db().$transaction([
    db().session.deleteMany({ where: { expiresAt: { lt: new Date(now) } } }),
    db().signInAttempt.deleteMany({ where: { createdAt: { lt: new Date(now - WINDOW_MS) } } }),
    db().callReservation.deleteMany({ where: { createdAt: { lt: new Date(now - 3_600_000) } } }),
  ]);
}
