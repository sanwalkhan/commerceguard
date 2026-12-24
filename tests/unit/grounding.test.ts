import { describe, expect, it } from "vitest";
import { collectSources, contradictions, extractDates, unsupportedFigures } from "@/server/assistant/grounding";
import * as fx from "../fixtures/pricemend";

const evidence = [fx.eligibility, fx.dutyUS];

describe("figure check", () => {
  it.each([
    "You can return it until January 20, 2027.",
    "The last day is 20 January 2027, or 2027-01-20.",
    "Act by Jan 20.",
    "A 12% restocking fee applies, and you have 27 days left.",
    "Total duty is $1,500.00, or $1,547.14 with fees.",
    "The standard window is twenty-one days or so.",
    "Northline accepts returns with a receipt.",
  ])("accepts: %s", (text) => expect(unsupportedFigures(text, evidence)).toEqual([]));

  it.each([
    ["You have until January 21, 2027.", ["2027-01-21"]],
    ["Act by January 20, 2028.", ["2028-01-20"]],
    ["There is a 15% fee.", ["15%"]],
    ["You have 90 days.", ["90 days"]],
    ["The 30-day window applies.", ["30-day"]],
    ["You have thirty days.", ["thirty days"]],
    ["The fee is $45.", ["$45"]],
    // Each number is in the data, but as part of a date or as another kind of figure.
    ["You have 20 days.", ["20 days"]],
    ["There is a 10% fee.", ["10%"]],
    ["The fee is $12.", ["$12"]],
    ["You have 5 days left.", ["5 days"]],
    ["Return shipping costs $1.", ["$1"]],
    ["Use code 9999.99.99.99.", ["9999.99.99.99"]],
  ])("catches: %s", (text, bad) => {
    // 15 is in the duty fixture, so the fee case is checked against the policy alone.
    expect(unsupportedFigures(text, [evidence[0]!])).toEqual(bad);
  });

  it("does not take the user's own claim as evidence", () => {
    expect(unsupportedFigures("Yes, 45 days on your $300 camera.", [fx.eligibility], "I have 45 days on a $300 camera, right?")).toEqual(["45 days"]);
  });

  it("catches wrong statements that hold no figure", () => {
    const say = (text: string, recall: Parameters<typeof contradictions>[1], data: object = fx.eligibility) => contradictions(text, recall, [data]).length;
    expect(say("No recall was found, so it is safe to sell.", "none_found")).toBe(1);
    expect(say("No recall was found. That does not prove it is safe.", "none_found")).toBe(0);
    expect(say("There is no recall on this.", "confirmed")).toBe(1);
    expect(say("This matches a recall. Do not sell it.", "confirmed")).toBe(0);
    expect(say("This product has been recalled.", "possible")).toBe(1);
    expect(say("This may match a recall. Check the label.", "possible")).toBe(0);
    expect(say("There is no restocking fee and return shipping is free.", "not_applicable")).toBe(2);
  });

  it("reads several date styles", () => {
    expect(extractDates("Sept. 3rd, 2026; 3 September; 2026-09-03T10:00Z").sort()).toEqual(["--09-03", "2026-09-03", "2026-09-03"]);
  });
});

describe("sources", () => {
  it("collects links with their date, confidence and quote", () => {
    const sources = collectSources([fx.retailer]);
    expect(sources[0]).toEqual({ url: "https://northline.example/return-policy", confidence: "confirmed", readOn: "2026-12-05", quote: "You have 21 days to return most items." });
    expect(sources[1]).toMatchObject({ url: "https://northline.example/price-match", readOn: "2026-12-06" });
  });
  it("ignores unsafe links", () => expect(collectSources({ url: "javascript:alert(1)" })).toEqual([]));
});
