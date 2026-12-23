import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs } from "./helpers.mjs";

test("assistant nouvel enfant : prénom, confort de lecture, accès, puis une mission", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.goto("/#/children");
  await page.click("#new-child-btn");
  const wiz = page.locator("#child-wizard");
  await expect(wiz.locator(".wizard-step")).toHaveCount(4);
  // Sans prénom, on reste sur la première page.
  await wiz.locator("button[type=submit]").click();
  await expect(wiz.locator(".wizard-step.current")).toContainText("Prénom");
  await wiz.getByLabel("Prénom de l'enfant").fill("Nina");
  await wiz.locator('[aria-label="Avatar 🐸"]').click();
  await wiz.locator("button[type=submit]").click();
  // L'enfant existe déjà : rien ne se perd si on s'arrête là.
  await expect(wiz).toContainText("Quel confort de lecture pour Nina ?");
  await wiz.getByText("Lettres plus espacées").click();
  await wiz.getByRole("button", { name: "Suivant" }).click();
  await expect(wiz).toContainText("Sur quel appareil joue Nina ?");
  await wiz.getByRole("button", { name: /Code en images/ }).click();
  await expect(wiz.locator(".access-pics")).toBeVisible();
  await wiz.getByRole("button", { name: "Suivant" }).click();
  await expect(wiz).toContainText("Tout est prêt pour 🐸 Nina");
  const [child] = await (await page.request.get("/api/children")).json();
  expect(child.avatar).toBe("🐸");
  expect(child.settings.spacing).toBe(true);
  expect(child.access_code).toBeTruthy();
  // Suite logique : préparer sa première mission, l'enfant est déjà choisi.
  await wiz.getByRole("button", { name: /Préparer une mission pour Nina/ }).click();
  await expect(page.locator("#session-form")).toBeVisible();
  await expect(page.locator("#session-page-kind")).toBeVisible();
  expect(errors).toEqual([]);
});

test("assistant de mission : les enfants en cartes, une page par question", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo", avatar: "🐼" } });
  await page.request.post("/api/children", { data: { name: "Mia", avatar: "🦄" } });
  await page.goto("/#/sessions");
  await page.click("#getting-started >> text=Masquer");
  await page.click("#new-session-btn");
  await expect(page.locator("#session-stepper li")).toHaveCount(4);
  await expect(page.locator(".child-card")).toHaveCount(2);
  // On touche une carte par enfant, puis « Suivant ».
  await expect(page.locator("#session-forward")).toBeDisabled();
  await page.click(".child-card:has-text('Mia')");
  await page.click("#session-forward");
  await expect(page.locator("#session-page-kind")).toBeVisible();
  await page.click('.kind-choice:has-text("Tables")');
  await page.click("#session-forward");
  await expect(page.locator("#session-content-q")).toHaveText("Quels calculs ?");
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("Pour 🦄 Mia");
  // Retour à la première page par le fil des étapes.
  await page.click("#session-stepper li >> nth=0 >> button");
  await expect(page.locator(".child-card.active")).toContainText("Mia");
  await page.click("#session-stepper li >> nth=3 >> button");
  await page.fill("#session-name", "Tables de Mia");
  await page.press("#session-name", "Enter");
  await expect(page.locator("#toast")).toContainText("Mission créée");
  const sessions = await (await page.request.get("/api/sessions")).json();
  const children = await (await page.request.get("/api/children")).json();
  expect(sessions[0].child_id).toBe(children.find((c) => c.name === "Mia").id);
  // Modifier une mission ouvre l'assistant sur le contenu, et on peut enregistrer depuis là.
  await page.click("[aria-label='Modifier Tables de Mia']");
  await expect(page.locator("#session-page-content")).toBeVisible();
  await expect(page.locator("#session-create")).toBeVisible();
  expect(errors).toEqual([]);
});
