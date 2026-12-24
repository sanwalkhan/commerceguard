import type { z } from "zod";
import { AppError } from "../errors";
import { log, redact } from "../logger";
import {
  dutySchema,
  eligibilitySchema,
  htsSearchSchema,
  recallBatchSchema,
  recallCheckSchema,
  recallStatusSchema,
  retailerSchema,
  retailerSearchSchema,
  tariffStatusSchema,
  usageSchema,
} from "./schemas";

export type CallRecord = {
  operation: string;
  statusCode: number | null;
  ok: boolean;
  errorCode: string | null;
  durationMs: number;
  attempts: number;
  /** Pricemend calls used. */
  units?: number;
};

export type PricemendClientOptions = {
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
  /** Told about every finished call, for usage tracking. Must not throw. */
  onCall?: (record: CallRecord) => void | Promise<void>;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

export type EligibilityQuery = {
  store: string;
  purchase_date: string;
  item_category?: string;
  condition?: string;
  member_tier?: string;
  channel?: "online" | "in_store";
};

export type RecallQuery = {
  upc?: string;
  title?: string;
  model?: string;
  brand?: string;
  lot?: string;
  retailer_id?: string;
  purchase_date?: string;
  channel?: string;
};

export type DutyQuery = {
  hts_code: string;
  origin: string;
  destination: string;
  value: number;
  quantity?: number;
  unit?: string;
  mode?: "ocean" | "air" | "truck" | "rail" | "mail" | "express";
  claim_preference?: boolean;
  entry_date?: string;
};

type RequestSpec<T extends z.ZodType> = {
  operation: string;
  method: "GET" | "POST";
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  schema: T;
  /** Calls this uses when it succeeds. */
  units?: number;
};

const MAX_ATTEMPTS = 3;
const MAX_WAIT_MS = 5_000;
/** All attempts together. Past this, a person is better served by an error than by another try. */
const MAX_TOTAL_MS = 20_000;

/**
 * A GET is safe to repeat after any transient failure. A POST is repeated only
 * when the server said it did not process it (429 or 503). After a timeout or a
 * dropped connection a POST may have run, and Pricemend bills per call.
 */
export function isRetryable(method: "GET" | "POST", status: number | null): boolean {
  if (status === 429 || status === 503) return true;
  if (method === "POST") return false;
  return status === null || status === 408 || status === 500 || status === 502 || status === 504;
}

export function retryDelay(attempt: number, retryAfter: string | null, now = Date.now()): number {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - now;
    if (Number.isFinite(ms)) return Math.max(0, ms);
  }
  return 300 * 2 ** (attempt - 1) + Math.random() * 200;
}

/** Pricemend sends `detail` as a sentence, or as a list of field errors from its framework. */
export function readDetail(body: unknown): string | null {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail.flatMap((d: { loc?: unknown[]; msg?: string }) =>
      d?.msg ? [`${(d.loc ?? []).filter((l) => l !== "body" && l !== "query").join(".")}: ${d.msg}`] : [],
    );
    return parts.length ? parts.join("; ") : null;
  }
  return null;
}

function errorForStatus(status: number, detail: string | null): AppError {
  const said = detail ? ` Pricemend said: ${redact(detail).slice(0, 400)}` : "";
  switch (status) {
    case 401:
      return new AppError("PRICEMEND_AUTH", `Pricemend did not accept the API key. Check PRICEMEND_API_KEY.${said}`, 502);
    case 402:
    case 403:
      return new AppError("PRICEMEND_PLAN", `Your Pricemend plan does not cover this lookup.${said}`, 502);
    case 404:
      return new AppError("PRICEMEND_NOT_FOUND", detail ? redact(detail).slice(0, 400) : "Pricemend has no record for this.", 404);
    case 400:
    case 422:
      return new AppError("PRICEMEND_REJECTED", `Pricemend could not use these details.${said}`, 422);
    case 429:
      return new AppError("PRICEMEND_RATE_LIMITED", `Pricemend's call limit has been reached.${said}`, 429);
    default:
      return new AppError("PRICEMEND_UNAVAILABLE", `Pricemend returned an error (HTTP ${status}). Try again shortly.`, 502);
  }
}

