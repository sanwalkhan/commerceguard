import "server-only";
import { cookies } from "next/headers";
import { accessMode, SESSION_COOKIE, verifySession } from "@/lib/session";
import { db } from "./db";
import { getEnv } from "./env";
import { AppError } from "./errors";
import { sessionIsOpen } from "./services/sessions";

/**
 * The workspace owner. The proxy already gates requests; this checks again so a
 * routing mistake cannot expose data.
 */
export async function requireUser() {
  const env = getEnv();
  const mode = accessMode(env);
  if (mode !== "open") {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    const id = mode === "unconfigured" ? null : await verifySession(token, env.SESSION_SECRET!.trim(), env.APP_PASSWORD!.trim());
    if (!id || !(await sessionIsOpen(id))) {
      throw new AppError("UNAUTHENTICATED", "Your session has ended. Sign in again.", 401);
    }
  }
  const email = env.OWNER_EMAIL.toLowerCase();
  const existing = await db().user.findUnique({ where: { email } });
  return existing ?? db().user.upsert({ where: { email }, create: { email }, update: {} });
}
