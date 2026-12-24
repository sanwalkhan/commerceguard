import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type z } from "zod";
import { AppError, toAppError } from "./errors";
import { log } from "./logger";

const MAX_BODY_BYTES = 32_000;

export async function readJson<T extends z.ZodType>(request: NextRequest, schema: T, maxBytes = MAX_BODY_BYTES): Promise<z.output<T>> {
  // Refuse by the declared size before reading; check the real size after.
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw new AppError("VALIDATION", "That request is too large.", 413);
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) throw new AppError("VALIDATION", "That request is too large.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION", "The request body is not valid JSON.", 400);
  }
  return schema.parse(body);
}

/** Cookies are SameSite=Lax; this also rejects cross-site writes from older browsers. */
function assertSameOrigin(request: NextRequest) {
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  // A sandboxed page sends the literal text "null", which is not a URL.
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== host)) throw new AppError("FORBIDDEN", "Cross-site requests are not allowed.", 403);
}

type Handler<C> = (request: NextRequest, context: C) => Promise<Response>;

/** Wraps a route handler with one error format, one log line and no-store caching. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    const requestId = randomUUID();
    const started = performance.now();
    let response: Response;
    try {
      assertSameOrigin(request);
      response = await handler(request, context);
    } catch (error) {
      if (error instanceof ZodError) {
        const fields: Record<string, string> = {};
        for (const issue of error.issues) fields[issue.path.join(".") || "form"] ??= issue.message;
        response = NextResponse.json(
          { error: { code: "VALIDATION", message: Object.values(fields)[0] ?? "Check the form.", fields, requestId } },
          { status: 422 },
        );
      } else {
        const appError = toAppError(error);
        if (appError.code === "INTERNAL") log.error("request.unhandled", { requestId, path: request.nextUrl.pathname, error });
        response = NextResponse.json(
          { error: { code: appError.code, message: appError.message, ...appError.details, requestId } },
          { status: appError.status },
        );
      }
    }
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Request-Id", requestId);
    log.info("request", {
      requestId,
      method: request.method,
      path: request.nextUrl.pathname,
      status: response.status,
      durationMs: Math.round(performance.now() - started),
    });
    return response;
  };
}
