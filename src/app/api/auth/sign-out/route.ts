import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { getEnv } from "@/server/env";
import { route } from "@/server/http";
import { closeSession } from "@/server/services/sessions";

export const POST = route(async (request) => {
  const env = getEnv();
  const id = await verifySession(request.cookies.get(SESSION_COOKIE)?.value, env.SESSION_SECRET?.trim() ?? "", env.APP_PASSWORD?.trim() ?? "");
  // Ends the session itself, so a copied cookie stops working too.
  if (id) await closeSession(id);
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
});
