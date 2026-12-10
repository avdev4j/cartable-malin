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

test("ajout d'un enfant : classe et repères tout de suite ; la mission d'essai prend des mots de sa classe", async ({ page }) => {
  await signup(page);
  await page.goto("/#/sessions");
  const gs = page.locator("#getting-started");
  await gs.locator("input").fill("Noé");
  await gs.locator("button", { hasText: "CE1" }).click();
  await gs.locator("button", { hasText: "Lire plus facilement" }).click();
  await gs.locator("button", { hasText: "Toucher sans effort" }).click();
  await expect(gs.locator("input")).toHaveValue("Noé"); // le prénom tapé reste
  await gs.locator("button[type=submit]").click();
  const [kid] = await (await page.request.get("/api/children")).json();
  expect(kid.settings.grade).toBe("CE1");
  expect(kid.settings.font).toBe("lexend");
  expect(kid.settings.size).toBe("xlarge"); // deux repères changent la taille : le plus aidant gagne
  expect(kid.settings.needs).toEqual(["read", "touch"]);
  await gs.locator("text=Essayer avec 6 mots de CE1").click();
  const [s] = await (await page.request.get("/api/sessions")).json();
  const words = await (await page.request.get("/api/words")).json();
  const byId = new Map(words.map((w) => [w.id, w]));
  expect(s.word_ids.length).toBe(6);
  expect(s.word_ids.every((id) => byId.get(id).tags.includes("CE1"))).toBeTruthy();
  // L'enfant ne peut pas changer sa classe depuis ses réglages.
  await page.request.post(`/api/children/${kid.id}/access`, { data: { code: "NOE2026" } });
  const k = await page.context().browser().newContext();
  const kp = await k.newPage();
  await kp.request.post("/api/kid/login", { data: { code: "NOE2026" } });
  const after = await (await kp.request.patch("/api/kid/settings", { data: { grade: "CM", size: "large" } })).json();
  expect(after.grade).toBe("CE1");
  expect(after.size).toBe("large");
});

test("accès enfant : un QR code du lien direct", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Mia" } })).json();
  await page.request.post(`/api/children/${child.id}/access`, { data: { pictures: true } });
  await page.goto("/#/children");
  await page.click("text=🔑 Accès enfant");
  await expect(page.locator(".access-qr svg path")).toHaveCount(1);
  await expect(page.locator(".access-qr")).toContainText("scanne");
});

test("les tags sont dans l'onglet Mots ; #/tags l'ouvre sur les tags", async ({ page }) => {
  await signup(page);
  await page.goto("/#/sessions");
  await expect(page.locator('.tab[data-tab="tags"]')).toHaveCount(0);
  await page.goto("/#/tags");
  await expect(page.locator("#panel-words")).toBeVisible();
  await expect(page.locator("#tags-card")).toHaveAttribute("open", "");
  await expect(page.locator("#tags-body")).toContainText("CP");
});

test("premier mot : une main montre le geste, une seule fois, et jamais en mode calme", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const calm = await (await page.request.post("/api/children", { data: { name: "Zen", settings: { calm: true } } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = words.slice(0, 2).map((w) => w.id);
  const s1 = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids } })).json();
  const s2 = await (await page.request.post("/api/sessions", { data: { child_id: calm.id, word_ids: ids } })).json();
  await page.goto(`/#/play/${s1.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".demo-hand")).toHaveCount(1);
  await expect(page.locator("#feedback")).toContainText("Touche une lettre");
  await page.locator("#tray .tile").first().click();
  await expect(page.locator(".demo-hand")).toHaveCount(0);
  await page.goto("/#/sessions");
  await page.goto(`/#/play/${s1.id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(1500);
  await expect(page.locator(".demo-hand")).toHaveCount(0);
  await page.goto(`/#/play/${s2.id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(1500);
  await expect(page.locator(".demo-hand")).toHaveCount(0);
});
