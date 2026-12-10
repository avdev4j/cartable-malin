import { test, expect } from "@playwright/test";
import { signup, trackErrors, solveWithHints } from "./helpers.mjs";

async function mission(page, data) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = (data.texts || []).map((t) => words.find((w) => w.text === t).id);
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Test", review: false, ...data } });
  expect(res.ok()).toBeTruthy();
  return { child, id: (await res.json()).id };
}
const cap = (t) => t.charAt(0).toLocaleUpperCase("fr-FR") + t.slice(1);

test("tables de multiplication : 3 réponses, la bonne fait avancer", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", config: { tables: [3], count: 10 } });
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("10 calculs");
  await page.click("#play-intro-start");
  for (let i = 0; i < 10; i++) {
    const prompt = await page.locator("#prompt").textContent();
    const [, a, b] = /(\d+) × (\d+)/.exec(prompt);
    await expect(page.locator(".choice-answer")).toHaveCount(3);
    if (i === 0) {
      // Une mauvaise réponse d'abord : elle est barrée et marquée ✗.
      const wrong = page.locator(".choice-answer").filter({ hasNotText: new RegExp(`^${a * b}$`) }).first();
      await wrong.click();
      await expect(wrong).toHaveClass(/wrong/);
    }
    await page.locator(".choice-answer", { hasText: new RegExp(`^${a * b}$`) }).click();
    await page.waitForTimeout(1700);
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  await expect(page.locator("#sticker-new")).toContainText("Nouvel autocollant");
  expect(errors).toEqual([]);
});

test("tables : écrire le résultat au pavé de chiffres", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", config: { tables: [4], count: 10, mult_mode: "type" } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".choice-answer")).toHaveCount(0);
  for (let i = 0; i < 10; i++) {
    const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
    if (i === 0) {
      await page.locator(".num-key", { hasText: /^0$/ }).click();
      await page.locator(".num-ok").click();
      await expect(page.locator(".num-entry")).toHaveClass(/wrong/);
    }
    for (const d of String(a * b)) await page.locator(".num-key", { hasText: new RegExp(`^${d}$`) }).click();
    await expect(page.locator(".num-entry")).toHaveText(String(a * b));
    await page.locator(".num-ok").click();
    await expect(page.locator("#prompt")).toHaveText(`${a} × ${b} = ${a * b}`);
    await page.waitForTimeout(1700);
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  expect(errors).toEqual([]);
});

test("tables : construire des groupes d'objets", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", config: { tables: [2], count: 10, mult_mode: "build" } });
  const payload = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(payload.mult_mode).toBe("build");
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  for (let i = 0; i < 2; i++) {
    const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
    await expect(page.locator(".build-goal")).toContainText(/Fais \d+ \S+ de \d+/);
    for (let g = 0; g < Number(a); g++) {
      await page.locator(".group-add").click();
      const plus = page.locator(".item-pool .drag-item").first();
      if (i === 0 && g === 0) {
        // Glisser-déposer : un objet de la réserve vers le groupe.
        await plus.dragTo(page.locator(".group-drop"));
        await expect(page.locator(".group-drop .drag-item")).toHaveCount(1);
        // Un de trop : on le dit, et le groupe reste ouvert.
        for (let k = 1; k <= Number(b); k++) await plus.click();
        await page.locator(".group-ready").click();
        await expect(page.locator(".group-card.current")).toHaveClass(/wrong/);
        await expect(page.locator("#feedback")).toContainText(`Il faut ${b}`);
        await page.locator(".group-drop .drag-item").first().dragTo(page.locator(".item-pool"));
        await expect(page.locator(".group-drop .drag-item")).toHaveCount(Number(b));
      } else for (let k = 0; k < Number(b); k++) await plus.click();
      await page.locator(".group-ready").click();
      await expect(page.locator(".groups-done .group-card.ok")).toHaveCount(g + 1);
    }
    await expect(page.locator("#prompt")).toHaveText(`${a} × ${b} = ${a * b}`);
    await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
    await page.waitForTimeout(4400);
  }
  // Passer un calcul : les groupes complets sont montrés.
  const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  await page.click("#skip-btn");
  await expect(page.locator(".groups-done .group-card.ok")).toHaveCount(Number(a));
  await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
  expect(errors).toEqual([]);
});

