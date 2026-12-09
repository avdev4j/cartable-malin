import { test, expect } from "@playwright/test";
import { signup, uniqueEmail, PASSWORD, trackErrors } from "./helpers.mjs";

test("en-têtes de sécurité sur l'app et l'API", async ({ request }) => {
  const page = await request.get("/");
  expect(page.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(page.headers()["x-content-type-options"]).toBe("nosniff");
  const api = await request.get("/api/me");
  expect(api.status()).toBe(401);
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
});

test("l'API refuse ce qui n'est pas du JSON", async ({ request }) => {
  const res = await request.post("/api/auth/login", { headers: { "Content-Type": "text/plain" }, data: "{}" });
  expect(res.status()).toBe(415);
});

test("trop d'essais de mot de passe : connexion bloquée", async ({ page }) => {
  const { email } = await signup(page);
  await page.request.post("/api/auth/logout", { data: {} });
  for (let i = 0; i < 10; i++) {
    const r = await page.request.post("/api/auth/login", { data: { email, password: "mauvais-mdp" } });
    expect(r.status()).toBe(401);
  }
  const blocked = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(blocked.status()).toBe(429);
  expect((await blocked.json()).error).toContain("Trop d'essais");
});

test("trop de codes enfant faux : accès bloqué", async ({ request }) => {
  // Les autres tests ont pu déjà compter quelques erreurs pour cette adresse : au plus 10 essais faux, puis blocage.
  let status = 0;
  for (let i = 0; i < 11 && status !== 429; i++) {
    status = (await request.post("/api/kid/login", { data: { code: "FAUX" + i + "CODE" } })).status();
    if (i < 1) expect(status).toBe(401);
  }
  expect(status).toBe(429);
  expect((await request.post("/api/kid/login", { data: { code: "ENCOREFAUX" } })).status()).toBe(429);
});

test("mot de passe oublié avec le code de secours", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await page.click(".auth-tab[data-mode=signup]");
  const email = uniqueEmail();
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", PASSWORD);
  await page.click("#auth-submit");
  const code = (await page.locator(".recovery-code").textContent()).trim();
  expect(code).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
  await page.click("text=J'ai noté mon code");
  await page.click("#logout-btn");

  await page.click("#auth-forgot");
  await page.fill("#auth-email", email);
  await page.fill("#auth-code", "AAAA-BBBB-CCCC-DDDD");
  await page.fill("#auth-password", "nouveau-mdp-1");
  await page.click("#auth-submit");
  await expect(page.locator("#auth-error")).toContainText("incorrect");

  await page.fill("#auth-code", code.toLowerCase().replace(/-/g, " "));
  await page.click("#auth-submit");
  const code2 = (await page.locator(".recovery-code").textContent()).trim();
  expect(code2).not.toBe(code); // le code ne sert qu'une fois
  await page.click("text=J'ai noté mon code");
  await expect(page.locator("#screen-dashboard")).toBeVisible();

  await page.click("#logout-btn");
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", "nouveau-mdp-1");
  await page.click("#auth-submit");
  await expect(page.locator("#screen-dashboard")).toBeVisible();
  expect(errors).toEqual([]);
});

test("compte : export des données puis suppression", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  const exp = await page.request.get("/api/account/export");
  const data = await exp.json();
  expect(data.children[0].name).toBe("Léo");
  expect(data.words.length).toBeGreaterThan(300); // base de mots intégrée

  page.on("dialog", (d) => d.accept());
  await page.goto("/#/account");
  await page.fill("#acc-del-pwd", PASSWORD);
  await page.click("text=Supprimer mon compte >> nth=-1");
  await expect(page.locator("#screen-login")).toBeVisible();
  expect((await page.request.get("/api/me")).status()).toBe(401);
});
