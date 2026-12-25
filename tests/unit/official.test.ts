import { describe, expect, it } from "vitest";
import { canJudge, readNotice } from "@/server/interpret/official";

const read = (description: string, model: string, brand = "Frigidaire", title = "") => readNotice({ title, description, products: [] }, model, brand).status;

describe("official notices", () => {
  // Phrasing taken from recalls 25-395, 25-136 and 25-320.
  const table = 'Model Number Serial Number EFMIS129 Between A2001 to A2308 - if model number is "EFMIS129-B" or "EFMIS129-C", it is not included in this recall. EFMIS137 Between A2001 to A2312';
  it("tells a listed model from one the same line leaves out", () => {
    expect(read(table, "EFMIS129")).toBe("LISTED");
    expect(read(table, "efmis129b")).toBe("EXCLUDED");
    expect(read(table, "EFMIS129-C")).toBe("EXCLUDED");
    expect(read(table, "EFMIS137")).toBe("LISTED");
    expect(read(table, "EFMIS12")).toBe("NOT_LISTED");
    expect(read(table, "EFMIS129-D")).toBe("NOT_LISTED");
  });
  it("finds models in run-on tables, with or without spaces in them", () => {
    expect(read("Model/SKU # Description Date Codes 34143 LATITUDE 90 ROLLER 07/2021 - 12/2023 27019", "34143")).toBe("LISTED");
    expect(read("Frigidaire Model Numbers GHWQ085WD1 GHWQ105WD1 LBG Products Model Number QB-8K CO Mr. Cool", "QB-8K CO")).toBe("LISTED");
  });
  it("reads other ways of leaving a model out", () => {
    expect(read("This recall involves all heaters except models AB-100 and AB-200. Model AB-300 is included.", "AB-200")).toBe("EXCLUDED");
    expect(read("This recall involves all heaters except models AB-100 and AB-200. Model AB-300 is included.", "AB-300")).toBe("LISTED");
    expect(read("Models AB-100 and AB-200 are not affected.", "AB-100")).toBe("EXCLUDED");
    expect(read("The recall covers AB-100. It does not include AB-200.", "AB-100")).toBe("LISTED");
  });
  it("never calls a model excluded when the notice also lists it", () => {
    expect(read("This recall involves AB-100. If AB-100 has a green dot, it is not included.", "AB-100")).toBe("LISTED");
  });
  it("says a notice names other models only when it really lists models", () => {
    expect(read("Model numbers KCM511 and KCM1111 are on the base.", "KSM150PS")).toBe("OTHER_MODELS");
    expect(read("Model numbers begin with KCM511 or KSM.", "KSM150PS")).toBe("NOT_LISTED");
    expect(read("This recall involves all models of 5200 series containers. Model 015856", "KSM150PS")).toBe("NOT_LISTED");
    expect(read("The model number is on the label. Sold in 2023 for $1299.", "KSM150PS")).toBe("NOT_LISTED");
    expect(read("The model number and the year 2023 are on the label.", "KSM150PS")).toBe("NOT_LISTED");
  });
  it("needs the brand as a whole word", () => {
    expect(readNotice({ title: "Midea Recalls", description: "Sold as Frigidaire. GHWQ085WD1", products: [] }, "GHWQ085WD1", "Frigidaire").brand).toBe(true);
    expect(readNotice({ title: "Midea Recalls", description: "GHWQ085WD1", products: [] }, "GHWQ085WD1", "Fri").brand).toBe(false);
  });
  it("doesn't judge short models, or mistake a quantity for one", () => {
    expect([canJudge("5200"), canJudge("K1"), canJudge("Kettle"), canJudge(null), canJudge("K-MINI2"), canJudge("34143")]).toEqual([false, false, false, false, true, true]);
    expect(read("About 34,143 units", "34143")).toBe("NOT_LISTED");
  });
});
