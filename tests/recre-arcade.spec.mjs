// La Récré : les jeux d'action (La Route… et La Fusée…), une appli pour les mots et une pour les calculs.
// Les jeux sont dessinés dans un canvas ; les réponses existent aussi en boutons (clavier, lecteurs d'écran),
// ce qui permet de jouer ici sans viser.
import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

async function kidPage(page, browser, testInfo, ip, settings = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Lou", settings } })).json();
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": ip } });
  if (settings.lang === "en") await kid.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  return { child, kid };
}

const answer = (kid, ok) => kid.locator(`.action-answer[data-ok="${ok ? 1 : 0}"]:not(:disabled)`).first().dispatchEvent("click");

/** Répond juste à toutes les étapes de l'objet en cours (une par lettre pour La Route des lettres). */
async function solveItem(kid) {
  for (let i = 0; i < 200 && !(await kid.locator(".action-next").count()); i++) {
    if (await kid.locator('.action-answer[data-ok="1"]:not(:disabled)').count()) await answer(kid, true);
    else await kid.waitForTimeout(150);
  }
}

test("La Récré : La Fusée des calculs, une planète par calcul trouvé, sans score", async ({ page, browser }, testInfo) => {
  const { child, kid } = await kidPage(page, browser, testInfo, "10.0.2.1", { pace: "manual" });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre");
  await expect(kid.locator(".recre-app")).toHaveCount(7);
  await kid.goto("/#/kid/recre/fusee-calcul");
  await expect(kid.getByText("Ta galaxie attend sa première planète")).toBeVisible();
  await kid.getByRole("button", { name: "Tables" }).click();
  await kid.getByRole("button", { name: "Table de 3" }).click();
  await expect(kid.locator(".arcade-calc")).toContainText(/^3 × \d+ = \?$/);
  await expect(kid.locator("canvas.action-canvas")).toBeVisible();
  const calc = await kid.locator(".arcade-calc").textContent();
  const b = Number(calc.match(/3 × (\d+)/)[1]);
  await expect(kid.getByRole("button", { name: `Réponse ${3 * b}`, exact: true })).toHaveCount(1);
  // Une mauvaise réponse : on peut viser un autre rocher, rien n'est perdu.
  await answer(kid, false);
  await expect(kid.locator(".action-msg")).toHaveText("Pas ce rocher. Vise un autre.");
  await expect(kid.locator('.action-answer[data-ok="0"]:disabled')).toHaveCount(1);
  await answer(kid, true);
  await expect(kid.locator(".action-msg")).toHaveText("Une planète de plus !");
  await expect(kid.locator(".arcade-calc")).toHaveText(`3 × ${b} = ${3 * b}`);
  await expect(kid.locator("#screen-app").locator(".stars, .score")).toHaveCount(0);

  // Pause et vitesse.
  await kid.click(".action-next");
  await kid.click(".action-pause");
  await expect(kid.getByText("C'est la pause.")).toBeVisible();
  await kid.locator(".action-overlay .btn-go").click();
  await kid.click('.action-speed[data-speed="slow"]');
  await expect(kid.locator('.action-speed[data-speed="slow"]')).toHaveAttribute("aria-pressed", "true");

  // Un calcul passé, puis les autres.
  await kid.click(".action-skip");
  await expect(kid.locator(".action-msg")).toContainText("C'était");
  for (let i = 2; i < 10; i++) {
    await kid.click(".action-next");
    await solveItem(kid);
  }
  await kid.click(".action-next");
  await expect(kid.locator(".arcade-end")).toContainText("Ta galaxie a grandi.");
  await expect(kid.locator(".arcade-end .arcade-planet")).toHaveCount(9);

  // La galaxie, la vitesse et le choix de la table sont gardés.
  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/fusee-calcul");
  await expect(kid.locator(".arcade-planet")).toHaveCount(9);
  await expect(kid.locator('.action-speed[data-speed="slow"]')).toHaveAttribute("aria-pressed", "true");
  await expect(kid.locator(".arcade-picker .btn.current")).toHaveCount(1);

  await expect.poll(async () => {
    const apps = await (await page.request.get(`/api/children/${child.id}/apps`)).json();
    return (apps.find((a) => a.app_id === "fusee-calcul") || {}).items;
  }).toBe(9);
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : La Route des lettres, le mot lettre après lettre, puis une carte postale", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.2.2", { pace: "manual", calm: true });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre/course-mots");
  await expect(kid.getByText("Pas encore de carte postale")).toBeVisible();
  await kid.click(".action-start");
  await expect(kid.locator(".arcade-hole.current")).toHaveCount(1);
  // Au clavier : les flèches pilotent la voiture (sans la faire sortir du jeu).
  await kid.locator("canvas.action-canvas").focus();
  await kid.keyboard.down("ArrowLeft");
  await kid.waitForTimeout(300);
  await kid.keyboard.up("ArrowLeft");
  await solveItem(kid);
  await expect(kid.locator(".arcade-hole")).toHaveCount(0);
  await expect(kid.locator(".action-msg")).toHaveText("Bonne route !");
  for (let w = 0; w < 10; w++) {
    if (w > 0) await kid.click(".action-skip");
    await kid.click(".action-next");
  }
  await expect(kid.locator(".arcade-end")).toContainText("Arrivée");
  await expect(kid.locator(".arcade-end .arcade-card")).toHaveCount(1);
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
  await kid.click(".action-start");
  await expect(kid.locator(".action-answer")).toHaveCount(3);
  // Le jeu tourne vraiment : on tire quelques coups dans l'espace.
  await kid.locator("canvas.action-canvas").click();
  await kid.keyboard.press("Space");
  await answer(kid, true);
  await expect(kid.locator(".action-msg")).toHaveText("One more planet!");
  await kid.click(".action-next");
  await kid.click(".action-skip");
  await expect(kid.locator(".action-msg")).toContainText("It was");

  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/course-calcul");
  await kid.getByRole("button", { name: "Additions" }).click();
  await answer(kid, true);
  await expect(kid.locator(".action-msg")).toHaveText("Right road!");
  expect(await kid.evaluate(() => [...(window.__i18nMissing || [])])).toEqual([]);
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : en vrai, la voiture passe sous un portique et la fusée tire sur un rocher", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.2.4", { pace: "manual" });
  const errors = trackErrors(kid);
  // La route : sans toucher à rien, la voiture roule jusqu'au premier portique et passe sous l'un d'eux.
  await kid.goto("/#/kid/recre/course-calcul");
  await kid.getByRole("button", { name: "Additions" }).click();
  await kid.click('.action-speed[data-speed="fast"]');
  // La route est dessinée en 3D, dans un canvas WebGL glissé sous celui du jeu.
  await expect(kid.locator(".action-screen canvas.action-gl")).toHaveCount(1);
  await expect(kid.locator(".action-msg")).not.toBeEmpty({ timeout: 20000 });
  // La fusée : on tire droit devant, sur le rocher du milieu.
  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/fusee-calcul");
  await kid.getByRole("button", { name: "Additions" }).click();
  await kid.waitForTimeout(2500);
  await kid.locator("canvas.action-canvas").focus();
  for (let i = 0; i < 6; i++) { await kid.keyboard.press("Space"); await kid.waitForTimeout(250); }
  await expect(kid.locator(".action-msg")).not.toBeEmpty({ timeout: 5000 });
  expect(errors).toEqual([]);
  await kid.close();
});
