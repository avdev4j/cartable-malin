import { test, expect } from "@playwright/test";
import { signup, trackErrors, PASSWORD } from "./helpers.mjs";

test("ajouter une passkey puis se connecter avec", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "authentificateur virtuel Chrome");
  const errors = trackErrors(page);
  // Authentificateur virtuel (comme l'empreinte d'un téléphone).
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  const { email } = await signup(page);
  await page.goto("/#/account");
  await page.fill('input[aria-label="Nom de la passkey"]', "Téléphone de test");
  // Sans le bon mot de passe, pas de passkey.
  expect((await page.request.post("/api/account/passkeys/options", { data: { password: "mauvais-mdp" } })).status()).toBe(403);
  await page.fill('#account-body input[aria-label="Mot de passe actuel"][placeholder]', PASSWORD);
  await page.click("text=Ajouter sur cet appareil");
  await expect(page.locator("#account-body")).toContainText("Téléphone de test");

  await page.click("#logout-btn");
  await expect(page.locator("#auth-passkey")).toBeVisible();
  await page.click("#auth-passkey");
  await expect(page.locator("#screen-dashboard")).toBeVisible();
  await expect(page.locator("#me-email")).toContainText(email);
  expect(errors).toEqual([]);
});

test("une passkey sans vérification de l'utilisateur (clé sans code) est refusée", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "authentificateur virtuel Chrome");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "usb", hasResidentKey: true, hasUserVerification: false, automaticPresenceSimulation: true,
  } });
  await signup(page);
  await page.goto("/#/account");
  await page.fill('input[aria-label="Nom de la passkey"]', "Clé sans code");
  await page.fill('#account-body input[aria-label="Mot de passe actuel"][placeholder]', PASSWORD);
  await page.click("text=Ajouter sur cet appareil");
  await page.waitForTimeout(1500);
  const keys = await (await page.request.get("/api/account/passkeys")).json();
  expect(keys).toEqual([]);
});
