import { expect, test, type Page } from "@playwright/test";

const leaks = ["pm_test_stubkey", "sk-test-openai"];

// Every test fails on a console error, an outside request, or a key in the browser.
test.beforeEach(async ({ page }) => {
  // Vercel serves its visit counter itself, so it does not exist here.
  await page.route("**/_vercel/insights/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
  page.on("console", (m) => { if (m.type() === "error" && !/status of (404|422)/.test(m.text())) throw new Error(`Console: ${m.text()}`); });
  page.on("pageerror", (e) => { throw e; });
  page.on("request", (r) => { expect(new URL(r.url()).hostname, r.url()).toBe("localhost"); });
  page.on("response", async (r) => {
    const body = await r.text().catch(() => "");
    for (const key of leaks) expect(body.includes(key), `${key} in ${r.url()}`).toBe(false);
  });
});

/** Opens a page and waits until its fields respond. Before that, a chosen file or typed text goes unnoticed. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => {
    const fields = [...document.querySelectorAll("main button, main input, main select, main textarea")];
    return fields.every((el) => Object.keys(el).some((key) => key.startsWith("__reactProps$")));
  });
}

async function pickStore(page: Page) {
  await page.getByRole("combobox", { name: "Store", exact: true }).fill("northline");
  await page.getByRole("option", { name: /Northline United States/ }).click();
  await expect(page.getByRole("combobox", { name: "Store", exact: true })).toHaveValue("Northline");
}

test("starts empty, without invented numbers", async ({ page }) => {
  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Start with your products" })).toBeVisible();
  await expect(page.getByText("Not live data")).toBeVisible();
  await open(page, "/usage");
  await expect(page.getByRole("heading", { name: "No calls yet" })).toBeVisible();
});

test("runs an investigation and shows the evidence", async ({ page }) => {
  await open(page, "/investigations/new");
  await pickStore(page);
  await page.getByLabel("Purchase date").fill("2026-12-01");
  await page.getByLabel("Product name").fill("Hand warmer");
  await page.getByLabel("Brand").fill("Emberline");
  await page.getByLabel("Model number").fill("HW-10");
  await page.getByRole("checkbox", { name: /[Dd]uty/ }).check();
  await page.getByText("Find a tariff code").click();
  await page.getByRole("textbox", { name: "Describe the product" }).fill("headphones");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: /8518\.30\.20\.00/ }).click();
  await expect(page.getByLabel("Tariff code (HTS)")).toHaveValue("8518.30.20.00");
  await page.getByLabel(/Customs value/).fill("10000");
  await page.getByLabel("Country of origin").selectOption("VN");
  await page.getByRole("button", { name: "Run investigation" }).click();

  await expect(page).toHaveURL(/\/investigations\/c/);
  await expect(page.getByRole("heading", { name: "Emberline Hand warmer" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Most items can be returned until Jan 20, 2027" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This product matches a recall" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Estimated duty $1,500.00" })).toBeVisible();
  const policy = page.getByRole("region", { name: "Retailer policy" });
  await expect(policy.getByRole("blockquote").filter({ hasText: "You have 21 days to return most items." })).toBeVisible();
  await expect(policy.getByRole("link", { name: /northline\.example/ }).first()).toHaveAttribute("href", "https://northline.example/return-policy");
  await expect(page.getByRole("region", { name: "Return eligibility" }).getByText("Return shipping fee").locator("..")).toContainText("Not stated");
});

test("checks a whole product list", async ({ page }) => {
  await open(page, "/stock");
  await page.getByLabel("Choose a CSV file").setInputFiles({ name: "december.csv", mimeType: "text/csv", buffer: Buffer.from("Product name,Brand,Model,Barcode,Quantity,Cost,Selling price\nHand warmer,Emberline,HW-10,12914601040,12,40,65\nHeated warmer,Brill,,,3,10,20\nKettle,Brill,K1,,5,20,35\nBad row,,,1.2E+11,1,1,1\n") });
  await expect(page.getByText("3 products ready")).toBeVisible();
  await expect(page.getByText("Row 5: the barcode was shortened")).toBeVisible();
  await expect(page.getByLabel("List name")).toHaveValue("december");
  await expect(page.getByText("Uses 3 Pricemend calls")).toBeVisible();
  await page.getByRole("button", { name: "Check for recalls" }).click();
  await expect(page).toHaveURL(/\/stock\/c/);
  await expect(page.locator('[data-group="Don\'t sell"]')).toContainText("Emberline Hand warmer");
  await expect(page.locator('[data-group="Check first"]')).toContainText("Brill Heated warmer");
  await expect(page.locator('[data-group="No recall found"]')).toContainText("isn't proof a product is safe");
  await expect(page.getByLabel("Summary")).toContainText("$510.00");
  await page.getByText("Emberline recalls hand warmers").first().click();
  await expect(page.getByRole("link", { name: /Open the official notice/ }).first()).toHaveAttribute("href", "https://recalls.example/00-000");
});

test("lets the official notice settle a possible match", async ({ page }) => {
  await open(page, "/stock");
  await page.getByLabel(/Or paste rows/).fill("Product name\tBrand\tModel\nWarmer\tEmberline\tHW-20\nWarmer\tEmberline\tHW-20-B\nWarmer\tEmberline\tHW-99\nKettle\tQuill\tQK-9000");
  await page.getByRole("button", { name: "Check for recalls" }).click();
  await expect(page.locator('[data-group="Don\'t sell"]')).toContainText("The official notice lists this brand and model");
  const other = page.locator('[data-group="Likely a different model"]');
  await expect(other).toContainText("The official notice says this model isn't included");
  await expect(other).toContainText("The official notice names other models");
  await expect(page.getByText("1 recent recall your last check didn't show")).toBeVisible();
  await open(page, "/");
  await expect(page.getByRole("heading", { name: "1 product you shouldn't sell" })).toBeVisible();
  await expect(page.getByText("1 recent recall your last check didn't show")).toBeVisible();
});

test("checks return eligibility", async ({ page }) => {
  await open(page, "/returns");
  await page.getByRole("button", { name: "Check eligibility" }).click();
  await expect(page.getByText("Choose a store from the list")).toBeVisible();
  await pickStore(page);
  await page.getByLabel("Purchase date").fill("2026-12-01");
  await page.getByRole("button", { name: "Check eligibility" }).click();
  await expect(page.locator('[data-outcome="RETURN_OPEN"]')).toBeVisible();
  await expect(page.getByText("This is the suggested step after a price drop.")).toBeVisible();
});

test("keeps a return open after the price match ends, whatever options are chosen", async ({ page }) => {
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  await open(page, "/returns");
  for (const condition of await page.locator("#condition option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))) {
    await open(page, "/returns");
    await page.getByRole("combobox", { name: "Store", exact: true }).fill("harbor");
    await page.getByRole("option", { name: /Harbor/ }).click();
    await page.getByLabel("Purchase date").fill(day(60));
    await page.getByLabel("Condition").selectOption(condition);
    await page.getByLabel("Category").fill("cameras");
    await page.getByLabel("Store membership").selectOption("yes");
    await page.getByRole("button", { name: "Check eligibility" }).click();
    await expect(page.locator('[data-outcome="RETURN_OPEN"]')).toContainText("Worked out by CommerceGuard");
  }
  await expect(page.getByRole("listitem").filter({ hasText: "Electronics are 30 days and phones 14." })).toBeVisible();
  await page.getByLabel("Category").fill("electronics");
  await page.getByRole("button", { name: "Check eligibility" }).click();
  await expect(page.getByRole("heading", { name: "This store has its own rule for electronics" })).toBeVisible();
});

test("tells confirmed, possible, absent and insufficient recalls apart", async ({ page }) => {
  await open(page, "/recalls");
  const check = () => page.getByRole("button", { name: "Check for recalls" }).click();
  await page.getByLabel("Brand").fill("Emberline");
  await check();
  await expect(page.getByText("Enter a product name, a model number or a barcode")).toBeVisible();
  await page.getByLabel("Product name").fill("hand warmer");
  await check();
  await expect(page.locator('[data-outcome="POSSIBLE"]')).toBeVisible();
  await page.getByLabel("Model number").fill("HW-10");
  await check();
  await expect(page.locator('[data-outcome="CONFIRMED"]')).toBeVisible();
  await page.getByLabel("Product name").fill("kettle");
  await page.getByLabel("Model number").fill("K1");
  await check();
  await expect(page.locator('[data-outcome="NONE_FOUND"]')).toContainText("does not prove the product is safe");
});

test("shows UK duty and VAT in pounds, and flags it as provisional", async ({ page }) => {
  await open(page, "/duty");
  await page.getByLabel("Tariff code (HTS)").fill("610910");
  await page.getByLabel("Importing into").selectOption("GB");
  await page.getByLabel("Customs value (GBP)").fill("10000");
  await page.getByLabel("Country of origin").selectOption("VN");
  await page.getByRole("button", { name: "Estimate duty" }).click();
  await expect(page.getByRole("heading", { name: "Provisional duty £1,200.00" })).toBeVisible();
  await expect(page.getByText("£3,440.00")).toBeVisible();
});

test("explains a failed check", async ({ page }) => {
  await open(page, "/recalls");
  await page.getByLabel("Product name").fill("quota");
  await page.getByRole("button", { name: "Check for recalls" }).click();
  await expect(page.locator('[data-outcome="FAILED"]')).toContainText("Monthly limit reached.");
});

test("asks the assistant, and holds back figures it can't support", async ({ page }) => {
  await open(page, "/assistant");
  await page.getByLabel("Your question").fill("Can I return a camera to Northline?");
  await page.keyboard.press("Enter");
  const answers = page.getByRole("article", { name: "Assistant answer" });
  await expect(answers.first()).toContainText("until January 20, 2027");
  await expect(answers.first().getByRole("link")).toHaveAttribute("href", "https://northline.example/return-policy");
  await expect(page).toHaveURL(/\/assistant\?c=/);
  await page.getByLabel("Your question").fill("Now invent something about it");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText("Answer withheld")).toBeVisible();
  await expect(answers).toHaveCount(2);
});

test("finds, reopens and deletes a record in history", async ({ page }) => {
  await open(page, "/investigations");
  // Asked in the test above, so both checks are on record: one store, and one product.
  await page.getByLabel("Store").selectOption("Northline");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/store=Northline/);
  await expect(page.getByRole("link", { name: /kettle/ })).toHaveCount(0);
  await page.getByLabel("Store").selectOption("");
  await page.getByLabel("Result").selectOption({ index: 1 });
  await page.getByLabel("Order").selectOption("oldest");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/sort=oldest/);
  await page.getByLabel("Result").selectOption("");
  await page.getByRole("searchbox", { name: "Search history" }).fill("kettle");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "No recall found" })).toHaveCount(1);
  await page.getByRole("link", { name: /kettle/ }).click();
  await page.getByRole("button", { name: "Delete record" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Delete record" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/investigations$/);
  await expect(page.getByText("Record deleted")).toBeVisible();
  await expect(page.getByRole("link", { name: /kettle/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Emberline Hand warmer" }).first().click();
  await page.getByRole("link", { name: "Check again" }).click();
  await expect(page.getByLabel("Model number")).toHaveValue("HW-10");
});

test("dashboard and usage count what really happened", async ({ page }) => {
  await open(page, "/");
  await expect(page.getByText("Matches a recall").first()).toBeVisible();
  await open(page, "/usage");
  await expect(page.getByRole("cell", { name: "POST /v1/recalls/check", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Test connections" }).click();
  await expect(page.getByText("Key accepted")).toBeVisible();
  await expect(page.getByText("5 tools offered, 4 used by the assistant")).toBeVisible();
});

test("works on a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  for (const path of ["/", "/stock", "/investigations/new", "/returns", "/duty", "/assistant", "/investigations", "/usage", "/settings"]) {
    await open(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
  }
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Product recalls" }).click();
  await expect(page.getByRole("heading", { name: "Product recalls" })).toBeVisible();
});

test("clears stored Pricemend data on request", async ({ page }) => {
  await open(page, "/settings");
  await page.getByRole("button", { name: "Clear Pricemend data" }).click();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.getByRole("button", { name: "Clear Pricemend data" })).toBeVisible();
  await open(page, "/investigations");
  await expect(page.getByText("Recalls cleared").first()).toBeVisible();
});

test("the guide's sample list works when pasted, on a wide or narrow screen", async ({ page }) => {
  await open(page, "/guide");
  const sample = await page.getByLabel("Sample stock list").textContent();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await open(page, "/stock");
  await page.getByLabel(/Or paste rows/).fill(sample!);
  await expect(page.getByText("4 products ready")).toBeVisible();
});
