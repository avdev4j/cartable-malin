// Tests de bout en bout : un Worker local (wrangler dev, base D1 vide à chaque lancement) et Chromium.
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PW_PORT) || 8788; // PW_PORT : lancer plusieurs parties des tests en même temps (--shard)
export default defineConfig({
  testDir: "tests",
  timeout: 60000,
  workers: 1, // une seule base locale : les tests passent l'un après l'autre
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Pixel 7"],
    locale: "fr-FR", // l'app suit la langue de l'appareil : les tests sont écrits en français
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: `rm -rf .wrangler/e2e-${PORT} && npx wrangler dev --port ${PORT} --persist-to .wrangler/e2e-${PORT} --inspector-port ${PORT + 1000} --var SIGNUP_LIMIT:200 --var WORD_LIMIT:40 --var SUPERADMIN_EMAIL:admin-test@example.com --var ALLOW_ADMIN_SIGNUP:1`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
    timeout: 60000,
  },
});