export class PricemendClient {
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(private readonly options: PricemendClientOptions) {
    this.fetchImpl = options.fetch ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  eligibility(query: EligibilityQuery) {
    return this.request({ operation: "GET /v1/eligibility", method: "GET", path: "/v1/eligibility", query, schema: eligibilitySchema });
  }

  retailer(id: string, category?: string) {
    return this.request({
      operation: "GET /v1/retailers/{id}",
      method: "GET",
      path: `/v1/retailers/${encodeURIComponent(id)}`,
      query: { category },
      schema: retailerSchema,
    });
  }

  searchRetailers(q: string, country?: string) {
    return this.request({ operation: "GET /v1/search", method: "GET", path: "/v1/search", query: { q, country }, schema: retailerSearchSchema });
  }

  searchHts(q: string, limit = 8) {
    return this.request({ operation: "GET /v1/hts/search", method: "GET", path: "/v1/hts/search", query: { q, limit }, schema: htsSearchSchema });
  }

  checkRecall(body: RecallQuery) {
    return this.request({ operation: "POST /v1/recalls/check", method: "POST", path: "/v1/recalls/check", body, schema: recallCheckSchema });
  }

  /** Up to 100 products. Each one uses a call. */
  checkRecalls(items: RecallQuery[]) {
    return this.request({ operation: "POST /v1/recalls/check/batch", method: "POST", path: "/v1/recalls/check/batch", body: { items }, schema: recallBatchSchema, units: items.length });
  }

  duty(body: DutyQuery) {
    return this.request({ operation: "POST /v1/tariff/duty", method: "POST", path: "/v1/tariff/duty", body, schema: dutySchema });
  }

  recallStatus() {
    return this.request({ operation: "GET /v1/recalls/status", method: "GET", path: "/v1/recalls/status", schema: recallStatusSchema });
  }

  tariffStatus() {
    return this.request({ operation: "GET /v1/tariff/status", method: "GET", path: "/v1/tariff/status", schema: tariffStatusSchema });
  }

  usage() {
    return this.request({ operation: "GET /v1/usage", method: "GET", path: "/v1/usage", schema: usageSchema });
  }

  private async request<T extends z.ZodType>(spec: RequestSpec<T>): Promise<z.output<T>> {
    const started = performance.now();
    let attempts = 0;
    let statusCode: number | null = null;
    let failure: AppError | null = null;

    try {
      for (;;) {
        attempts++;
        const outcome = await this.attempt(spec, Math.min(this.timeoutMs, MAX_TOTAL_MS - (performance.now() - started)));
        statusCode = outcome.status;
        if (outcome.ok) {
          const parsed = spec.schema.safeParse(outcome.body);
          if (parsed.success) return parsed.data;
          const where = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "body"} (${i.message})`).join(", ");
          throw new AppError("PRICEMEND_BAD_RESPONSE", `Pricemend answered in a format this app does not recognise: ${where}.`, 502);
        }
        const wait = retryDelay(attempts, outcome.retryAfter);
        // A long Retry-After is a used-up quota, not a blip. Report it instead of holding the request open.
        if (attempts >= MAX_ATTEMPTS || !isRetryable(spec.method, outcome.status) || wait > MAX_WAIT_MS || performance.now() - started + wait > MAX_TOTAL_MS - 1_000) throw outcome.error;
        await this.sleep(wait);
      }
    } catch (error) {
      failure = error instanceof AppError ? error : new AppError("INTERNAL", "Unexpected error while calling Pricemend.", 500);
      if (failure.code === "INTERNAL") log.error("pricemend.unexpected", { operation: spec.operation, error });
      throw failure;
    } finally {
      const record: CallRecord = {
        operation: spec.operation,
        statusCode,
        ok: failure === null,
        errorCode: failure?.code ?? null,
        durationMs: Math.round(performance.now() - started),
        attempts,
        // Pricemend does not charge for a refused request.
        units: statusCode !== null && statusCode >= 200 && statusCode < 300 ? (spec.units ?? 1) : 0,
      };
      log[record.ok ? "info" : "warn"]("pricemend.call", record);
      await this.options.onCall?.(record);
    }
  }

  private async attempt(
    spec: RequestSpec<z.ZodType>,
    timeoutMs: number,
  ): Promise<{ ok: true; status: number; body: unknown } | { ok: false; status: number | null; error: AppError; retryAfter: string | null }> {
    const url = new URL(this.options.baseUrl + spec.path);
    for (const [key, value] of Object.entries(spec.query ?? {})) {
      if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = { Accept: "application/json" };
    if (this.options.apiKey) headers.Authorization = `Bearer ${this.options.apiKey}`;
    if (spec.body !== undefined) headers["Content-Type"] = "application/json";

    let response: Response;
    let text: string;
    try {
      response = await this.fetchImpl(url, {
        method: spec.method,
        headers,
        body: spec.body === undefined ? undefined : JSON.stringify(spec.body),
        signal: AbortSignal.timeout(Math.max(1, Math.round(timeoutMs))),
        cache: "no-store",
        // Following a redirect could carry the key to another host.
        redirect: "error",
      });
      text = await response.text();
    } catch (cause) {
      const timedOut = cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError");
      const error = timedOut
        ? new AppError("PRICEMEND_TIMEOUT", `Pricemend did not answer within ${Math.max(1, Math.round(timeoutMs / 1000))} seconds.`, 504)
        : new AppError("PRICEMEND_UNREACHABLE", "Could not reach Pricemend. Check the server's network connection.", 502);
      return { ok: false, status: null, error, retryAfter: null };
    }

    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      if (response.ok) {
        const error = new AppError("PRICEMEND_BAD_RESPONSE", "Pricemend's answer was not valid JSON.", 502);
        throw error;
      }
    }
    if (response.ok) return { ok: true, status: response.status, body };
    return {
      ok: false,
      status: response.status,
      error: errorForStatus(response.status, readDetail(body)),
      retryAfter: response.headers.get("retry-after"),
    };
  }
}
