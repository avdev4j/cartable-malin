// Playtime: the action games (The Road… and The Rocket…), one app for words and one for sums.
// The games are drawn in a canvas; the answers also exist as buttons (keyboard, screen readers),
// which makes it possible to play here without aiming.
import { expect } from "@playwright/test";
import { test, signup, trackErrors } from "./helpers.mjs";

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

/** Answers all the steps of the current item right (one per letter for The Letter Road). */
async function solveItem(kid) {
  for (let i = 0; i < 200 && !(await kid.locator(".action-next").count()); i++) {
    if (await kid.locator('.action-answer[data-ok="1"]:not(:disabled)').count()) await answer(kid, true);
    else await kid.waitForTimeout(150);
  }
}

test("Playtime: The Sum Rocket, one planet per sum found, without a score", async ({ page, browser }, testInfo) => {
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
  // A wrong answer: another rock can be aimed at, nothing is lost.
  await answer(kid, false);
  await expect(kid.locator(".action-msg")).toHaveText("Pas ce rocher. Vise un autre.");
  await expect(kid.locator('.action-answer[data-ok="0"]:disabled')).toHaveCount(1);
  await answer(kid, true);
  await expect(kid.locator(".action-msg")).toHaveText("Une planète de plus !");
  await expect(kid.locator(".arcade-calc")).toHaveText(`3 × ${b} = ${3 * b}`);
  await expect(kid.locator("#screen-app").locator(".stars, .score")).toHaveCount(0);

  // Pause and speed.
  await kid.click(".action-next");
  await kid.click(".action-pause");
  await expect(kid.getByText("C'est la pause.")).toBeVisible();
  await kid.locator(".action-overlay .btn-go").click();
  await kid.click('.action-speed[data-speed="slow"]');
  await expect(kid.locator('.action-speed[data-speed="slow"]')).toHaveAttribute("aria-pressed", "true");

  // One sum skipped, then the others.
  await kid.click(".action-skip");
  await expect(kid.locator(".action-msg")).toContainText("C'était");
  for (let i = 2; i < 10; i++) {
    await kid.click(".action-next");
    await solveItem(kid);
  }
  await kid.click(".action-next");
  await expect(kid.locator(".arcade-end")).toContainText("Ta galaxie a grandi.");
  await expect(kid.locator(".arcade-end .arcade-planet")).toHaveCount(9);

  // The galaxy, the speed and the chosen table are kept.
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

test("Playtime: The Letter Road, the word letter by letter, then a postcard", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.2.2", { pace: "manual", calm: true });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre/course-mots");
  await expect(kid.getByText("Pas encore de carte postale")).toBeVisible();
  await kid.click(".action-start");
  await expect(kid.locator(".arcade-hole.current")).toHaveCount(1);
  // With the keyboard: the arrows steer the car (without making it leave the game).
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

test("Playtime: The Word Rocket and The Sum Road in English, with no text forgotten", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.2.3", { lang: "en", pace: "manual" });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre");
  await expect(kid.getByText("The Word Rocket")).toBeVisible();
  await kid.goto("/#/kid/recre/fusee-mots");
  await expect(kid.locator("#app-title")).toContainText("The Word Rocket");
  await kid.click(".action-start");
  await expect(kid.locator(".action-answer")).toHaveCount(3);
  // The game really runs: we fire a few shots into space.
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

test("Playtime: for real, the car goes under a gate and the rocket shoots a rock", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.2.4", { pace: "manual" });
  const errors = trackErrors(kid);
  // The road: without touching anything, the car drives to the first gate and goes under one of the panels.
  await kid.goto("/#/kid/recre/course-calcul");
  await kid.getByRole("button", { name: "Additions" }).click();
  await kid.click('.action-speed[data-speed="fast"]');
  // The road is drawn in 3D, in a WebGL canvas slipped under the game's own.
  await expect(kid.locator(".action-screen canvas.action-gl")).toHaveCount(1);
  await expect(kid.locator(".action-msg")).not.toBeEmpty({ timeout: 20000 });
  // The rocket: we shoot straight ahead, at the middle rock.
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
