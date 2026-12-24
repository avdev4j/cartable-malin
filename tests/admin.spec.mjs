import { test, expect } from "@playwright/test";
import { signup, PASSWORD, acceptDialogs } from "./helpers.mjs";

test("the superadmin sees and manages the guides; the others don't", async ({ page, browser }) => {
  acceptDialogs(page);
  // An ordinary guide: no admin access.
  const other = await browser.newPage();
  const { email: otherEmail } = await signup(other);
  expect((await other.request.get("/api/admin/guides")).status()).toBe(403);
  await other.goto("/#/sessions");
  await expect(other.locator("#tab-admin")).toBeHidden();

  // The superadmin (email defined by the Worker's SUPERADMIN_EMAIL variable).
  let res = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
  if (!res.ok()) res = await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
  await page.goto("/#/sessions");
  await expect(page.locator("#tab-admin")).toBeVisible();
  await page.click("#tab-admin");
  await expect(page.locator("#admin-body")).toContainText(otherEmail);
  // Search by email (on the server side, in pages of 50).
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

test("account: the superadmin status is given without revealing the email", async ({ page }) => {
  const { signup } = await import("./helpers.mjs");
  await signup(page);
  const me = await (await page.request.get("/api/me")).json();
  expect(me.admin_check).toBe("autre");
  await page.goto("/#/account");
  await expect(page.locator("#account-body")).toContainText("un autre e-mail");
  await expect(page.locator("#account-body")).not.toContainText("admin-test@example.com");
});

/** Signs the page in to the superadmin account (created on the first run). */
async function loginAdmin(page) {
  let res = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
  if (!res.ok()) res = await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
}

test("the superadmin creates an account: the guide picks their password at the first sign-in", async ({ page, browser }) => {
  acceptDialogs(page);
  await loginAdmin(page);
  await page.goto("/#/admin");
  const email = `cree${Date.now()}@example.com`;
  await page.click("text=Créer un compte de guide");
  await page.fill("#admin-new-email", email);
  const temp = await page.inputValue("#admin-new-pwd");
  expect(temp.length).toBeGreaterThanOrEqual(8);
  await page.click("#admin-create button[type=submit]");
  await expect(page.locator("#admin-new-done")).toContainText(temp);
  await expect(page.locator(".admin-guides")).toContainText(email);
  await expect(page.locator(".admin-guides .row", { hasText: email })).toContainText("Mot de passe pas encore choisi");
  // Same email a second time: refused.
  expect((await page.request.post("/api/admin/guides", { data: { email, password: temp } })).status()).toBe(409);

  // The guide signs in with the temporary password: they must first pick another one.
  const guide = await browser.newPage();
  await guide.goto("/");
  await guide.fill("#auth-email", email);
  await guide.fill("#auth-password", temp);
  await guide.click("#auth-submit");
  await expect(guide.locator("#screen-first-password")).toBeVisible();
  expect((await guide.request.get("/api/children")).status()).toBe(403);
  await guide.fill("#first-pwd", temp);
  await guide.fill("#first-pwd2", temp);
  await guide.click("#first-pwd-submit");
  await expect(guide.locator("#first-pwd-error")).toContainText("différent");
  await guide.fill("#first-pwd", "nouveaumdp1");
  await guide.fill("#first-pwd2", "nouveaumdp2");
  await guide.click("#first-pwd-submit");
  await expect(guide.locator("#first-pwd-error")).toContainText("pas les mêmes");
  await guide.fill("#first-pwd2", "nouveaumdp1");
  await guide.click("#first-pwd-submit");
  await expect(guide.locator(".recovery-code")).toBeVisible();
  await guide.click("text=J'ai noté mon code");
  await expect(guide.locator("#screen-dashboard")).toBeVisible();
  expect((await guide.request.get("/api/children")).ok()).toBeTruthy();
  // The old password no longer works, the new one does.
  expect((await guide.request.post("/api/auth/login", { data: { email, password: temp } })).status()).toBe(401);
  expect((await guide.request.post("/api/auth/login", { data: { email, password: "nouveaumdp1" } })).ok()).toBeTruthy();
  expect((await (await guide.request.get("/api/me")).json()).must_reset).toBe(false);
});

test("the superadmin sees a guide's page, their children and the stats; they can deactivate then reactivate the guide", async ({ page, browser }) => {
  acceptDialogs(page);
  const other = await browser.newPage();
  const { email } = await signup(other);
  const child = await (await other.request.post("/api/children", { data: { name: "Lilou" } })).json();
  const { access_code, family_code } = await (await other.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newPage();
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();

  await loginAdmin(page);
  const stats = await (await page.request.get("/api/admin/stats")).json();
  expect(stats.guides.total).toBeGreaterThanOrEqual(2);
  expect(stats.weeks).toHaveLength(8);
  expect(stats.guides.login_7).toBeGreaterThanOrEqual(2);
  await page.goto("/#/admin");
  await expect(page.locator("#admin-totals")).toContainText("Guides");
  await page.fill("#admin-q", email);
  await expect(page.locator(".admin-guides .row")).toHaveCount(1);
  await page.locator(".admin-guides .row").getByText("Voir").click();
  await expect(page.locator("#admin-guide-title")).toContainText(email);
  await expect(page.locator(".admin-children")).toContainText("Lilou");

  // Deactivation: the guide and the child are signed out and can't get in any more.
  await page.click("text=⏸ Désactiver");
  await expect(page.locator("#admin-body")).toContainText("Désactivé");
  expect((await other.request.get("/api/children")).status()).toBe(401);
  expect((await other.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).status()).toBe(403);
  expect((await kid.request.get("/api/kid/me")).status()).toBe(401);
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).status()).toBe(403);
  // The superadmin can't deactivate themselves.
  const meId = (await (await page.request.get("/api/admin/guides?q=admin-test")).json()).guides[0].id;
  expect((await page.request.post(`/api/admin/guides/${meId}/disable`, { data: {} })).status()).toBe(400);

  // Reactivation: everything comes back, nothing was deleted.
  await page.click("text=▶ Réactiver");
  await expect(page.locator("#admin-body")).not.toContainText("Désactivé le");
  expect((await other.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  expect((await (await other.request.get("/api/children")).json()).map((c) => c.name)).toContain("Lilou");
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
});

test("what's new: the page is in the HQ, with a dot until it has been seen", async ({ page }) => {
  await signup(page);
  await page.goto("/#/sessions");
  await expect(page.locator("#news-link")).toHaveClass(/unseen/);
  await page.click("#news-link");
  await expect(page.locator("#news-body")).toContainText("Nouveautés");
  await expect(page.locator(".changelog-entry").first()).toBeVisible();
  await expect(page.locator("#news-link")).not.toHaveClass(/unseen/);
});

test("confirmations open in a window of the app: Cancel does nothing, neither does Escape", async ({ page, browser }) => {
  const other = await browser.newPage();
  const { email } = await signup(other);
  await loginAdmin(page);
  await page.goto("/#/admin");
  await page.fill("#admin-q", email);
  // The row is already there before the search: wait for the result, otherwise the list is redrawn during the click, which is lost.
  await expect(page.locator("#admin-count")).toHaveText("1 guide trouvé");
  const row = page.locator(".admin-guides .row", { hasText: email });
  await expect(row).toHaveCount(1);
  await row.getByText("Supprimer").click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(`Supprimer ${email} ?`);
  await expect(dialog.locator(".confirm-cancel")).toBeFocused();
  await dialog.locator(".confirm-cancel").click();
  await expect(dialog).toBeHidden();
  await row.getByText("Désactiver").click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(row).not.toContainText("Désactivé");
  await row.getByText("Désactiver").click();
  await dialog.locator(".confirm-ok").click();
  await expect(row).toContainText("Désactivé");
});
