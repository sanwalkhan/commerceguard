import { describe, expect, it } from "vitest";
import { createInvestigationSchema, hasValidCheckDigit, parseStoredInput, investigationInputSchema, missingFor } from "@/lib/input";

const parse = (input: Record<string, unknown>) => investigationInputSchema.safeParse(input);
const messages = (input: Record<string, unknown>) => parse(input).error?.issues.map((i) => i.message) ?? [];

describe("investigation input", () => {
  it("treats blank fields as absent and applies defaults", () => {
    const { data } = parse({ productName: "  ", upc: "", customsValue: "", purchaseDate: "", origin: "" });
    expect(data).toEqual({ channel: "online", destination: "US", mode: "ocean", claimPreference: false, member: false });
  });

  it("cleans whitespace and control characters", () => {
    expect(parse({ productName: "  Hand\u0000\n  warmer " }).data?.productName).toBe("Hand warmer");
  });

  it("accepts Pricemend's example barcode, whose check digit is wrong, with spaces", () => {
    expect(parse({ upc: "0 12914 60104 0" }).data?.upc).toBe("012914601040");
    expect(hasValidCheckDigit("012914601040")).toBe(false);
    expect(messages({ upc: "12345" })[0]).toMatch(/8, 12, 13 or 14/);
    expect(hasValidCheckDigit("4006381333931")).toBe(true);
  });

  it("rejects impossible, future and ancient dates", () => {
    expect(messages({ purchaseDate: "2026-02-30" })).toHaveLength(1);
    expect(messages({ purchaseDate: "2999-01-01" })[0]).toMatch(/future/);
    expect(messages({ purchaseDate: "1999-12-31" })[0]).toMatch(/too far back/);
  });

  it("validates tariff codes, values and destinations", () => {
    for (const code of ["851830", "8518.30", "8518.30.20", "8518.30.20.00", "8518302000"]) expect(parse({ htsCode: code }).success).toBe(true);
    for (const code of ["8518", "85183", "abc", "8518.30.20.00.11"]) expect(parse({ htsCode: code }).success).toBe(false);
    expect(messages({ customsValue: "0" })[0]).toMatch(/more than zero/);
    expect(messages({ customsValue: "twelve" })[0]).toMatch(/must be a number/);
    expect(messages({ destination: "CN" })[0]).toMatch(/US, the UK and EU/);
  });

  it("accepts only the conditions Pricemend takes, and never free-text membership", () => {
    for (const c of ["unopened", "opened", "used", ""]) expect(parse({ condition: c }).success).toBe(true);
    for (const c of ["new", "refurbished", "final_sale"]) expect(parse({ condition: c }).success).toBe(false);
    expect(parse({ memberTier: "nonsense" }).data).not.toHaveProperty("memberTier");
    expect(parse({ member: "nonsense" }).success).toBe(false);
  });

  it("still reads requests saved by earlier versions", () => {
    expect(parseStoredInput({ condition: "refurbished", memberTier: "Total", channel: "online" })).toEqual({ channel: "online", destination: "US", mode: "ocean", claimPreference: false, member: true });
  });

  it("rejects a retailer id that could alter the request path", () => {
    expect(parse({ retailerId: "../usage" }).success).toBe(false);
  });

  it("removes repeated checks and requires at least one", () => {
    const base = { idempotencyKey: crypto.randomUUID(), input: {} };
    expect(createInvestigationSchema.parse({ ...base, checks: ["RECALL", "RECALL"] }).checks).toEqual(["RECALL"]);
    expect(createInvestigationSchema.safeParse({ ...base, checks: [] }).success).toBe(false);
  });

  it("says what each check still needs", () => {
    const input = parse({ brand: "Emberline" }).data!;
    expect(missingFor("RECALL", input)).toHaveLength(1);
    expect(missingFor("ELIGIBILITY", input)).toEqual(["retailer", "purchase date"]);
    expect(missingFor("DUTY", input)).toEqual(["tariff code", "country of origin", "customs value"]);
  });
});
