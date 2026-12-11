// La Récré : les jeux d'arcade (La Route… et La Fusée…), une appli pour les mots et une pour les calculs.
import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

async function kidPage(page, browser, testInfo, ip, settings = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Lou", settings } })).json();
  const { access_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": ip } });
  if (settings.lang === "en") await kid.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  expect((await kid.request.post("/api/kid/login", { data: { code: access_code } })).ok()).toBeTruthy();
  return { child, kid };
}

/** Tente les cibles une à une jusqu'à la bonne : une mauvaise se grise, sans rien perdre. */
async function answer(kid) {
  for (let i = 0; i < 3; i++) {
    const free = kid.locator(".arcade-target:not(:disabled)");
    if (!(await free.count())) return;
    const lane = await free.first().getAttribute("data-lane");
    // Les rochers flottent doucement et ne sont jamais tout à fait immobiles : on envoie le clic à la cible.
    await kid.locator(`.arcade-target[data-lane="${lane}"]`).dispatchEvent("click");
    // Juste ou pas, la cible choisie ne se choisit plus.
    await expect(kid.locator(`.arcade-target[data-lane="${lane}"]`)).toBeDisabled();
    if (await kid.locator(".arcade-target.right").count()) return;
  }
}

test("La Récré : La Fusée des calculs, une planète par calcul trouvé, sans score", async ({ page, browser }, testInfo) => {
  const { child, kid } = await kidPage(page, browser, testInfo, "10.0.2.1", { pace: "manual", calm: true });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre");
  await expect(kid.locator(".recre-app")).toHaveCount(5);
  await kid.goto("/#/kid/recre/fusee-calcul");
  await expect(kid.getByText("Ta galaxie attend sa première planète")).toBeVisible();
  await kid.getByRole("button", { name: "Tables" }).click();
  await kid.getByRole("button", { name: "Table de 3" }).click();
  await expect(kid.locator(".arcade-calc")).toContainText(/^3 × \d+ = \?$/);
  // Le bon résultat est parmi les 3 rochers.
  const calc = await kid.locator(".arcade-calc").textContent();
  const [, b] = calc.match(/3 × (\d+)/);
  await expect(kid.getByRole("button", { name: `Rocher ${3 * Number(b)}`, exact: true })).toBeVisible();
  // Une mauvaise réponse se grise, le jeu attend.
  const wrongs = kid.locator(".arcade-target").filter({ hasNotText: new RegExp(`^${3 * Number(b)}$`) });
  await wrongs.first().click();
  await expect(kid.locator(".arcade-target.wrong")).toHaveCount(1);
  await expect(kid.locator(".arcade-msg")).toHaveText("Pas ce rocher. Essaie un autre.");
  // Au clavier : les flèches bougent la fusée sur un rocher, Entrée tire.
  await kid.getByRole("button", { name: `Rocher ${3 * Number(b)}`, exact: true }).focus();
  await kid.keyboard.press("Enter");
  await expect(kid.locator(".arcade-msg")).toHaveText("Une planète de plus !");
  await expect(kid.locator(".arcade-calc")).toHaveText(`3 × ${b} = ${3 * Number(b)}`);
  await expect(kid.locator(".arcade-planet")).toHaveCount(1);
  await expect(kid.locator("#screen-app").locator(".stars, .score")).toHaveCount(0);

  // Les 9 autres calculs (un passé), puis la fin de la partie.
  await kid.click(".arcade-next");
  await kid.click(".arcade-skip");
  await expect(kid.locator(".arcade-msg")).toContainText("C'était");
  for (let i = 2; i < 10; i++) {
    await kid.click(".arcade-next");
    await answer(kid);
  }
  await kid.click(".arcade-next");
  await expect(kid.locator(".arcade-end")).toContainText("Ta galaxie a grandi.");
  await expect(kid.locator(".arcade-planet")).toHaveCount(9);

  // La galaxie et le choix de la table sont gardés.
  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/fusee-calcul");
  await expect(kid.locator(".arcade-planet")).toHaveCount(9);
  await expect(kid.getByRole("button", { name: "Tables" })).toBeVisible();

  const apps = await (await page.request.get(`/api/children/${child.id}/apps`)).json();
  expect(apps.find((a) => a.app_id === "fusee-calcul")).toEqual(expect.objectContaining({ items: 9 }));
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : La Route des lettres, le mot lettre après lettre, puis une carte postale", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.2.2", { pace: "manual", calm: true });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre/course-mots");
  await expect(kid.getByText("Pas encore de carte postale")).toBeVisible();
  await expect(kid.locator(".arcade-hole.current")).toHaveCount(1);
  // ◀ ▶ et 🏁 Foncer : la voiture choisit une route.
  await kid.click(".arcade-left");
  await kid.click(".arcade-go");
  await expect(kid.locator(".arcade-target.right, .arcade-target.wrong")).toHaveCount(1);
  // Le premier mot en entier, lettre après lettre ; les autres sont passés.
  for (let i = 0; i < 80 && !(await kid.locator(".arcade-next").count()); i++) {
    // Entre deux lettres, les routes repartent toutes seules.
    if (await kid.locator(".arcade-target:not(:disabled)").count()) await answer(kid);
    else await kid.waitForTimeout(200);
  }
  await expect(kid.locator(".arcade-hole")).toHaveCount(0);
  await expect(kid.locator(".arcade-msg")).toHaveText("Bonne route !");
  for (let w = 0; w < 10; w++) {
    if (w > 0) await kid.click(".arcade-skip");
    await kid.click(".arcade-next");
  }
  await expect(kid.locator(".arcade-end")).toContainText("Arrivée");
  await expect(kid.locator(".arcade-card")).toHaveCount(1);
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : La Fusée des mots et La Route des calculs en anglais, sans texte oublié", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.2.3", { lang: "en", pace: "manual" });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre");
  await expect(kid.getByText("The Word Rocket")).toBeVisible();
  await kid.goto("/#/kid/recre/fusee-mots");
  await expect(kid.locator("#app-title")).toContainText("The Word Rocket");
  await expect(kid.locator(".arcade-target")).toHaveCount(3);
  await answer(kid);
  await expect(kid.locator(".arcade-msg")).toHaveText("One more planet!");
  await kid.click(".arcade-next");
  await kid.click(".arcade-skip");
  await expect(kid.locator(".arcade-msg")).toContainText("It was");

  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/course-calcul");
  await kid.getByRole("button", { name: "Additions" }).click();
  await answer(kid);
  await expect(kid.locator(".arcade-msg")).toHaveText("Right road!");
  expect(await kid.evaluate(() => [...(window.__i18nMissing || [])])).toEqual([]);
  expect(errors).toEqual([]);
  await kid.close();
});
