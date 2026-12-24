import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "./env";
import { AppError } from "./errors";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** One client per process. Created on first use so a build needs no database. */
export function db(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;
  const { DATABASE_URL } = getEnv();
  if (!DATABASE_URL) {
    throw new AppError("NOT_CONFIGURED", "DATABASE_URL is not set. Add it to .env.local and restart the server.", 503);
  }
  const adapter = new PrismaPg({ connectionString: DATABASE_URL, max: 5, connectionTimeoutMillis: 8_000 });
  globalForPrisma.prisma = new PrismaClient({ adapter });
  return globalForPrisma.prisma;
}
