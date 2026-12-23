// La Récré : jeux en accès libre de l'enfant, à part des missions. Le guide peut désinstaller une appli.
import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs, openFolds } from "./helpers.mjs";

/** Un guide, un enfant avec une mission de mots, et la page de l'enfant connectée avec son code. */
async function setup(page, browser, testInfo, ip, settings = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Lou", settings } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat", "la girafe"].map((t) => words.find((w) => w.text === t).id);
  await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids } });
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  // Une adresse à part : securite.spec.mjs bloque volontairement les codes enfant de l'adresse habituelle.
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": ip } });
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  return { child, kid };
}

/** Plante le mot affiché avec l'ampoule, graine après graine, puis valide. */
async function plantWithHints(kid) {
  for (let i = 0; i < 20 && (await kid.locator(".jardin-plant").isDisabled()); i++) await kid.click(".jardin-hint");
  await kid.click(".jardin-plant");
}

test("La Récré : l'enfant ouvre le Jardin des mots, une fleur pousse et reste dans son jardin", async ({ page, browser }, testInfo) => {
  const { child, kid } = await setup(page, browser, testInfo, "10.0.1.1", { pace: "manual" });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid");
  await kid.click("#kid-recre-link");
  await expect(kid.locator(".recre-app")).toHaveCount(7);
  await kid.locator(".recre-open").first().click();
  await expect(kid.locator("#app-title")).toContainText("Le Jardin des mots");
  await expect(kid.getByText("Ton jardin est encore vide")).toBeVisible();

  // Les mots viennent des missions de l'enfant.
  const words = await (await kid.request.get("/api/kid/apps/words")).json();
  expect(words.words.map((w) => w.text)).toEqual(expect.arrayContaining(["le chat", "la girafe"]));

  // Une graine mal placée revient dans le sachet, sans rien perdre.
  const holes = await kid.locator(".jardin-hole").count();
  for (let i = 0; i < holes; i++) await kid.locator(".jardin-bag .jardin-seed").first().click();
  await kid.click(".jardin-plant");
  const msg = await kid.locator(".jardin-msg").textContent();
  if (msg.includes("pas germé")) await plantWithHints(kid);
  await expect(kid.locator(".jardin-msg")).toHaveText("Une fleur a poussé !");
  await expect(kid.locator(".jardin-flower")).toHaveCount(1);
  // Pas de score, pas d'étoile.
  await expect(kid.locator("#screen-app").locator(".stars, .score")).toHaveCount(0);

  // Le jardin est gardé : on le retrouve en revenant.
  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/jardin");
  await expect(kid.locator(".jardin-flower")).toHaveCount(1);

  // Le guide voit ce que l'enfant a fait, et les missions et révisions ne bougent pas.
  // L'ouverture est enregistrée sans attendre la réponse du serveur : on laisse à la requête le temps d'arriver.
  const jardinRow = async () => (await (await page.request.get(`/api/children/${child.id}/apps`)).json()).find((a) => a.app_id === "jardin");
  await expect.poll(async () => (await jardinRow()).opens).toBeGreaterThanOrEqual(2);
  expect(await jardinRow()).toEqual(expect.objectContaining({ app_id: "jardin", off: false, items: 1 }));
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.words_played).toBe(0);
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : le guide désinstalle et réinstalle une appli pour un enfant", async ({ page, browser }, testInfo) => {
  acceptDialogs(page);
  const { child, kid } = await setup(page, browser, testInfo, "10.0.1.2");
  const errors = trackErrors(page);
  await page.goto(`/#/child/${child.id}`);
  await openFolds(page);
  const card = page.locator(".recre-card");
  // Une ligne par appli : on prend celle du Jardin des mots.
  const row = card.locator(".recre-guide li").filter({ hasText: "Le Jardin des mots" });
  await expect(card.locator(".recre-guide li")).toHaveCount(7);
  await expect(row).toBeVisible();
  await expect(row.getByText("Pas encore ouvert")).toBeVisible();
  // Fiche explicative : objectif, construction, études (avec leurs liens), limites.
  await card.getByText("📖 La Récré : pourquoi et comment").click();
  await expect(card.getByRole("heading", { name: "Les études sur lesquelles on s'appuie" })).toBeVisible();
  await expect(card.getByRole("link", { name: /Franceschini et al., 2017/ })).toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5517521");
  await expect(card.locator(".recre-studies li")).toHaveCount(4);
  await row.getByRole("button", { name: "Désinstaller" }).click();
  await expect(row.getByText("désinstallé")).toBeVisible();

  await kid.goto("/#/kid/recre");
  await expect(kid.locator(".recre-app")).toHaveCount(6);
  await expect(kid.getByText("Le Jardin des mots")).toHaveCount(0);
  // L'appli ne s'ouvre plus, même avec son adresse, et l'enfant ne peut pas y enregistrer.
  await kid.goto("/#/kid/recre/jardin");
  await expect(kid).toHaveURL(/#\/kid\/recre$/);
  expect((await kid.request.put("/api/kid/apps/jardin", { data: { data: {} } })).status()).toBe(403);
  // L'enfant ne peut pas réinstaller lui-même (route du guide).
  expect((await kid.request.put(`/api/children/${child.id}/apps/jardin`, { data: { off: false } })).status()).toBe(401);

  await row.getByRole("button", { name: "Réinstaller" }).click();
  await expect(row.getByRole("button", { name: "Désinstaller" })).toBeVisible();
  await kid.goto("/#/kid");
  await kid.click("#kid-recre-link");
  await expect(kid.locator(".recre-app")).toHaveCount(7);
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : identifiant d'appli refusé, données limitées, rien chez un autre guide", async ({ page, browser }, testInfo) => {
  const { kid } = await setup(page, browser, testInfo, "10.0.1.3");
  expect((await kid.request.put("/api/kid/apps/..%2Fx", { data: {} })).status()).toBe(400);
  expect((await kid.request.put("/api/kid/apps/jardin", { data: { data: { big: "x".repeat(9000) } } })).status()).toBe(413);
  // Un autre guide ne voit pas les applis de cet enfant.
  const other = await browser.newPage({ baseURL: testInfo.project.use.baseURL });
  await signup(other);
  const me = await (await kid.request.get("/api/kid/me")).json();
  expect((await other.request.get(`/api/children/${me.id}/apps`)).status()).toBe(404);
  await other.close();
  await kid.close();
});

