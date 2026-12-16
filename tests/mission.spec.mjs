import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs, solveWithHints } from "./helpers.mjs";

test("créer une mission et la jouer jusqu'au bout", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo", avatar: "🐼" } });

  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("#session-forward"); // activité : recomposer le mot, déjà choisie
  for (const w of ["le chat", "la girafe"]) {
    await page.fill("#session-search", w);
    await page.press("#session-search", "Enter");
  }
  await expect(page.locator("#session-chosen .picked-word")).toHaveCount(2);
  await expect(page.locator("#session-novoice")).toContainText("ta voix");
  await page.click("#session-forward"); // dernière page : les réglages
  await page.check('input[name="session-level"][value="help"]', { force: true });
  await page.fill("#session-name", "Test");
  await page.click("#session-form button[type=submit]");
  await expect(page.locator("#toast")).toContainText("Mission créée");

  await page.click("text=▶ Jouer >> nth=0");
  await page.click("#play-intro-start");
  for (let word = 0; word < 2; word++) {
    await solveWithHints(page);
    if (word === 0) await page.waitForTimeout(2200);
  }
  await expect(page.locator("#screen-results, #screen-end").first()).toBeVisible({ timeout: 10000 });
  expect(errors).toEqual([]);
});

test("l'enfant entre avec son code et voit ses missions", async ({ page, browser }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Mia" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  await page.request.post("/api/sessions", { data: { child_id: child.id, mode: "immediate", level: "normal", review: true, word_ids: words.slice(0, 3).map((w) => w.id), name: "Dictée" } });
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { code: "MIA2026" } })).json();
  expect(access_code).toBe("MIA2026");

  const kid = await browser.newPage();
  await kid.goto("/#/enfant");
  // Appareil neuf : le code de famille d'abord (une seule fois), puis le code de l'enfant.
  await kid.fill("#kid-family", family_code);
  await kid.click("#kid-family-form button[type=submit]");
  await kid.click(".kid-letters > summary");
  await kid.fill("#kid-code", "mia 2026");
  await kid.click("#kid-submit");
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  await expect(kid.locator("#kid-sessions")).toContainText("3 mots");
});
