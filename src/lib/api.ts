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

/** Calls this app's own API. The browser never talks to Pricemend or OpenAI. */
export async function api<T>(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
      headers: init?.body === undefined ? undefined : { "Content-Type": "application/json" },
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
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => null)) as T | ApiError | null;
  if (!response.ok || body === null) {
    const error = (body as ApiError | null)?.error;
    const fields = Object.fromEntries(Object.entries(error?.fields ?? {}).map(([k, v]) => [k.replace(/^input\./, ""), v]));
    throw new RequestError(error?.message ?? `The server returned an error (HTTP ${response.status}). Try again.`, error?.code ?? "UNKNOWN", fields);
  }
  return body as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");
