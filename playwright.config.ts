import { defineConfig, devices } from "@playwright/test";

// Clerk keys and the Convex URL come from .env.local (never committed).
try {
  process.loadEnvFile(".env.local");
} catch {
  // CI passes them as real environment variables instead.
}

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // The screenshot script only runs on demand (npm run screenshots).
  testIgnore: process.env.SCREENSHOTS ? [] : ["**/screenshots.spec.ts"],
  // The suite tells one story (list, borrow, approve, return, moderate) on a
  // shared backend, so it runs in order on one worker.
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
