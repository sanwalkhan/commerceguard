import "server-only";
import { toAppError } from "./errors";
import { log } from "./logger";

/** True when the caller can read progress as it happens. */
export const wantsStream = (request: Request) => request.headers.get("accept")?.includes("application/x-ndjson") ?? false;

/**
 * Sends progress, then one result or one error, as a line of JSON each. The
 * work carries on if the reader leaves, so a paid lookup is still saved.
 */
export function streamed<T>(run: (send: (event: unknown) => void) => Promise<T>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (line: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          // The reader has gone.
        }
      };
      try {
        const result = await run((event) => write({ event }));
        write({ result });
      } catch (error) {
        const appError = toAppError(error);
        if (appError.code === "INTERNAL") log.error("stream.unhandled", { error });
        write({ error: { code: appError.code, message: appError.message, ...appError.details } });
      }
      try { controller.close(); } catch { /* already closed */ }
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
}
