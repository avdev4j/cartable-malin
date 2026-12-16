import { test, expect } from "@playwright/test";
import { signup, trackErrors, solveWithHints } from "./helpers.mjs";

/** Une mission « Assembler les syllabes » sur 5 mots du compte. */
async function sylMission(page, data = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const picked = ["la girafe", "le cheval", "la tomate", "le lapin", "la maison"].map((t) => words.find((w) => w.text === t));
  expect(picked.every(Boolean)).toBeTruthy();
  const res = await page.request.post("/api/sessions", {
    data: { child_id: child.id, kind: "syllables", word_ids: picked.map((w) => w.id), name: "Syllabes", level: "help", config: { syl_max: 3 }, ...data },
  });
  expect(res.ok()).toBeTruthy();
  return { child, id: (await res.json()).id };
}

test("syllabes : 5 mots, 3 au plus par écran, donc 3 puis 2", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await sylMission(page);
  const s = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(s.kind).toBe("syllables");
  expect(s.syl_max).toBe(3);
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("5 mots");
  await page.click("#play-intro-start");
  // Premier écran : 3 mots, chacun avec son 🔊, l'article affiché tout fait, les syllabes mélangées.
  await expect(page.locator(".syl-row")).toHaveCount(3);
  await expect(page.locator(".syl-row .btn-listen-small")).toHaveCount(3);
  await expect(page.locator(".syl-row").first().locator(".fixed-char.article")).toHaveText("La");
  await expect(page.locator(".syl-row").first().locator(".syl-slot")).toHaveCount(3); // gi-ra-fe
  await expect(page.locator("#tray .syl-tile")).toHaveCount(3 + 2 + 3); // gi-ra-fe, che-val, to-ma-te
  await expect(page.locator("#progress-text")).toHaveText("1/2");
  // Une erreur d'abord : les syllabes justes restent, les fausses sont marquées.
  await solveWithHints(page);
  await expect(page.locator(".slot.right")).toHaveCount(8);
  await expect(page.locator(".syl-row")).toHaveCount(2, { timeout: 4000 });
  await expect(page.locator("#progress-text")).toHaveText("2/2");
  await solveWithHints(page);
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 4000 });
  await expect(page.locator("#result-list .result-item")).toHaveCount(5);
  // Un résultat par mot dans l'historique.
  const history = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  const play = history.find((p) => p.session_id === id);
  expect(play.groups[0].words).toHaveLength(5);
  expect(errors).toEqual([]);
});

test("syllabes : mode continu, passer un écran, niveau avancé avec syllabes en trop", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await sylMission(page, { mode: "continuous", level: "advanced", config: { syl_max: 2 } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  // 5 mots, 2 au plus : 3 écrans (2, 1, 2).
  await expect(page.locator("#progress-text")).toHaveText("1/3");
  const real = await page.locator(".syl-slot").count();
  expect(await page.locator("#tray .syl-tile").count()).toBeGreaterThan(real);
  await page.click("#skip-btn");
  await expect(page.locator("#progress-text")).toHaveText("2/3");
  // Tout poser dans l'ordre du plateau et valider, sans correction en mode continu.
  for (let screen = 0; screen < 2; screen++) {
    const slots = await page.locator(".syl-slot").count();
    for (let k = 0; k < slots; k++) await page.locator("#tray .syl-tile").first().click();
    await page.click("#validate-btn");
    await page.waitForTimeout(400);
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  await expect(page.locator("#result-list .result-item")).toHaveCount(5);
  expect(errors).toEqual([]);
});

test("syllabes : une étape de parcours, et le réglage dans le formulaire", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id: sylId } = await sylMission(page);
  const s = await (await page.request.get(`/api/sessions/${sylId}`)).json();
  const ids = s.lists.flatMap((l) => l.words.map((w) => w.id));
  const res = await page.request.post("/api/sessions", {
    data: { child_id: child.id, kind: "path", word_ids: ids, name: "Parcours", config: { syl_max: 4, steps: [{ kind: "syllables", level: "help" }, { kind: "spell", level: "normal" }] } },
  });
  expect(res.ok()).toBeTruthy();
  const pathId = (await res.json()).id;
  const step = await (await page.request.get(`/api/sessions/${pathId}`)).json();
  expect(step.kind).toBe("syllables");
  expect(step.syl_max).toBe(4);
  await page.goto(`/#/play/${pathId}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".syl-row")).toHaveCount(3); // 5 mots, 4 au plus : 3 puis 2
  // Le formulaire montre le réglage quand une étape fait assembler des syllabes.
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await expect(page.locator("#session-syl-field")).toBeHidden();
  await page.click('.kind-choice:has-text("Assembler les syllabes")');
  await page.click("#session-forward");
  await page.fill("#session-search", "le chat");
  await page.press("#session-search", "Enter");
  await page.click("#session-forward");
  await expect(page.locator("#session-syl-field")).toBeVisible();
  await expect(page.locator("#session-syl-max")).toHaveValue("3");
  expect(errors).toEqual([]);
});
