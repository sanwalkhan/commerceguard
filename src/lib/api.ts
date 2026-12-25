import type { ApiError } from "./views";

export class RequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Init = { method?: string; body?: unknown; signal?: AbortSignal; accept?: string };

async function request(path: string, init?: Init): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
      headers: { ...(init?.body === undefined ? {} : { "Content-Type": "application/json" }), ...(init?.accept ? { Accept: init.accept } : {}) },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init?.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new RequestError("Can't reach the CommerceGuard server. Check your connection and try again.", "NETWORK");
  }
  if (response.status === 401 && !path.startsWith("/api/auth/")) {
    window.location.assign(`/sign-in?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  return response;
}

function toRequestError(body: ApiError | null, status: number) {
  const error = body?.error;
  const fields = Object.fromEntries(Object.entries(error?.fields ?? {}).map(([k, v]) => [k.replace(/^input\./, ""), v]));
  return new RequestError(error?.message ?? `The server returned an error (HTTP ${status}). Try again.`, error?.code ?? "UNKNOWN", fields);
}

/** Calls this app's own API. The browser never talks to Pricemend or OpenAI. */
export async function api<T>(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const response = await request(path, init);
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => null)) as T | ApiError | null;
  if (!response.ok || body === null) throw toRequestError(body as ApiError | null, response.status);
  return body as T;
}

type Line<T, E> = { event: E } | { result: T } | ApiError;

/** Like `api`, for work that reports each step as it really happens. */
export async function stream<T, E>(path: string, body: unknown, onEvent: (event: E) => void): Promise<T> {
  const response = await request(path, { body, accept: "application/x-ndjson" });
  if (!response.ok || !response.body) throw toRequestError((await response.json().catch(() => null)) as ApiError | null, response.status);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      const lines = (rest + (value ?? "")).split("\n");
      rest = done ? "" : lines.pop()!;
      for (const text of lines) {
        if (!text) continue;
        const line = JSON.parse(text) as Line<T, E>;
        if ("result" in line) return line.result;
        if ("error" in line) throw toRequestError(line, response.status);
        onEvent(line.event);
      }
      if (done) break;
    }
  } catch (error) {
    if (error instanceof RequestError) throw error;
  }
  throw new RequestError("The connection dropped before the answer arrived. Try again: a finished check isn't charged twice.", "NETWORK");
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");
