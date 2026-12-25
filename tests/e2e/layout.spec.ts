import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const WIDTHS = [320, 360, 375, 390, 414, 430, 600, 768, 820, 1024, 1280, 1366, 1440, 1536, 1600, 1920, 2560];
const THEMES = ["light", "dark"] as const;
const routes: string[] = ["/", "/investigations/new", "/investigations", "/products", "/stock", "/returns", "/recalls", "/duty", "/retailers", "/assistant", "/usage", "/settings", "/guide", "/sign-in", "/nothing-here"];

test.beforeAll(async ({ browser }) => {
  // Real records for the result pages, made through the app's own API against the stub.
  const context = await browser.newContext({ storageState: "test-results/session.json", baseURL: "http://localhost:3100" });
  const post = async (path: string, data: unknown) => {
    const r = await context.request.post(path, { data, headers: { Origin: "http://localhost:3100" } });
    expect(r.ok(), `${path} ${r.status()} ${await r.text()}`).toBe(true);
    return r.json();
  };
  const report = await post("/api/investigations", {
    idempotencyKey: crypto.randomUUID(),
    checks: ["ELIGIBILITY", "RECALL", "DUTY", "POLICY"],
    input: { retailerId: "northline_us", retailerName: "Northline", purchaseDate: "2026-12-01", productName: "Hand warmer with a deliberately long name that has to wrap on small screens", brand: "Emberline", model: "HW-10", htsCode: "8518.30.20.00", customsValue: 10000, origin: "VN" },
  });
  const list = await post("/api/stock", { idempotencyKey: crypto.randomUUID(), name: "December stock for the Karachi warehouse and both shop floors, second count", currency: "USD", rows: [{ name: "Hand warmer", brand: "Emberline", model: "HW-10", quantity: 12, unitCost: 40, unitPrice: 65 }, { name: "Heated warmer", brand: "Brill", quantity: 3 }] });
  // Real questions and records run long, and that is what used to push the page sideways.
  const chat = await post("/api/assistant", { message: "I'm a paid Northline Plus member and I bought a camera online on December 1, 2026. Can I still return it, and what would it cost me? https://northline.example/help-topics/return-exchange-policy/for-paid-members-with-a-long-address" });
  const recall = await post("/api/assistant", { message: "Is the Emberline rechargeable hand warmer model HW-10 recalled, and what should I do with the ones I still have in stock?" });
  routes.push(`/stock/${list.id}`, `/investigations/${report.id}`, `/investigations/new?from=${report.id}`, `/assistant?c=${chat.conversationId}`, `/assistant?c=${recall.conversationId}`);
  await context.close();
});

