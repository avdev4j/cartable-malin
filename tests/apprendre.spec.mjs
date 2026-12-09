import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs } from "./helpers.mjs";

async function setup(page, texts, extra = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = texts.map((t) => words.find((w) => w.text === t).id);
  const { id } = await (await page.request.post("/api/sessions", {
    data: { child_id: child.id, mode: "immediate", level: "normal", review: false, word_ids: ids, name: "Test", ...extra },
  })).json();
  return { child, ids, id };
}

test("au clavier : taper les lettres puis Entrée", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await setup(page, ["le chat"]);
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(500);
  for (const k of ["c", "h", "a", "t"]) await page.keyboard.press(k);
  await expect(page.locator("#validate-btn")).toBeEnabled();
  await page.keyboard.press("Backspace");
  await expect(page.locator("#validate-btn")).toBeDisabled();
  await page.keyboard.press("t");
  await page.keyboard.press("Enter");
  await expect(page.locator("#feedback")).toHaveClass(/good/);
  expect(errors).toEqual([]);
});

test("option : recomposer aussi l'article", async ({ page }) => {
  const { id } = await setup(page, ["la girafe"], { article: true });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot")).toHaveCount(8); // l a + g i r a f e
  const { id: id2 } = await (await page.request.post("/api/sessions", {
    data: { child_id: (await (await page.request.get("/api/children")).json())[0].id, word_ids: (await (await page.request.get(`/api/sessions/${id}`)).json()).lists[0].words.map((w) => w.id) },
  })).json();
  await page.goto(`/#/play/${id2}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot")).toHaveCount(6); // g i r a f e
});

test("boîtes de révision, mission du jour et stats détaillées", async ({ page, browser }) => {
  const { child, ids, id } = await setup(page, ["le chat", "la girafe", "le bonbon"]);
  // le chat : réussi du premier coup ; la girafe : lettres inversées ; le bonbon : b/d confondus.
  await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "part-1", play_id: "p1", words: [
    { word_id: ids[0], success: true, attempts: 1, answer: "Le chat" },
    { word_id: ids[1], success: false, attempts: 2, answer: "La gifare" },
    { word_id: ids[2], success: false, attempts: 2, answer: "Le donbon" },
  ] } });
  const st = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(st.boxes.map((b) => b.n)).toEqual([2, 1, 0, 0, 0]);
  expect(st.errors.order.n).toBe(1);
  expect(st.errors.mirror.n).toBe(1);
  expect(st.timeline.at(-1).n).toBe(3);
  // Les mots ratés sont à revoir aujourd'hui (boîte 1 = demain : on avance la date pour le test).
  expect(st.due_today).toBe(0);

  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator("#stats-body")).toContainText("Types d'erreurs");
  await expect(page.locator("#stats-body")).toContainText("Lettres miroir");
  await expect(page.locator("#stats-body")).toContainText("Semaine par semaine");
  await expect(page.locator("#stats-body")).toContainText("Boîte 1");
});

test("créer une mission depuis un tag", async ({ page }) => {
  acceptDialogs(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/tags");
  await page.click("text=✏️ Ouvrir >> nth=0");
  await page.click("text=🎯 Créer une mission");
  await expect(page.locator("#session-form")).toBeVisible();
  expect(await page.locator("#session-chosen .picked-word").count()).toBeGreaterThan(0);
});
