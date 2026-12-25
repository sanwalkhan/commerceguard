import { expect, test } from "@playwright/test";
import { E2E_PASSWORD } from "../../playwright.config";

test("sign-in protects pages, the API and the cron job", async ({ page, request }) => {
  expect((await request.post("/api/investigations", { data: {} })).status()).toBe(401);
  expect((await request.get("/api/cron/purge")).status()).toBe(401);
  expect((await request.get("/api/cron/purge", { headers: { Authorization: "Bearer e2e-cron-secret-123" } })).status()).toBe(200);

  await page.goto("/guide");
  await expect(page.getByRole("heading", { name: "Try it in five minutes" })).toBeVisible();
  await page.getByRole("link", { name: "Open the app" }).click();
  await expect(page).toHaveURL(/\/sign-in/);

  await page.goto("/recalls");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Frecalls/);
  await page.waitForFunction(() => Object.keys(document.querySelector("form input")!).some((key) => key.startsWith("__reactProps$")));
  const password = page.getByLabel("Password", { exact: true });
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await password.fill("wrong");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();
  await password.fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Product recalls" })).toBeVisible();
  await page.context().storageState({ path: "test-results/session.json" });

  // Signing out ends the session itself, so a copied cookie is useless.
  const other = await page.context().browser()!.newContext();
  const signedIn = await other.request.post("/api/auth/sign-in", { data: { password: E2E_PASSWORD } });
  expect(signedIn.ok()).toBe(true);
  const copied = (await other.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  await other.request.post("/api/auth/sign-out");
  expect((await request.post("/api/health", { headers: { Cookie: copied } })).status()).toBe(401);
  await other.close();
});