test("le bon mot parmi 3", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "choose", texts: ["le chat", "la girafe"] });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const payload = await (await page.request.get(`/api/sessions/${id}`)).json();
  for (const w of payload.lists[0].words) {
    await expect(page.locator(".choice-answer")).toHaveCount(3);
    await page.locator(".choice-answer", { hasText: new RegExp(`^${cap(w.text)}$`) }).click();
    await page.waitForTimeout(1700);
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  expect(errors).toEqual([]);
});

test("lettres manquantes : une partie des lettres est déjà posée", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "missing", level: "help", texts: ["la girafe"] });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const given = await page.locator(".slot.given").count();
  expect(given).toBeGreaterThan(0);
  expect(await page.locator("#tray .tile").count()).toBe(6 - given);
  await solveWithHints(page);
  await expect(page.locator("#feedback")).toHaveClass(/good/);
  expect(errors).toEqual([]);
});

test("l'album d'autocollants de l'enfant", async ({ page, browser }) => {
  const { child, id } = await mission(page, { texts: ["le chat"] });
  const words = await (await page.request.get("/api/words")).json();
  await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "part-1", words: [{ word_id: words.find((w) => w.text === "le chat").id, success: true, attempts: 1 }] } });
  await page.request.post(`/api/children/${child.id}/access`, { data: { code: "ALBUM2026" } });
  const kid = await browser.newPage();
  await kid.goto("/#/enfant/ALBUM2026");
  await expect(kid.locator("#kid-album")).toContainText("1 autocollant");
  await expect(kid.locator("#kid-album .sticker:not(.next)")).toHaveCount(1);
});

test("créer une mission de tables depuis le formulaire", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click('.kind-choice:has-text("Tables")');
  await page.click('.table-choice:has-text("× 7")');
  await expect(page.locator("#session-create")).toBeEnabled();
  await page.click("#session-create");
  await expect(page.locator("#sessions-by-child")).toContainText("Tables de 2, 7");
});

test("fin de mission : pas d'enchaînement, la mission du jour se teste depuis la fiche", async ({ page }) => {
  const { child, id } = await mission(page, { texts: ["le chat"], level: "help" });
  const words = await (await page.request.get("/api/words")).json();
  const other = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [words.find((w) => w.text === "la girafe").id] } })).json();
  await page.request.post(`/api/sessions/${other.id}/results`, { data: { list_id: "part-1", words: [{ word_id: words.find((w) => w.text === "la girafe").id, success: false, attempts: 2 }] } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await solveWithHints(page);
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 5000 });
  await expect(page.locator("#next-btn")).toHaveText("🏁 Terminer");
  await page.click("#next-btn");
  await expect(page.locator("#screen-end")).toBeVisible();

  // Les mots ratés ou aidés reviennent demain : « Passer au lendemain » la met dans la mission du jour.
  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator("#stats-body")).toContainText("Rien à revoir aujourd'hui");
  await page.click("text=⏩ Passer au lendemain");
  // La girafe (ratée) et le chat (réussi avec l'ampoule, donc à revoir aussi).
  await page.click("text=Jouer la mission du jour (2 mots)");
  await expect(page.locator("#play-intro-text")).toContainText("2 mots");
});

test("page Missions : les missions sont rangées sous Mots et Maths", async ({ page }) => {
  const { child } = await mission(page, { kind: "mult", name: "Tables du 3", config: { tables: [3], count: 10 } });
  const words = await (await page.request.get("/api/words")).json();
  await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [words[0].id], name: "Dictée", kind: "spell", review: false } });
  await page.goto("/#/sessions");
  const groups = page.locator("#sessions-by-child .session-group");
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0).locator(".kind-group-title")).toHaveText("Mots");
  await expect(groups.nth(0)).toContainText("Dictée");
  await expect(groups.nth(1).locator(".kind-group-title")).toHaveText("Maths");
  await expect(groups.nth(1)).toContainText("Tables du 3");
  if (process.env.SHOT) await groups.first().locator("xpath=..").screenshot({ path: process.env.SHOT });
});
