import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

config({ path: [".env.test.local"], quiet: true });

const database = process.env.TEST_DATABASE_URL;
if (!database) throw new Error("Set TEST_DATABASE_URL to a migrated test database. Its data is deleted.");

export const E2E_PASSWORD = "e2e-password-123";
const STUB = "http://127.0.0.1:4010";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [
    { name: "sign-in", testMatch: /sign-in\.setup\.ts/, use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL } },
    { name: "app", dependencies: ["sign-in"], testMatch: /.*\.spec\.ts/, use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL, storageState: "test-results/session.json" } },
  ],
  webServer: [
    { command: "npx tsx tests/stub/server.ts", url: `${STUB}/v1/tariff/status`, env: { STUB_PORT: "4010" }, reuseExistingServer: false },
    {
      command: "npx next start -p 3100",
      url: "http://localhost:3100/api/live",
      reuseExistingServer: false,
      env: {
        DATABASE_URL: database,
        PRICEMEND_BASE_URL: STUB,
        CPSC_BASE_URL: STUB,
        PRICEMEND_MCP_URL: `${STUB}/mcp`,
        PRICEMEND_API_KEY: "pm_test_stubkey",
        OPENAI_API_KEY: "sk-test-openai",
        OPENAI_BASE_URL: `${STUB}/openai/v1`,
        APP_PASSWORD: E2E_PASSWORD,
        SESSION_SECRET: "e2e-session-secret-e2e-session-secret",
        CRON_SECRET: "e2e-cron-secret-123",
        OWNER_EMAIL: "e2e@example.com",
      },
    },
  ],
});
