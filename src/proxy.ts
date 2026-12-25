import { NextResponse, type NextRequest } from "next/server";
import { accessMode, SESSION_COOKIE, verifySession } from "@/lib/session";

/** Everything needs a session except the user guide, sign-in, the liveness probe and the cron job (which checks its own secret). */
const PUBLIC = ["/guide", "/sign-in", "/api/auth/sign-in", "/api/live", "/api/cron/purge"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.includes(pathname)) return NextResponse.next();

  const mode = accessMode(process.env);
  if (mode === "open") return NextResponse.next();

  const signedIn =
    mode === "password" &&
    (await verifySession(
      request.cookies.get(SESSION_COOKIE)?.value,
      process.env.SESSION_SECRET!.trim(),
      process.env.APP_PASSWORD!.trim(),
    )) !== null;
  if (signedIn) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "Your session has ended. Sign in again." } }, { status: 401 });
  }
  const url = new URL("/sign-in", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_vercel/|_next/static|_next/image|favicon.ico|icon.svg).*)"] };
