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
  const row = page.locator(".admin-guides .row", { hasText: otherEmail });
  await row.locator("text=Nouveau code de secours").click();
  await expect(page.locator(".recovery-code")).toBeVisible();
  await page.click("text=J'ai noté mon code");
  await row.locator("text=Supprimer").click();
  await expect(page.locator("#admin-body")).not.toContainText(otherEmail);
});
