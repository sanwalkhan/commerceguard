import { NextResponse } from "next/server";
import { z } from "zod";
import { accessMode, createSession, safeEqual, SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/session";
import { getEnv } from "@/server/env";
import { AppError } from "@/server/errors";
import { readJson, route } from "@/server/http";
import { assertMayTry, openSession, recordFailure } from "@/server/services/sessions";

export const POST = route(async (request) => {
  const env = getEnv();
  if (accessMode(env) !== "password") throw new AppError("NOT_CONFIGURED", "Sign-in isn't set up. Set APP_PASSWORD and SESSION_SECRET.", 503);

  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  await assertMayTry(address);

  const { password } = await readJson(request, z.object({ password: z.string().min(1, "Enter the password").max(500) }));
  if (!(await safeEqual(password, env.APP_PASSWORD!.trim()))) {
    await recordFailure(address);
    throw new AppError("UNAUTHENTICATED", "That password isn't right.", 401);
  }

  const id = await openSession(address);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, await createSession(env.SESSION_SECRET!.trim(), env.APP_PASSWORD!.trim(), id), {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return response;
});
