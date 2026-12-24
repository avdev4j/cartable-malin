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

/** Connecte la page au compte superadmin (créé au premier passage). */
async function loginAdmin(page) {
  let res = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
  if (!res.ok()) res = await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
}

test("le superadmin crée un compte : le guide choisit son mot de passe à la première connexion", async ({ page, browser }) => {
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
  // Même e-mail une deuxième fois : refusé.
  expect((await page.request.post("/api/admin/guides", { data: { email, password: temp } })).status()).toBe(409);

  // Le guide se connecte avec le mot de passe provisoire : il doit d'abord en choisir un autre.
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
  // L'ancien mot de passe ne marche plus, le nouveau oui.
  expect((await guide.request.post("/api/auth/login", { data: { email, password: temp } })).status()).toBe(401);
  expect((await guide.request.post("/api/auth/login", { data: { email, password: "nouveaumdp1" } })).ok()).toBeTruthy();
  expect((await (await guide.request.get("/api/me")).json()).must_reset).toBe(false);
});

test("le superadmin voit la fiche d'un guide, ses enfants et les stats ; il peut le désactiver puis le réactiver", async ({ page, browser }) => {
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

  // Désactivation : le guide et l'enfant sont déconnectés et ne peuvent plus entrer.
  await page.click("text=⏸ Désactiver");
  await expect(page.locator("#admin-body")).toContainText("Désactivé");
  expect((await other.request.get("/api/children")).status()).toBe(401);
  expect((await other.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).status()).toBe(403);
  expect((await kid.request.get("/api/kid/me")).status()).toBe(401);
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).status()).toBe(403);
  // Le superadmin ne peut pas se désactiver lui-même.
  const meId = (await (await page.request.get("/api/admin/guides?q=admin-test")).json()).guides[0].id;
  expect((await page.request.post(`/api/admin/guides/${meId}/disable`, { data: {} })).status()).toBe(400);

  // Réactivation : tout revient, rien n'a été effacé.
  await page.click("text=▶ Réactiver");
  await expect(page.locator("#admin-body")).not.toContainText("Désactivé le");
  expect((await other.request.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  expect((await (await other.request.get("/api/children")).json()).map((c) => c.name)).toContain("Lilou");
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
});

test("nouveautés : la page est dans le QG, avec un point tant qu'elle n'a pas été vue", async ({ page }) => {
  await signup(page);
  await page.goto("/#/sessions");
  await expect(page.locator("#news-link")).toHaveClass(/unseen/);
  await page.click("#news-link");
  await expect(page.locator("#news-body")).toContainText("Nouveautés");
  await expect(page.locator(".changelog-entry").first()).toBeVisible();
  await expect(page.locator("#news-link")).not.toHaveClass(/unseen/);
});

test("les confirmations s'ouvrent dans une fenêtre de l'app : Annuler ne fait rien, Échap non plus", async ({ page, browser }) => {
  const other = await browser.newPage();
  const { email } = await signup(other);
  await loginAdmin(page);
  await page.goto("/#/admin");
  await page.fill("#admin-q", email);
  // La ligne est déjà là avant la recherche : attendre le résultat, sinon la liste se refait pendant le clic, qui est perdu.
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
