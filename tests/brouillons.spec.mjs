/* Ne plus perdre son travail : brouillons de missions, rappel du code de secours. */
import { test, expect } from "@playwright/test";
import { PASSWORD, signup, trackErrors, uniqueEmail } from "./helpers.mjs";

const start = async (page) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  await page.goto("/#/sessions");
  await expect(page.locator("#new-session-btn")).toBeEnabled();
  return { child, words };
};
/** Nouvelle mission, avec deux mots choisis. */
const pick = async (page) => {
  await page.click("#new-session-btn");
  await page.click("#session-forward");
  await page.fill("#session-search", "le chat");
  await page.press("#session-search", "Enter");
  await expect(page.locator(".picked-word")).toHaveCount(1);
  await page.fill("#session-search", "la girafe");
  await page.press("#session-search", "Enter");
  await expect(page.locator(".picked-word")).toHaveCount(2);
};

test("« Nouvelle mission » attend que les enfants soient chargés", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  // La liste des enfants est retenue : sans elle, « Suivant » ne menait nulle part.
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route("**/api/children", async (r) => { await held; await r.continue(); });
  await page.goto("/#/sessions");
  await expect(page.locator("#screen-dashboard")).toBeVisible();
  await expect(page.locator("#new-session-btn")).toBeDisabled();
  // Full colour as soon as it can be used: during a fade, its text would lack contrast.
  const opacity = page.evaluate(() => new Promise((done) => {
    const btn = document.getElementById("new-session-btn");
    new MutationObserver(() => { if (!btn.disabled) done(getComputedStyle(btn).opacity); }).observe(btn, { attributes: true });
  }));
  release();
  expect(await opacity).toBe("1");
  await page.click("#new-session-btn");
  await page.click("#session-forward");
  await expect(page.locator("#session-search")).toBeVisible();
});

test("une mission commencée se reprend après un rechargement ou « Annuler »", async ({ page }) => {
  const errors = trackErrors(page);
  await start(page);
  await pick(page);
  await page.click("#session-forward");
  await page.fill("#session-name", "Dictée du lundi");
  await page.reload();
  const row = page.locator(".draft-row");
  await expect(row).toContainText("Dictée du lundi");
  await expect(row).toContainText("2 mots");
  await row.getByRole("button", { name: /^Reprendre/ }).click();
  await expect(page.locator("#session-name")).toHaveValue("Dictée du lundi");
  await expect(row).toHaveCount(0);
  // « Annuler » ferme le formulaire et garde le brouillon.
  await page.click("#session-cancel");
  await expect(row).toHaveCount(1);
  // Une autre mission commencée ne prend pas sa place.
  await pick(page);
  await page.click("#session-cancel");
  await expect(row).toHaveCount(2);
  await row.filter({ hasText: "Dictée du lundi" }).getByRole("button", { name: /^Reprendre/ }).click();
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toContainText("Dictée du lundi");
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: /^Effacer/ }).click();
  await page.click(".confirm-ok");
  await expect(row).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".session-card")).toHaveCount(1);
  await expect(row).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("un formulaire ouvert sans rien choisir ne laisse pas de brouillon", async ({ page }) => {
  await start(page);
  await page.click("#new-session-btn");
  await page.click("#session-cancel");
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator("#new-session-btn")).toBeEnabled();
  await expect(page.locator(".draft-row")).toHaveCount(0);
});

test("changements d'une mission : gardés tant qu'ils ne sont pas enregistrés", async ({ page }) => {
  const { child, words } = await start(page);
  await page.request.post("/api/sessions", { data: { child_id: child.id, name: "Animaux", word_ids: [words[0].id] } });
  await page.reload();
  await page.getByRole("button", { name: "Modifier Animaux" }).click();
  await page.click("#session-forward");
  await page.fill("#session-name", "Animaux 2");
  await page.reload();
  await expect(page.locator(".draft-row")).toContainText("Changements pas enregistrés : Animaux 2");
  await page.locator(".draft-row").getByRole("button", { name: /^Reprendre/ }).click();
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toContainText("Animaux 2");
  await expect(page.locator(".session-card")).toHaveCount(1);
  await expect(page.locator(".draft-row")).toHaveCount(0);
});

