// Tests de bout en bout : un Worker local (wrangler dev, base D1 vide à chaque lancement), dans Chromium (Android, ordinateur)
// et dans WebKit, le moteur de Safari, au format iPhone. Un seul moteur : npx playwright test --project=chromium (ou safari).
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PW_PORT) || 8788; // PW_PORT : lancer plusieurs parties des tests en même temps (--shard)
export default defineConfig({
  testDir: "tests",
  timeout: 60000,
  workers: 1, // une seule base locale : les tests passent l'un après l'autre
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "fr-FR", // l'app suit la langue de l'appareil : les tests sont écrits en français
    trace: "off",
  },
  projects: [
    { name: "chromium", use: { ...devices["Pixel 7"], launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {} } },
    {
      name: "safari",
      use: { ...devices["iPhone 14"] },
      // Passkeys : l'authentificateur virtuel des tests n'existe que dans Chromium.
      // Quotas : seulement des appels à l'API, le moteur du navigateur n'y change rien.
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
    // Le banc de mesure (bench/), pour tests/quotas.spec.mjs : la même app, qui compte les lignes lues et écrites dans D1.
    {
      command: `rm -rf .wrangler/bench-${PORT} && npx wrangler dev -c bench/wrangler.jsonc --port ${PORT + 2000} --persist-to .wrangler/bench-${PORT} --inspector-port ${PORT + 3000}`,
      url: `http://localhost:${PORT + 2000}/`,
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
