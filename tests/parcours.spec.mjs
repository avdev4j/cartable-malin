import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

test("démarrage guidé : un enfant, une mission d'essai, puis jouer", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.goto("/#/sessions");
  const gs = page.locator("#getting-started");
  await expect(gs).toBeVisible();
  await gs.locator("input").fill("Léo");
  await gs.locator("button[type=submit]").click();
  await expect(gs).toContainText("Préparer une mission pour Léo");
  await gs.locator("text=Essayer avec 6 mots de CP").click();
  await expect(gs).toContainText("Lancer la mission avec Léo");
  await expect(page.locator(".session-card")).toHaveCount(1);
  await gs.locator("text=Jouer ici avec Léo").click();
  await expect(page.locator("#play-intro-steps li")).toHaveCount(3);
  await expect(page.locator("#play-intro-steps")).toContainText("Je range les lettres");
  // Une fois l'enfant lancé (mission jouée ou accès créé), la carte disparaît.
  const kids = await (await page.request.get("/api/children")).json();
  await page.request.post(`/api/children/${kids[0].id}/access`, { data: {} });
  await page.goto("/#/sessions");
  await expect(page.locator(".session-card")).toHaveCount(1);
  await expect(gs).toBeHidden();
  expect(errors).toEqual([]);
});

test("après la création d'une mission : la jouer ou créer l'accès de l'enfant", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Mia" } });
  await page.goto("/#/sessions");
  await page.click("#getting-started >> text=Masquer");
  await page.click("#new-session-btn");
  await expect(page.locator("#session-child-field")).toBeHidden(); // un seul enfant : pas de choix à faire
  await expect(page.locator("#session-options")).not.toHaveAttribute("open", "");
  await expect(page.locator("#session-options-sum")).toContainText("Normal");
  await page.fill("#session-search", "le chat");
  await page.press("#session-search", "Enter");
  await page.click("#session-create");
  const next = page.locator("#session-next");
  await expect(next).toContainText("est prête pour Mia");
  await next.locator("text=Créer l'accès de Mia").click();
  await expect(page.locator(".access-box")).toContainText("Accès de Mia");
});

test("espace enfant : la mission par laquelle commencer est mise en avant", async ({ page, browser }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Zoé" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  for (const name of ["Une", "Deux"]) await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: words.slice(0, 2).map((w) => w.id), name } });
  await page.request.post(`/api/children/${child.id}/access`, { data: { code: "ZOE2026" } });
  const kid = await browser.newPage();
  await kid.goto("/#/enfant/ZOE2026");
  await expect(kid.locator(".kid-session.next")).toHaveCount(1);
  await expect(kid.locator(".kid-session.next")).toContainText("Commence par celle-ci");
  await expect(kid.locator("#kid-sessions")).not.toContainText("null");
});
