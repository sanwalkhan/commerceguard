import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/session";
import { getEnv } from "@/server/env";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { purgePricemendData } from "@/server/services/retention";

export const GET = route(async (request) => {
  const { CRON_SECRET } = getEnv();
  if (!CRON_SECRET) throw new AppError("NOT_CONFIGURED", "CRON_SECRET is not set.", 503);
  if (!(await safeEqual(request.headers.get("authorization") ?? "", `Bearer ${CRON_SECRET}`))) {
    throw new AppError("UNAUTHENTICATED", "Not authorised.", 401);
  }
  return NextResponse.json(await purgePricemendData());
});
