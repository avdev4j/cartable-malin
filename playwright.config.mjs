// End-to-end tests: a local Worker (wrangler dev, empty D1 database at each start), in Chromium (Android, computer)
// and in WebKit, Safari's engine, in iPhone format. One engine only: npx playwright test --project=chromium (or safari).
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PW_PORT) || 8788; // PW_PORT: run several parts of the tests at the same time (--shard)
export default defineConfig({
  testDir: "tests",
  timeout: 60000,
  workers: 1, // a single local database: the tests run one after the other
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "fr-FR", // the app follows the device's language: the tests expect the French texts
    trace: "off",
  },
  projects: [
    { name: "chromium", use: { ...devices["Pixel 7"], launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {} } },
    {
      name: "safari",
      use: { ...devices["iPhone 14"] },
      // Passkeys: the tests' virtual authenticator only exists in Chromium.
      // Quotas: only API calls, the browser engine makes no difference.
      testIgnore: ["passkey.spec.mjs", "quotas.spec.mjs"],
    },
  ],
  webServer: [
    {
      command: `rm -rf .wrangler/e2e-${PORT} && npx wrangler dev --port ${PORT} --persist-to .wrangler/e2e-${PORT} --inspector-port ${PORT + 1000} --var SIGNUP_LIMIT:200 --var WORD_LIMIT:40 --var SUPERADMIN_EMAIL:admin-test@example.com --var ALLOW_ADMIN_SIGNUP:1`,
      url: `http://localhost:${PORT}/`,
      reuseExistingServer: false,
      timeout: 60000,
    },
    // The measuring bench (bench/), for tests/quotas.spec.mjs: the same app, counting the rows read and written in D1.
    {
      command: `rm -rf .wrangler/bench-${PORT} && npx wrangler dev -c bench/wrangler.jsonc --port ${PORT + 2000} --persist-to .wrangler/bench-${PORT} --inspector-port ${PORT + 3000}`,
      url: `http://localhost:${PORT + 2000}/`,
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
