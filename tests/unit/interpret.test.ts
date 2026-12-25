import { describe, expect, it } from "vitest";
import { investigationInputSchema } from "@/lib/input";
import { interpretDuty } from "@/server/interpret/duty";
import { interpretEligibility, rulesForCategory } from "@/server/interpret/eligibility";
import { interpretPolicy } from "@/server/interpret/policy";
import { findMatches, interpretRecall } from "@/server/interpret/recall";
import { dutySchema, eligibilitySchema, recallCheckSchema, retailerSchema } from "@/server/pricemend/schemas";
import { mainNotices } from "@/lib/recall";
import * as fx from "../fixtures/pricemend";

const input = (over = {}) => investigationInputSchema.parse({ origin: "VN", customsValue: 10000, ...over });
const eligible = (over: object) => interpretEligibility(eligibilitySchema.parse({ store: "x_us", ...over }), input());

describe("eligibility", () => {
  it("reads the project's first test case: remedy 'adjust' with an open return", () => {
    // The facts given in the brief for GET /v1/eligibility?store=best_buy&purchased=2026-11-01.
    const f = eligible({ store: "best_buy", name: "Best Buy", eligible: true, deadline: "2027-01-15", days_left: 22, remedy: "adjust", remedies: ["return", "price_adjustment"], price_adjustment: { adjusts: true }, source: { confidence: "confirmed" } });
    expect(f).toMatchObject({ outcome: "RETURN_OPEN", canReturn: "yes", canAdjust: "yes", deadline: "2027-01-15", daysLeft: 22, confidence: "confirmed" });
  });

  it("does not call an item returnable when only a price adjustment is offered", () => {
    const f = eligible({ eligible: true, remedies: ["price_adjustment"], remedy: "adjust", price_adjustment: { adjusts: true } });
    expect(f).toMatchObject({ outcome: "ADJUSTMENT_ONLY", canReturn: "no", canAdjust: "yes" });
    expect(f.headline).not.toMatch(/return/i);
  });

  it("does not infer a return from a recommended adjustment when the list is missing", () => {
    expect(eligible({ eligible: true, remedy: "adjust" })).toMatchObject({ outcome: "ADJUSTMENT_ONLY", canReturn: "unknown" });
  });

  it.each([
    [{ eligible: false, expired: true, deadline: "2026-10-01" }, "WINDOW_CLOSED"],
    [{ eligible: true, expired: true, remedies: ["return"] }, "WINDOW_CLOSED"],
    [{ eligible: false }, "NOT_ELIGIBLE"],
    [{ eligible: null }, "UNKNOWN"],
    [{}, "UNKNOWN"],
    [{ applies: false, eligible: true, remedies: ["return"] }, "UNKNOWN"],
  ])("%o is %s, and never returnable", (over, outcome) => {
    const f = eligible(over);
    expect(f.outcome).toBe(outcome);
    expect(f.canReturn).not.toBe("yes");
  });

  it("keeps an unstated fee null instead of calling it free", () => {
    const f = interpretEligibility(eligibilitySchema.parse(fx.eligibility), input());
    expect(f.fees.find((x) => x.label === "Return shipping fee")?.value).toBeNull();
    expect(f.windowKind).toBe("Seasonal extension");
    expect(f.evidence).toHaveLength(3);
  });
});

