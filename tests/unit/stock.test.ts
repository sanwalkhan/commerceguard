import { describe, expect, it } from "vitest";
import { MAX_ROWS, parseTable, readStock, stockValue, TEMPLATE } from "@/lib/stock";
import { namesOtherBrand, readBatch, stockFinding } from "@/server/interpret/stock";
import * as fx from "../fixtures/pricemend";

describe("reading a product list", () => {
  it("handles quotes, line endings, tabs, semicolons and a byte order mark", () => {
    expect(parseTable('\uFEFFName,Brand\r\n"Lamp, ""large""\nblue",Acme\r\n\r\n')).toEqual([["Name", "Brand"], ['Lamp, "large"\nblue', "Acme"]]);
    expect(parseTable("Name\tQty\nLamp\t2")).toEqual([["Name", "Qty"], ["Lamp", "2"]]);
    expect(parseTable("Name;Cost\nLamp;2,50")).toEqual([["Name", "Cost"], ["Lamp", "2,50"]]);
  });

  it("finds columns by common names, in any order", () => {
    const { rows, problems } = readStock("QTY,Selling Price,Item Name,Cost Price,UPC\n3,$19.99,Lamp,\"1,250.50\",4006381333931\n");
    expect(problems).toEqual([]);
    expect(rows).toEqual([{ quantity: 3, unitPrice: 19.99, name: "Lamp", unitCost: 1250.5, upc: "4006381333931" }]);
  });

  it("restores a lost leading zero, and refuses a barcode a spreadsheet has shortened", () => {
    const { rows, problems, notes } = readStock("Name,Barcode\nWarmer,12914601040\nLamp,1.2914E+10\n");
    expect(rows.map((r) => r.upc)).toEqual(["012914601040"]);
    expect(notes[0]).toMatch(/leading zero/);
    expect(problems[0]).toMatch(/Row 3: the barcode was shortened/);
  });

  it("keeps good rows when others are wrong, and says which", () => {
    const { rows, problems } = readStock("Name,Quantity\nLamp,2\nChair,-1\nDesk,1.5\n");
    expect(rows).toHaveLength(1);
    expect(problems.map((p) => p.slice(0, 5))).toEqual(["Row 3", "Row 4"]);
  });

  it("explains an empty, headless, bare or oversized list", () => {
    expect(readStock("").problems[0]).toMatch(/empty/);
    expect(readStock("Lamp,2\nChair,3").problems[0]).toMatch(/column names/);
    expect(readStock(TEMPLATE).problems[0]).toMatch(/no products/);
    const big = readStock(`Name\n${"Lamp\n".repeat(MAX_ROWS + 5)}`);
    expect(big.rows).toHaveLength(MAX_ROWS);
    expect(big.problems[0]).toMatch(/first 100 of 105/);
  });

  it("adds up money exactly and says what it left out", () => {
    expect(stockValue([{ quantity: 3, unitCost: 0.1 }, { quantity: 1, unitCost: 0.2 }, { quantity: null, unitCost: 5 }])).toEqual({ value: 0.5, missing: 1 });
  });
});

describe("matching a batch answer to products", () => {
  const { recallConfirmed: bad, recallNone: none } = fx;
  const outcomes = (r: unknown, n: number) => readBatch(r, n)?.map((x) => stockFinding(x).outcome);

  it("reads the shapes a batch could plausibly take", () => {
    for (const shape of [[none, bad], { results: [none, bad] }, { count: 2, items: [{ result: none }, { result: bad }] }]) expect(outcomes(shape, 2)).toEqual(["NONE_FOUND", "CONFIRMED"]);
  });
  it("follows index numbers when they are given, from 0 or 1", () => {
    expect(outcomes({ results: [{ index: 1, ...bad }, { index: 0, ...none }] }, 2)).toEqual(["NONE_FOUND", "CONFIRMED"]);
    expect(outcomes({ results: [{ index: 2, ...bad }, { index: 1, ...none }] }, 2)).toEqual(["NONE_FOUND", "CONFIRMED"]);
  });
  it("refuses an answer it cannot line up", () => {
    expect(readBatch({ results: [bad] }, 2)).toBeNull();
    expect(readBatch({ results: [{ index: 0, ...bad }, { index: 0, ...none }] }, 2)).toBeNull();
    expect(readBatch({ ok: true }, 1)).toBeNull();
  });
  it("marks one unreadable result as failed, not as clear", () => {
    expect(outcomes({ results: [{ error: "x" }, bad] }, 2)).toEqual(["FAILED", "CONFIRMED"]);
  });
});

describe("choosing what to show for a product", () => {
  const notice = (title: string, reasons: string[] = [], firms: string[] = []) => ({ title, recall_date: "2025-05-08", source: "cpsc", confidence: "possible", reasons, firms });
  const answer = (...recalls: object[]) => stockFinding({ recalled: true, best_match: "possible", resale: { verdict: "verify" }, recalls }, "EB-100");
  const other = (brand: string | null, ...recalls: object[]) => {
    const f = answer(...recalls);
    return namesOtherBrand(brand, [f.match!, ...f.others]);
  };

  it("keeps every notice, since the right one can come second", () => {
    const f = answer(notice("Coldbox Expands Recall of Coolers"), notice("Coldbox Recalls Coolers"));
    expect(f.match?.title).toBe("Coldbox Expands Recall of Coolers");
    expect(f.others.map((o) => o.title)).toEqual(["Coldbox Recalls Coolers"]);
  });
  it("puts a notice that lists the exact model above one that only shares words", () => {
    const f = answer(notice("Brill Recalls Window Coolers", ["Product words match: window."]), notice("Maker Recalls Window Coolers", ["The notice lists model EB100, but the brand was not confirmed."]));
    expect(f).toMatchObject({ outcome: "POSSIBLE", modelListed: true, match: { title: "Maker Recalls Window Coolers" } });
    expect(answer(notice("Brill Recalls Window Coolers", ["Product words match: window."])).modelListed).toBe(false);
  });
  it("trusts Pricemend's own model signal as well as its wording", () => {
    expect(answer({ ...notice("Maker Recalls Window Coolers"), matched: { model: "EB100" } }).modelListed).toBe(true);
    expect(answer({ ...notice("Maker Recalls Window Coolers"), matched: { brand: true, product_words: ["window"] } }).modelListed).toBe(false);
  });
  it("is not fooled by a number in the product's name, or by a near miss", () => {
    const lists = (m: string) => answer(notice("Maker Recalls Alarms", [`The notice lists model ${m}, but the brand was not confirmed.`])).modelListed;
    expect(lists("10000")).toBe(false);
    expect(lists("EB100B")).toBe(false);
    expect(lists("eb 100".replace(" ", ""))).toBe(true);
  });
  it("marks a match weaker only when no notice names the brand", () => {
    expect(other("Emberline", notice("Brill Recalls Coffee Makers"))).toBe(true);
    expect(other("Emberline", notice("Brill Recalls Coffee Makers"), notice("Emberline Recalls Kettles"))).toBe(false);
    expect(other("Emberline", notice("Coffee Makers Recalled", [], ["Emberline Inc."]))).toBe(false);
    expect(other("Emberline", notice("Coffee Makers Recalled", ["The brand matches."]))).toBe(false);
    expect(other("Ember", notice("Emberline Recalls Kettles"))).toBe(true);
    expect(other(null, notice("Brill Recalls Coffee Makers"))).toBe(false);
  });
});
