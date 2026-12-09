import { test, expect } from "@playwright/test";
import { signup, PASSWORD, acceptDialogs } from "./helpers.mjs";

test("le superadmin voit et gère les guides ; les autres non", async ({ page, browser }) => {
  acceptDialogs(page);
  // Un guide ordinaire : pas d'accès admin.
  const other = await browser.newPage();
  const { email: otherEmail } = await signup(other);
  expect((await other.request.get("/api/admin/guides")).status()).toBe(403);
  await other.goto("/#/sessions");
  await expect(other.locator("#tab-admin")).toBeHidden();

  // Le superadmin (e-mail défini par la variable SUPERADMIN_EMAIL du Worker).
  let res = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
  if (!res.ok()) res = await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
  await page.goto("/#/sessions");
  await expect(page.locator("#tab-admin")).toBeVisible();
  await page.click("#tab-admin");
  await expect(page.locator("#admin-body")).toContainText(otherEmail);
  // Recherche par e-mail (côté serveur, par pages de 50).
  await page.fill("#admin-q", otherEmail);
  await expect(page.locator("#admin-count")).toHaveText("1 guide trouvé");
  await expect(page.locator(".admin-guides .row")).toHaveCount(1);
  const api = await (await page.request.get("/api/admin/guides?page=1")).json();
  expect(api.guides.length).toBeLessThanOrEqual(50);
  expect(api.totals.guides).toBeGreaterThanOrEqual(2);
  const row = page.locator(".admin-guides .row", { hasText: otherEmail });
  await row.locator("text=Nouveau code de secours").click();
  await expect(page.locator(".recovery-code")).toBeVisible();
  await page.click("text=J'ai noté mon code");
  await row.locator("text=Supprimer").click();
  await expect(page.locator("#admin-body")).not.toContainText(otherEmail);
});

test("compte : le statut superadmin est indiqué sans révéler l'e-mail", async ({ page }) => {
  const { signup } = await import("./helpers.mjs");
  await signup(page);
  const me = await (await page.request.get("/api/me")).json();
  expect(me.admin_check).toBe("autre");
  await page.goto("/#/account");
  await expect(page.locator("#account-body")).toContainText("un autre e-mail");
  await expect(page.locator("#account-body")).not.toContainText("admin-test@example.com");
});
