// Playtime: games the child can open freely, separate from the missions. The guide can uninstall an app.
import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs, openFolds } from "./helpers.mjs";

/** A guide, a child with a word mission, and the child's page signed in with their code. */
async function setup(page, browser, testInfo, ip, settings = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Lou", settings } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat", "la girafe"].map((t) => words.find((w) => w.text === t).id);
  await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids } });
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  // A separate address: security.spec.mjs blocks the child codes of the usual address on purpose.
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": ip } });
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  return { child, kid };
}

/** Plants the displayed word with the light bulb, seed by seed, then checks. */
async function plantWithHints(kid) {
  for (let i = 0; i < 20 && (await kid.locator(".jardin-plant").isDisabled()); i++) await kid.click(".jardin-hint");
  await kid.click(".jardin-plant");
}

test("Playtime: the child opens the Word Garden, a flower grows and stays in their garden", async ({ page, browser }, testInfo) => {
  const { child, kid } = await setup(page, browser, testInfo, "10.0.1.1", { pace: "manual" });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid");
  await kid.click("#kid-recre-link");
  await expect(kid.locator(".recre-app")).toHaveCount(7);
  await kid.locator(".recre-open").first().click();
  await expect(kid.locator("#app-title")).toContainText("Le Jardin des mots");
  await expect(kid.getByText("Ton jardin est encore vide")).toBeVisible();

  // The words come from the child's missions.
  const words = await (await kid.request.get("/api/kid/apps/words")).json();
  expect(words.words.map((w) => w.text)).toEqual(expect.arrayContaining(["le chat", "la girafe"]));

  // A misplaced seed goes back to the bag, without losing anything.
  const holes = await kid.locator(".jardin-hole").count();
  for (let i = 0; i < holes; i++) await kid.locator(".jardin-bag .jardin-seed").first().click();
  await kid.click(".jardin-plant");
  const msg = await kid.locator(".jardin-msg").textContent();
  if (msg.includes("pas germé")) await plantWithHints(kid);
  await expect(kid.locator(".jardin-msg")).toHaveText("Une fleur a poussé !");
  await expect(kid.locator(".jardin-flower")).toHaveCount(1);
  // No score, no stars.
  await expect(kid.locator("#screen-app").locator(".stars, .score")).toHaveCount(0);

  // The garden is kept: it is still there on coming back.
  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/jardin");
  await expect(kid.locator(".jardin-flower")).toHaveCount(1);

  // The guide sees what the child did, and the missions and reviews don't move.
  // The opening is saved without waiting for the server's answer: we give the request time to arrive.
  const jardinRow = async () => (await (await page.request.get(`/api/children/${child.id}/apps`)).json()).find((a) => a.app_id === "jardin");
  await expect.poll(async () => (await jardinRow()).opens).toBeGreaterThanOrEqual(2);
  expect(await jardinRow()).toEqual(expect.objectContaining({ app_id: "jardin", off: false, items: 1 }));
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.words_played).toBe(0);
  expect(errors).toEqual([]);
  await kid.close();
});

test("Playtime: the guide uninstalls and reinstalls an app for a child", async ({ page, browser }, testInfo) => {
  acceptDialogs(page);
  const { child, kid } = await setup(page, browser, testInfo, "10.0.1.2");
  const errors = trackErrors(page);
  await page.goto(`/#/child/${child.id}`);
  await openFolds(page);
  const card = page.locator(".recre-card");
  // One line per app: we take the Word Garden's.
  const row = card.locator(".recre-guide li").filter({ hasText: "Le Jardin des mots" });
  await expect(card.locator(".recre-guide li")).toHaveCount(7);
  await expect(row).toBeVisible();
  await expect(row.getByText("Pas encore ouvert")).toBeVisible();
  // Explanation sheet: goal, how it is built, studies (with their links), limits.
  await card.getByText("📖 La Récré : pourquoi et comment").click();
  await expect(card.getByRole("heading", { name: "Les études sur lesquelles on s'appuie" })).toBeVisible();
  await expect(card.getByRole("link", { name: /Franceschini et al., 2017/ })).toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5517521");
  await expect(card.locator(".recre-studies li")).toHaveCount(4);
  await row.getByRole("button", { name: "Désinstaller" }).click();
  await expect(row.getByText("désinstallé")).toBeVisible();

  await kid.goto("/#/kid/recre");
  await expect(kid.locator(".recre-app")).toHaveCount(6);
  await expect(kid.getByText("Le Jardin des mots")).toHaveCount(0);
  // The app no longer opens, even with its address, and the child can't save anything in it.
  await kid.goto("/#/kid/recre/jardin");
  await expect(kid).toHaveURL(/#\/kid\/recre$/);
  expect((await kid.request.put("/api/kid/apps/jardin", { data: { data: {} } })).status()).toBe(403);
  // The child can't reinstall it themselves (the guide's route).
  expect((await kid.request.put(`/api/children/${child.id}/apps/jardin`, { data: { off: false } })).status()).toBe(401);

  await row.getByRole("button", { name: "Réinstaller" }).click();
  await expect(row.getByRole("button", { name: "Désinstaller" })).toBeVisible();
  await kid.goto("/#/kid");
  await kid.click("#kid-recre-link");
  await expect(kid.locator(".recre-app")).toHaveCount(7);
  expect(errors).toEqual([]);
  await kid.close();
});

test("Playtime: app id refused, limited data, nothing from another guide", async ({ page, browser }, testInfo) => {
  const { kid } = await setup(page, browser, testInfo, "10.0.1.3");
  expect((await kid.request.put("/api/kid/apps/..%2Fx", { data: {} })).status()).toBe(400);
  expect((await kid.request.put("/api/kid/apps/jardin", { data: { data: { big: "x".repeat(9000) } } })).status()).toBe(413);
  // Another guide does not see this child's apps.
  const other = await browser.newPage({ baseURL: testInfo.project.use.baseURL });
  await signup(other);
  const me = await (await kid.request.get("/api/kid/me")).json();
  expect((await other.request.get(`/api/children/${me.id}/apps`)).status()).toBe(404);
  await other.close();
  await kid.close();
});

test("Playtime: in English, with no text forgotten, with the starter words when there is no mission", async ({ page, browser }, testInfo) => {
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