test("La Récré : en anglais, sans texte oublié, avec les mots de départ quand il n'y a pas de mission", async ({ page, browser }, testInfo) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Leo", settings: { lang: "en", pace: "manual" } } })).json();
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": "10.0.1.4" } });
  await kid.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  const errors = trackErrors(kid);
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  const words = await (await kid.request.get("/api/kid/apps/words")).json();
  expect(words.lang).toBe("en");
  expect(words.words.length).toBe(10);
  expect(words.words.every((w) => w.lang === "en")).toBeTruthy();

  await kid.goto("/#/kid");
  await expect(kid.locator("#kid-recre-link")).toContainText("Playtime");
  await kid.click("#kid-recre-link");
  await expect(kid.getByText("Pick a game")).toBeVisible();
  await kid.locator(".recre-open").first().click();
  await expect(kid.locator("#app-title")).toContainText("The Word Garden");
  await plantWithHints(kid);
  await expect(kid.locator(".jardin-msg")).toHaveText("A flower has grown!");
  await kid.click(".jardin-actions .btn-go");
  await kid.click(".jardin-skip");
  await expect(kid.locator(".jardin-msg")).toContainText("The word was");
  expect(await kid.evaluate(() => [...(window.__i18nMissing || [])])).toEqual([]);

  await page.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  await page.goto(`/#/child/${child.id}`);
  await openFolds(page);
  await expect(page.locator(".recre-card")).toContainText("Playtime");
  await expect(page.locator(".recre-card")).toContainText("Opened once");
  await page.locator(".recre-info > summary").click();
  await expect(page.locator(".recre-info")).toContainText("The studies it builds on");
  expect(await page.evaluate(() => [...(window.__i18nMissing || [])])).toEqual([]);
  expect(errors).toEqual([]);
  await kid.close();
});