test("la déconnexion efface les brouillons, et un autre compte ne les voit pas", async ({ page }) => {
  await start(page);
  await pick(page);
  await page.waitForTimeout(400);
  const saved = await page.evaluate(() => localStorage.getItem("cm-drafts"));
  expect(saved).toContain("word_ids");
  await page.click("#logout-btn");
  await expect(page.locator("#screen-login")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("cm-drafts"))).toBeNull();
  // Session expirée, sans passer par « Déconnexion » : le brouillon reste, et le compte suivant l'efface.
  await page.evaluate((v) => localStorage.setItem("cm-drafts", v), saved);
  await start(page);
  await page.reload();
  await expect(page.locator("#new-session-btn")).toBeEnabled();
  await expect(page.locator(".draft-row")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cm-drafts"))).toBeNull();
});

test("code de secours : le rappel reste tant qu'il n'est pas noté", async ({ page }) => {
  await page.goto("/");
  await page.click('.auth-tab[data-mode="signup"]');
  await page.fill("#auth-email", uniqueEmail());
  await page.fill("#auth-password", PASSWORD);
  await page.click("#auth-submit");
  await expect(page.locator(".recovery-code")).toBeVisible();
  await page.reload(); // la page se recharge avant que le code soit noté
  const nudge = page.locator("#recovery-nudge");
  await expect(nudge).toContainText("As-tu noté ton code de secours ?");
  await nudge.getByRole("button", { name: "Oui, c'est noté" }).click();
  await expect(nudge).toBeHidden();
  await page.reload();
  await expect(page.locator("#screen-dashboard")).toBeVisible();
  await expect(nudge).toBeHidden();
});

test("un autre compte qui se connecte sans recharger la page ne voit pas la mission ouverte", async ({ page }) => {
  await start(page);
  await pick(page);
  const email = uniqueEmail();
  await page.request.post("/api/auth/logout"); // la session se ferme sans que la page le sache
  await page.click('.tab[data-tab="children"]');
  await expect(page.locator("#screen-login")).toBeVisible();
  await page.click('.auth-tab[data-mode="signup"]');
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", PASSWORD);
  await page.click("#auth-submit");
  await page.getByRole("button", { name: "J'ai noté mon code" }).click();
  await page.request.post("/api/children", { data: { name: "Zoé" } });
  await page.click('.tab[data-tab="sessions"]');
  await expect(page.locator("#new-session-btn")).toBeEnabled();
  await expect(page.locator("#session-form")).toBeHidden();
  await expect(page.locator(".draft-row")).toHaveCount(0);
});

test("un mot modifié entre-temps reste dans le brouillon", async ({ page }) => {
  const { words } = await start(page);
  await pick(page);
  await page.click("#session-cancel");
  const cat = words.find((w) => w.text === "le chat");
  const got = await (await page.request.patch(`/api/words/${cat.id}`, { data: { silent: [6] } })).json();
  expect(got.id).not.toBe(cat.id);
  await page.reload();
  await page.locator(".draft-row").getByRole("button", { name: /^Reprendre/ }).click();
  await expect(page.locator(".picked-word")).toHaveCount(2);
});

test("effacer un brouillon laisse les autres changements de la même mission", async ({ page }) => {
  const { child, words } = await start(page);
  await page.request.post("/api/sessions", { data: { child_id: child.id, name: "Animaux", word_ids: [words[0].id] } });
  await page.reload();
  for (const name of ["Un", "Deux"]) {
    await page.getByRole("button", { name: "Modifier Animaux" }).click();
    await page.click("#session-forward");
    await page.fill("#session-name", name);
    await page.click("#session-cancel");
  }
  await expect(page.locator(".draft-row")).toHaveCount(2);
  await page.getByRole("button", { name: "Effacer : Un" }).click();
  await page.click(".confirm-ok");
  await expect(page.locator(".draft-row")).toHaveCount(1);
  await expect(page.locator(".draft-row")).toContainText("Deux");
});
