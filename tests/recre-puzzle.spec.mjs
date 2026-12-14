// La Récré : les puzzles (Le Puzzle des mots, Le Puzzle des calculs), dessinés dans un canvas.
// Les pièces et les cases existent aussi en boutons (clavier, lecteurs d'écran) : les tests s'en servent,
// et glissent aussi une vraie pièce au doigt dans le canvas.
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

/** Pose une bonne pièce sur une case ouverte, avec les boutons (pièce, puis case). */
async function placeOne(kid) {
  const slot = kid.locator(".puzzle-slot-btn").first();
  const v = await slot.getAttribute("data-v");
  await kid.locator(`.puzzle-piece-btn[data-v="${v}"]`).first().dispatchEvent("click");
  await slot.dispatchEvent("click");
}

async function placeAll(kid) {
  await expect(kid.locator(".puzzle-slot-btn").first()).toBeAttached();
  for (let i = 0; i < 40 && (await kid.locator(".puzzle-slot-btn").count()); i++) await placeOne(kid);
}

test("La Récré : Le Puzzle des calculs, chaque résultat sur son calcul, puis l'image dans l'album", async ({ page, browser }, testInfo) => {
  const { child, kid } = await kidPage(page, browser, testInfo, "10.0.3.1");
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre");
  await expect(kid.getByText("Le Puzzle des calculs")).toBeVisible();
  await kid.goto("/#/kid/recre/puzzle-calcul");
  await expect(kid.getByText("Ton album est encore vide")).toBeVisible();
  await kid.getByRole("button", { name: "Tables" }).click();
  await kid.getByRole("button", { name: "Table de 3" }).click();
  await expect(kid.locator("canvas.puzzle-canvas")).toBeVisible();
  await expect(kid.locator(".puzzle-slot-btn")).toHaveCount(9);
  await expect(kid.locator(".puzzle-piece-btn")).toHaveCount(9);
  const calcs = await kid.locator(".puzzle-slot-btn").allTextContents();
  for (const c of calcs) expect(c).toMatch(/^3 × \d+$/);
  // Les résultats sont tous différents : chaque pièce n'a qu'une place.
  const values = await kid.locator(".puzzle-piece-btn").evaluateAll((bs) => bs.map((b) => b.dataset.v));
  expect(new Set(values).size).toBe(9);

  // Une pièce sur le mauvais calcul : elle revient dans le bac, rien n'est perdu.
  const slot = kid.locator(".puzzle-slot-btn").first();
  const v = await slot.getAttribute("data-v");
  await kid.locator(`.puzzle-piece-btn:not([data-v="${v}"])`).first().dispatchEvent("click");
  await slot.dispatchEvent("click");
  await expect(kid.locator(".puzzle-msg")).toHaveText("Pas sur ce calcul. La pièce est revenue dans le bac.");
  await expect(kid.locator(".puzzle-piece-btn")).toHaveCount(9);

  // Au doigt : on glisse une vraie pièce du bac jusqu'à sa case.
  const box = await kid.locator("canvas.puzzle-canvas").boundingBox();
  const spots = await kid.evaluate(() => document.getElementById("app-root").__puzzle.spots());
  const target = spots.slots[0];
  const piece = spots.pieces.find((p) => p.v === target.v);
  await kid.mouse.move(box.x + piece.x, box.y + piece.y);
  await kid.mouse.down();
  await kid.mouse.move(box.x + (piece.x + target.x) / 2, box.y + (piece.y + target.y) / 2, { steps: 5 });
  await kid.mouse.move(box.x + target.x, box.y + target.y, { steps: 5 });
  await kid.mouse.up();
  await expect(kid.locator(".puzzle-slot-btn")).toHaveCount(8);
  await expect(kid.locator(".puzzle-msg")).toHaveText(`${calcs[0]} = ${target.v}`);

  // Une aide, puis le reste.
  await kid.click(".puzzle-hint");
  await expect(kid.locator(".puzzle-slot-btn")).toHaveCount(7);
  await placeAll(kid);
  await expect(kid.locator(".puzzle-end")).toContainText("Le puzzle est fini");
  await expect(kid.locator(".puzzle-end .puzzle-album-item")).toHaveCount(1);
  await expect(kid.locator("#screen-app").locator(".stars, .score")).toHaveCount(0);

  // L'album et le choix de la table sont gardés.
  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/puzzle-calcul");
  await expect(kid.locator(".puzzle-album-item")).toHaveCount(1);
  await expect(kid.locator(".arcade-picker .btn.current")).toHaveCount(1);
  // La pièce posée avec l'aide ne compte pas comme un calcul travaillé.
  await expect.poll(async () => {
    const apps = await (await page.request.get(`/api/children/${child.id}/apps`)).json();
    return (apps.find((a) => a.app_id === "puzzle-calcul") || {}).items;
  }).toBe(8);
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : Le Puzzle des mots, une rangée par mot, lettre après lettre", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.3.2", { pace: "manual", calm: true });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre/puzzle-mots");
  await kid.click(".puzzle-start");
  await expect(kid.locator(".arcade-hole.current")).toHaveCount(1);
  const holes = await kid.locator(".arcade-hole").count();
  await expect(kid.locator(".puzzle-slot-btn")).toHaveCount(holes);
  // Une lettre au mauvais endroit revient dans le bac.
  const slots = await kid.locator(".puzzle-slot-btn").evaluateAll((bs) => bs.map((b) => b.dataset.v));
  const wrongAt = slots.findIndex((v) => v !== slots[0]);
  if (wrongAt > 0) {
    await kid.locator(`.puzzle-piece-btn[data-v="${slots[wrongAt]}"]`).first().dispatchEvent("click");
    await kid.locator(".puzzle-slot-btn").first().dispatchEvent("click");
    await expect(kid.locator(".puzzle-msg")).toHaveText("Pas cette lettre ici. La pièce est revenue dans le bac.");
  }
  await placeAll(kid);
  await expect(kid.locator(".arcade-hole")).toHaveCount(0);
  await expect(kid.locator(".puzzle-msg")).toHaveText("Le mot est complet !");
  await expect(kid.locator(".action-count")).toHaveText(/^Mot 1 sur \d$/);
  const n = Number((await kid.locator(".action-count").textContent()).match(/sur (\d)/)[1]);
  // Les mots suivants : un passé, les autres posés.
  for (let w = 1; w < n; w++) {
    await kid.click(".puzzle-next-btn");
    await expect(kid.locator(".action-count")).toHaveText(`Mot ${w + 1} sur ${n}`);
    if (w === 1) {
      await kid.click(".puzzle-skip");
      await expect(kid.locator(".puzzle-msg")).toContainText("Le mot était");
    } else {
      await placeAll(kid);
    }
  }
  await expect(kid.locator(".puzzle-end")).toContainText("Le puzzle est fini");
  await expect(kid.locator(".puzzle-end .puzzle-album-item")).toHaveCount(1);
  // Un autre puzzle : une autre image.
  await kid.click(".puzzle-again");
  await expect(kid.locator(".puzzle-start")).toBeVisible();
  expect(errors).toEqual([]);
  await kid.close();
});