describe("return window against price-match window", () => {
  const run = (purchased: string, asOf: string, policy: object | null = fx.harbor) =>
    interpretEligibility(eligibilitySchema.parse(fx.harborEligibility(purchased, asOf)), input(), { policy: policy && retailerSchema.parse(policy), asOf });

  it("keeps a return open after the price match has ended", () => {
    const f = run("2026-10-20", "2026-12-24");
    expect(f).toMatchObject({ outcome: "RETURN_OPEN", canReturn: "yes", canAdjust: "no", deadline: "2027-01-18", daysLeft: 25, adjustDeadline: "2026-11-03", windowDays: 90, windowKind: "Standard window" });
    expect(f.headline).toBe("Most items can be returned until Jan 18, 2027");
    expect(f.basis).toMatch(/Worked out by CommerceGuard: the store's 90-day window/);
    expect(f.exceptions).toContain("Electronics are 30 days and phones 14.");
    // Advice to ask for the price difference must go once that window has closed.
    expect(f.recommended).toBeNull();
  });
  it("shows two different dates while both are open", () => {
    expect(run("2026-12-20", "2026-12-24")).toMatchObject({ canReturn: "yes", canAdjust: "yes", deadline: "2027-03-20", adjustDeadline: "2027-01-03" });
  });
  it("closes the return on the return date, not before", () => {
    expect(run("2026-09-01", "2026-11-30").canReturn).toBe("yes");
    expect(run("2026-09-01", "2026-12-01")).toMatchObject({ canReturn: "no", outcome: "WINDOW_CLOSED", headline: "Return window closed Nov 30, 2026" });
  });
  it("says unknown, not closed, without the store's record", () => {
    expect(run("2026-10-20", "2026-12-24", null)).toMatchObject({ outcome: "UNKNOWN", canReturn: "unknown", deadline: null });
    expect(run("2026-10-20", "2026-12-24", { ...fx.harbor, window_days: null }).canReturn).toBe("unknown");
  });
  it("uses a dated holiday extension when it is later", () => {
    const policy = { ...fx.harbor, holiday_extension: { ...fx.harbor.holiday_extension, extended_deadline: "2027-05-01" } };
    expect(run("2026-12-01", "2026-12-24", policy)).toMatchObject({ deadline: "2027-05-01", windowKind: "Seasonal extension" });
  });
  it("warns a member that the general holiday date may not be their last day", () => {
    const policy = retailerSchema.parse(fx.retailer);
    const holiday = (over: object, member: boolean) => interpretEligibility(eligibilitySchema.parse({ ...fx.eligibility, ...over }), input({ member }), { policy, asOf: "2026-12-25" });
    expect(holiday({}, true)).toMatchObject({ canReturn: "yes", windowKind: "Seasonal extension", basis: expect.stringContaining("Paid members may have longer"), orLater: true });
    expect(holiday({}, true).headline).toMatch(/until at least Jan 20, 2027/);
    const noted = retailerSchema.parse({ ...fx.retailer, notes: "Keep the box. Holiday purchases go back until 20 Jan 2027 (members: 5 Feb 2027). Fees apply." });
    expect(interpretEligibility(eligibilitySchema.parse(fx.eligibility), input({ member: true }), { policy: noted, asOf: "2026-12-25" }).basis).toContain("“Holiday purchases go back until 20 Jan 2027 (members: 5 Feb 2027).”");
    expect(holiday({}, false).basis).toBeNull();
    const passed = { eligible: false, expired: true };
    expect(holiday(passed, true)).toMatchObject({ canReturn: "unknown", outcome: "UNKNOWN" });
    expect(holiday(passed, false)).toMatchObject({ canReturn: "no", outcome: "WINDOW_CLOSED" });
  });
  it("does not give the general date for a category the store treats differently", () => {
    const at = (category?: string) => interpretEligibility(eligibilitySchema.parse(fx.harborEligibility("2026-10-20", "2026-12-24")), input({ category }), { policy: retailerSchema.parse(fx.harbor), asOf: "2026-12-24" });
    expect(at("electronics")).toMatchObject({ outcome: "UNKNOWN", tone: "caution", canReturn: "unknown", deadline: null, categoryRule: ["Electronics are 30 days and phones 14."] });
    expect(at("electronics").headline).toBe("This store has its own rule for electronics");
    expect(at("electronics").explanation).toMatch(/^It has probably closed: the longest period in the rule, 30 days, ended Nov 19, 2026\./);
    expect(at("mobile phone").categoryRule).toHaveLength(1);
    expect(at("towels")).toMatchObject({ outcome: "RETURN_OPEN", deadline: "2027-01-18", categoryRule: [] });
    expect(at()).toMatchObject({ outcome: "RETURN_OPEN", categoryRule: [] });
  });
  it("matches a category in either number, and only where a window or refusal is stated", () => {
    const notes = ["15% fee on digital cameras.", "Batteries are non-returnable once opened.", "The 90 day window starts at delivery.", "Watches: 14 days."];
    expect(rulesForCategory("camera", notes)).toEqual([]);
    expect(rulesForCategory("battery", notes)).toEqual([notes[1]]);
    expect(rulesForCategory("smart watch", notes)).toEqual([notes[3]]);
    expect(rulesForCategory("window air conditioner", notes)).toEqual([]);
    expect(rulesForCategory("tv", notes)).toEqual([]);
  });
  it("does not call a member's date seasonal", () => {
    const f = interpretEligibility(eligibilitySchema.parse(fx.memberEligibility), input({ member: true }), { policy: retailerSchema.parse(fx.retailer), asOf: "2026-12-25" });
    expect(f).toMatchObject({ windowKind: "Member window", deadline: "2027-02-08", windowDays: 45 });
  });
});

describe("recall", () => {
  const recall = (r: object) => interpretRecall(recallCheckSchema.parse(r));

  it.each([
    [{ resale: { verdict: "do_not_sell" } }, "CONFIRMED"],
    [{ best_match: "exact", recalled: true }, "CONFIRMED"],
    [{ best_match: "strong" }, "CONFIRMED"],
    [{ resale: { verdict: "verify" }, best_match: "possible" }, "POSSIBLE"],
    [{ recalled: true }, "POSSIBLE"],
    [{ resale: { verdict: "no_recall_found" }, recalled: false }, "NONE_FOUND"],
    // Conflicting signals resolve to the more serious one.
    [{ resale: { verdict: "no_recall_found" }, best_match: "exact" }, "CONFIRMED"],
    [{ resale: { verdict: "no_recall_found" }, best_match: "possible" }, "POSSIBLE"],
    [{ resale: { verdict: "something_new" } }, "UNCLEAR"],
  ])("%o is %s", (response, outcome) => expect(recall(response).outcome).toBe(outcome));

  it("never presents no match as proof of safety", () => {
    const f = recall(fx.recallNone);
    expect(f.tone).not.toBe("good");
    expect(f.explanation).toMatch(/does not prove/);
  });

  it("finds the matches whatever the list is called, nested or not", () => {
    const [m] = fx.recallConfirmed.recalls;
    for (const shape of [{ matches: [m] }, { recalls: [m] }, { found: [{ confidence: "strong", recall: m }] }]) {
      expect(findMatches(shape)[0]).toMatchObject({ number: "00-000", match: "strong", firms: ["Emberline"] });
    }
    expect(findMatches({ tags: ["a"], other: [{ name: "x" }] })).toEqual([]);
  });

  it("shows the remedy, contact and reason Pricemend gives", () => {
    const f = recall(fx.recallConfirmed);
    expect(f.remedy.map((x) => x.value)).toEqual(["Refund", expect.stringMatching(/^555-0100/), "https://recalls.example/00-000"]);
    expect(f.verdictReason[0]).toEqual({ label: "Why", value: "Brand and model match." });
    expect(f.matches[0]).toMatchObject({ models: ["HW-10"], contact: expect.stringMatching(/^555-0100/) });
  });

  it("drops links that are not http", () => {
    expect(findMatches({ matches: [{ ...fx.recallConfirmed.recalls[0], url: "javascript:alert(1)" }] })[0]!.url).toBeNull();
  });

  it("rejects a response with no verdict at all", () => {
    expect(recallCheckSchema.safeParse({ ok: true }).success).toBe(false);
  });
});

describe("duty", () => {
  it("passes through Pricemend's amounts without recalculating them", () => {
    const f = interpretDuty(dutySchema.parse({ ...fx.dutyUS, total_duty: 1499.99 }), input());
    expect(f).toMatchObject({ outcome: "CALCULATED", totalDuty: 1499.99, totalWithFees: 1547.14, currency: "USD", confidence: null });
    expect(f.fees.map((x) => x.label)).toEqual(["Merchandise processing fee", "Harbor maintenance fee"]);
    expect(f.headline).toMatch(/^Estimated/);
  });

  it("does not make up a total", () => {
    const f = interpretDuty(dutySchema.parse({ hts_code: "1", regular_duty: { rate_text: "2.4¢/kg", amount: null }, total_duty: null }), input());
    expect(f).toMatchObject({ outcome: "INCOMPLETE", totalDuty: null });
    expect(f.missing.join(" ")).toMatch(/quantity/);
  });

  it("never shows a trade agreement rate as the normal one", () => {
    const raw = { currency: "EUR", total_duty: 0, complete: true, duty: { kind: "preferential: Freedonia", rate_text: "0.00 %", amount: 0 }, matched_on: "both lines carry 9 %", source: "Example tariff (2026)" };
    const f = interpretDuty(dutySchema.parse(raw), input({ destination: "DE", claimPreference: true }));
    expect(f.headline).toMatch(/with a trade agreement$/);
    expect(f.regular?.label).toBe("Trade agreement duty (Freedonia)");
    expect(f.missing[0]).toContain("Without proof of origin");
    expect(f.missing[0]).toContain("both lines carry 9 %");
    expect(f.evidence[0]?.sourceName).toBe("Example tariff (2026)");
    const normal = interpretDuty(dutySchema.parse({ ...raw, duty: { kind: "third country", rate_text: "9 %", amount: 90 }, total_duty: 90 }), input({ destination: "DE", claimPreference: false }));
    expect(normal.regular?.label).toBe("Regular duty");
    expect(normal.headline).not.toContain("agreement");
  });

  it("marks a UK total provisional while Pricemend still needs something", () => {
    const f = interpretDuty(dutySchema.parse(fx.dutyGB), input({ destination: "GB" }));
    expect(f.currency).toBe("GBP");
    expect(f).toMatchObject({ outcome: "PROVISIONAL", tone: "caution", totalDuty: 1200, totalWithTax: 3440, regular: { amount: 1200 }, tax: { name: "Import VAT", amount: 2240 }, choices: [{ code: "6109100010" }] });
    expect(f.missing[0]).toBe("Choose a 10-digit commodity code.");
    expect(f.other).toContainEqual({ label: "If preference claimed: saves", value: "600" });
  });
});

describe("policy", () => {
  it("ties each rule to its quote, page and date", () => {
    const f = interpretPolicy(retailerSchema.parse(fx.retailer));
    expect(f.outcome).toBe("FOUND");
    expect(f.evidence[0]).toMatchObject({ quote: "You have 21 days to return most items.", readOn: "2026-12-05", confidence: "confirmed" });
    expect(f.evidence[1]).toMatchObject({ claim: "Price adjustment", readOn: "2026-12-06" });
  });

  it("says so when the plan returns only a name", () => {
    expect(interpretPolicy(retailerSchema.parse({ id: "x_us", name: "X" })).outcome).toBe("PARTIAL");
  });
});

describe("which notices are shown in full", () => {
  const m = (title: string, match: string) => ({ ...findMatches(fx.recallConfirmed)[0]!, title, match });
  it("keeps weaker matches out of the way once one is firm, but not before", () => {
    const list = [m("a", "strong"), m("b", "possible"), m("c", "possible")];
    expect(mainNotices("CONFIRMED", list).map((x) => x.title)).toEqual(["a"]);
    expect(mainNotices("POSSIBLE", list.slice(1)).map((x) => x.title)).toEqual(["b", "c"]);
    expect(mainNotices("CONFIRMED", list.slice(1)).map((x) => x.title)).toEqual(["b"]);
  });
});
