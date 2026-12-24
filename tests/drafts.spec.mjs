/* No longer losing one's work: mission drafts, recovery code reminder. */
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
/** New mission, with two words chosen. */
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

test("« Nouvelle mission » waits until the children are loaded", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  // The list of children is held back: without it, « Suivant » led nowhere.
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

test("a mission already started is resumed after a reload or « Annuler »", async ({ page }) => {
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
  // « Annuler » closes the form and keeps the draft.
  await page.click("#session-cancel");
  await expect(row).toHaveCount(1);
  // Another mission started does not take its place.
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

test("a form opened without choosing anything leaves no draft", async ({ page }) => {
  await start(page);
  await page.click("#new-session-btn");
  await page.click("#session-cancel");
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator("#new-session-btn")).toBeEnabled();
  await expect(page.locator(".draft-row")).toHaveCount(0);
});

test("changes to a mission: kept as long as they are not saved", async ({ page }) => {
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

test("signing out deletes the drafts, and another account does not see them", async ({ page }) => {
  await start(page);
  await pick(page);
  await page.waitForTimeout(400);
  const saved = await page.evaluate(() => localStorage.getItem("cm-drafts"));
  expect(saved).toContain("word_ids");
  await page.click("#logout-btn");
  await expect(page.locator("#screen-login")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("cm-drafts"))).toBeNull();
  // Session expired, without going through « Déconnexion »: the draft stays, and the next account deletes it.
  await page.evaluate((v) => localStorage.setItem("cm-drafts", v), saved);
  await start(page);
  await page.reload();
  await expect(page.locator("#new-session-btn")).toBeEnabled();
  await expect(page.locator(".draft-row")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cm-drafts"))).toBeNull();
});

test("recovery code: the reminder stays until it is written down", async ({ page }) => {
  await page.goto("/");
  await page.click('.auth-tab[data-mode="signup"]');
  await page.fill("#auth-email", uniqueEmail());
  await page.fill("#auth-password", PASSWORD);
  await page.click("#auth-submit");
  await expect(page.locator(".recovery-code")).toBeVisible();
  await page.reload(); // the page reloads before the code is written down
  const nudge = page.locator("#recovery-nudge");
  await expect(nudge).toContainText("As-tu noté ton code de secours ?");
  await nudge.getByRole("button", { name: "Oui, c'est noté" }).click();
  await expect(nudge).toBeHidden();
  await page.reload();
  await expect(page.locator("#screen-dashboard")).toBeVisible();
  await expect(nudge).toBeHidden();
});

test("another account signing in without reloading the page does not see the open mission", async ({ page }) => {
  await start(page);
  await pick(page);
  const email = uniqueEmail();
  await page.request.post("/api/auth/logout"); // the session closes without the page knowing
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

test("a word changed in the meantime stays in the draft", async ({ page }) => {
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

test("deleting a draft leaves the other changes of the same mission", async ({ page }) => {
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