test("La Récré : les puzzles en anglais, sans texte oublié", async ({ page, browser }, testInfo) => {
  const { kid } = await kidPage(page, browser, testInfo, "10.0.3.3", { lang: "en", pace: "manual" });
  const errors = trackErrors(kid);
  await kid.goto("/#/kid/recre");
  await expect(kid.getByText("The Word Puzzle")).toBeVisible();
  await kid.goto("/#/kid/recre/puzzle-mots");
  await expect(kid.locator("#app-title")).toContainText("The Word Puzzle");
  await kid.click(".puzzle-start");
  await placeAll(kid);
  await expect(kid.locator(".puzzle-msg")).toHaveText("The word is done!");
  await kid.click(".puzzle-next-btn");
  await kid.click(".puzzle-skip");
  await expect(kid.locator(".puzzle-msg")).toContainText("The word was");

  await kid.goto("/#/kid/recre");
  await kid.goto("/#/kid/recre/puzzle-calcul");
  await kid.getByRole("button", { name: "Additions" }).click();
  await placeAll(kid);
  await expect(kid.locator(".puzzle-end")).toContainText("The puzzle is done");
  expect(await kid.evaluate(() => [...(window.__i18nMissing || [])])).toEqual([]);
  expect(errors).toEqual([]);
  await kid.close();
});