/** Anything wider than the window, or text cut off without a way to reach it. */
const layoutProblems = (page: Page) => page.evaluate(() => {
  const wide = document.documentElement.scrollWidth > window.innerWidth ? [`page is ${document.documentElement.scrollWidth}px wide`] : [];
  const scrolls = (el: Element | null): boolean => !!el && el !== document.documentElement && (["auto", "scroll"].includes(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
  for (const el of document.querySelectorAll<HTMLElement>("body *")) {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (!box.width || !box.height || style.visibility === "hidden" || el.closest(".sr-only, svg, [aria-hidden=true]")) continue;
    const name = `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 40)}"`;
    if (box.right > window.innerWidth + 1 && !scrolls(el)) wide.push(`${name} ends at ${Math.round(box.right)}`);
    if (el.tagName !== "INPUT" && ["hidden", "clip"].includes(style.overflowX) && style.textOverflow !== "ellipsis" && el.scrollWidth > el.clientWidth + 1 && box.width > 2) wide.push(`${name} is cut off`);
  }
  return wide.slice(0, 5);
});

for (const theme of THEMES) {
  test(`every page fits at ${WIDTHS.length} widths, ${theme}`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.addInitScript((t) => localStorage.setItem("cg-theme", t), theme);
    const problems: string[] = [];
    for (const path of routes) {
      await page.goto(path);
      expect(await page.locator("html").getAttribute("data-theme"), path).toBe(theme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width < 700 ? 800 : 900 });
        await expect(page.getByRole("heading", { level: 1 }), `${path} ${width}`).toBeVisible();
        for (const p of await layoutProblems(page)) problems.push(`${path.replace(/c[a-z0-9]{20,}/, "ID")} at ${width}: ${p}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test(`accessibility rules pass on every page, ${theme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript((t) => localStorage.setItem("cg-theme", t), theme);
    const problems: string[] = [];
    for (const width of [390, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of routes) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.evaluate(AXE);
        const found = await page.evaluate(async () => {
          const axe = (window as unknown as { axe: { run: (o: unknown) => Promise<{ violations: { id: string; nodes: { target: unknown[]; failureSummary?: string }[] }[] }> } }).axe;
          const { violations } = await axe.run({ runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
          return violations.flatMap((v) => v.nodes.slice(0, 2).map((n) => `${v.id}: ${n.target.join(" ")} ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 160)}`));
        });
        problems.push(...found.map((f) => `${path.replace(/c[a-z0-9]{20,}/, "ID")} at ${width}: ${f}`));
      }
    }
    expect(problems).toEqual([]);
  });
}

test("light is the default, and a choice survives a reload without a flash", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/settings");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  const pick = (name: string) => page.getByRole("main").getByRole("radio", { name }).check();
  await page.waitForLoadState("networkidle");
  await pick("System");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-theme", "light");
  await pick("Dark");
  await expect(html).toHaveAttribute("data-theme", "dark");
  // Recorded when the body first exists, which is before anything is painted.
  await page.addInitScript(() => {
    new MutationObserver((_, o) => { if (document.body) { sessionStorage.setItem("first", document.documentElement.dataset.theme ?? "none"); o.disconnect(); } }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => sessionStorage.getItem("first"))).toBe("dark");
});

test("the menu collapses, stays collapsed, and works by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /Skip to/ })).toBeFocused();
  const menu = page.getByRole("navigation", { name: "Main" });
  const wide = (await menu.boundingBox())!.width;
  await page.getByRole("button", { name: /Collapse/ }).click();
  await expect.poll(async () => (await menu.boundingBox())!.width).toBeLessThan(wide / 2);
  await page.reload();
  expect((await menu.boundingBox())!.width).toBeLessThan(wide / 2);
  await menu.getByRole("link", { name: "Product recalls" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Product recalls" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Product recalls" })).toHaveAttribute("aria-current", "page");
});

test("the phone menu opens, traps focus and closes with Escape", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const button = page.getByRole("button", { name: "Open menu" });
  await button.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await layoutProblems(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(button).toBeFocused();
});

test("progress comes from the server, one line per check", async ({ page }) => {
  await page.goto("/");
  const lines = await page.evaluate(async () => {
    const r = await fetch("/api/investigations", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" }, body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), checks: ["RECALL", "DUTY"], input: { productName: "kettle" } }) });
    return (await r.text()).trim().split("\n").map((l) => JSON.parse(l));
  });
  const events = lines.filter((l) => l.event).map((l) => l.event.state ? `${l.event.check} ${l.event.state}` : l.event.type);
  expect(events[0]).toBe("accepted");
  expect(events).toContain("RECALL asking");
  expect(events).toContain("RECALL SUCCEEDED");
  expect(events).toContain("DUTY INSUFFICIENT_INPUT");
  expect(events.at(-1)).toBe("saving");
  expect(lines.at(-1).result.id).toBeTruthy();
});

test("saved products can be searched and checked again", async ({ page }) => {
  await page.goto("/products");
  await page.getByRole("searchbox").fill("HW-10");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=HW-10/);
  await page.getByRole("link", { name: /Check again/ }).first().click();
  await expect(page.getByLabel("Model number")).toHaveValue("HW-10");
});
