import { describe, expect, it, vi } from "vitest";
import { redact } from "@/server/logger";
import { isRetryable, PricemendClient, readDetail, retryDelay, type CallRecord } from "@/server/pricemend/client";
import * as fx from "../fixtures/pricemend";

const KEY = "pm_live_secret123";
const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });

function setup(...replies: (Response | Error)[]) {
  const calls: CallRecord[] = [];
  const fetchMock = vi.fn<typeof fetch>(async () => {
    const next = replies.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  const client = new PricemendClient({ baseUrl: "https://pricemend.test", apiKey: KEY, fetch: fetchMock, sleep: async () => {}, onCall: (r) => void calls.push(r) });
  return { client, calls, fetchMock };
}
const ask = (c: PricemendClient) => c.eligibility({ store: "northline_us", purchase_date: "2026-12-01", condition: undefined });
const duty = (c: PricemendClient) => c.duty({ hts_code: "610910", origin: "VN", destination: "US", value: 1 });

describe("Pricemend client", () => {
  it("sends the key as a bearer header and leaves out empty parameters", async () => {
    const { client, fetchMock, calls } = setup(json(fx.eligibility));
    await ask(client);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://pricemend.test/v1/eligibility?store=northline_us&purchase_date=2026-12-01");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(init?.redirect).toBe("error");
    expect(calls).toEqual([expect.objectContaining({ operation: "GET /v1/eligibility", ok: true, statusCode: 200, attempts: 1 })]);
  });

  it("keeps fields it doesn't know", async () => {
    const { client } = setup(json({ ...fx.eligibility, brand_new: 1 }));
    expect(await ask(client)).toMatchObject({ brand_new: 1 });
  });

  it("retries a GET after a server error or dropped connection", async () => {
    const { client, calls } = setup(json({}, 502), new TypeError("fetch failed"), json(fx.eligibility));
    await ask(client);
    expect(calls[0]).toMatchObject({ ok: true, attempts: 3 });
  });

  it("does not repeat a POST that may already have run", async () => {
    for (const reply of [json({}, 502), new DOMException("late", "TimeoutError"), new TypeError("reset")]) {
      const { client, fetchMock } = setup(reply, json(fx.dutyUS));
      await expect(duty(client)).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("repeats a POST that was turned away unprocessed", async () => {
    const { client, fetchMock } = setup(json({}, 429, { "Retry-After": "1" }), json(fx.dutyUS));
    await duty(client);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops trying once 20 seconds would be passed", async () => {
    const { client, fetchMock } = setup(json({}, 503, { "Retry-After": "4" }), json({}, 503, { "Retry-After": "4" }), json(fx.eligibility));
    const clock = vi.spyOn(performance, "now");
    let now = 0;
    clock.mockImplementation(() => (now += 5_000));
    await expect(ask(client)).rejects.toMatchObject({ code: "PRICEMEND_UNAVAILABLE" });
    expect(fetchMock.mock.calls.length).toBeLessThan(3);
    clock.mockRestore();
  });

  it("reports a used-up quota at once instead of waiting for it", async () => {
    const { client, fetchMock } = setup(json({ detail: "Monthly limit reached." }, 429, { "Retry-After": "86400" }));
    await expect(ask(client)).rejects.toMatchObject({ code: "PRICEMEND_RATE_LIMITED", message: expect.stringContaining("Monthly limit reached.") });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, "PRICEMEND_AUTH"], [402, "PRICEMEND_PLAN"], [403, "PRICEMEND_PLAN"], [404, "PRICEMEND_NOT_FOUND"], [422, "PRICEMEND_REJECTED"], [418, "PRICEMEND_UNAVAILABLE"],
  ])("maps HTTP %i to %s", async (status, code) => {
    const { client, calls } = setup(json({ detail: "why" }, status));
    await expect(ask(client)).rejects.toMatchObject({ code });
    expect(calls[0]).toMatchObject({ ok: false, statusCode: status, errorCode: code });
  });

  it("rejects malformed and unrecognisable answers", async () => {
    await expect(ask(setup(new Response("<html>")).client)).rejects.toMatchObject({ code: "PRICEMEND_BAD_RESPONSE" });
    await expect(ask(setup(json({ eligible: "perhaps" })).client)).rejects.toMatchObject({ code: "PRICEMEND_BAD_RESPONSE" });
  });

  it("removes a key echoed back in an error", async () => {
    const { client } = setup(json({ detail: `Bad key ${KEY}` }, 401));
    const error = await ask(client).catch((e: Error) => e);
    expect((error as Error).message).not.toContain("secret123");
  });

  it("reads both of Pricemend's error formats", () => {
    expect(readDetail({ detail: "Plain." })).toBe("Plain.");
    expect(readDetail({ detail: [{ loc: ["body", "value"], msg: "too small" }] })).toBe("value: too small");
    expect(readDetail(null)).toBeNull();
  });

  it("backs off, and honours Retry-After as seconds or a date", () => {
    expect(retryDelay(1, "2")).toBe(2000);
    expect(retryDelay(1, new Date(10_000).toUTCString(), 4_000)).toBe(6_000);
    expect(retryDelay(3, null)).toBeGreaterThanOrEqual(1200);
    expect(isRetryable("GET", 404)).toBe(false);
  });
});

describe("redaction", () => {
  it("removes credentials wherever they appear", () => {
    const out = JSON.stringify(redact({ headers: { Authorization: "Bearer abc" }, note: `used ${KEY} and sk-proj-abcdefgh`, db: "postgresql://u:p@h/db", error: new Error(`x ${KEY}`) }));
    for (const secret of ["abc\"", "secret123", "sk-proj", "u:p@h"]) expect(out).not.toContain(secret);
  });
});
