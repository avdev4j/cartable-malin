import { test, expect } from "@playwright/test";
import { signup, trackErrors, solveWithHints, openFolds } from "./helpers.mjs";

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
    if (i === 0) {
      // L'enfant a le temps de lire : on ne passe au calcul suivant qu'avec le bouton.
      await page.waitForTimeout(2000);
      await expect(page.locator("#progress-text")).toHaveText("1/10");
    }
    await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
    await page.click("#next-word-btn");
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
    await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
    await page.click("#next-word-btn");
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  expect(errors).toEqual([]);
});

test("tables : remplir un groupe, puis le copier", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", config: { tables: [2], count: 10, mult_mode: "build" } });
  const payload = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(payload.mult_mode).toBe("build");
  expect(payload.mult_order).toBe("groups");
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  for (let i = 0; i < 2; i++) {
    const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
    await expect(page.locator(".build-goal")).toContainText(new RegExp(`Fais ${a} \\S+ de ${b} `));
    const plus = page.locator(".item-pool .drag-item").first();
    if (i === 0) {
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
    // Copier : un groupe de plus à chaque fois, et le total qui monte (2, 4, 6…).
    await expect(page.locator(".groups-done .group-card.ok")).toHaveCount(1);
    await expect(page.locator(".group-uncopy")).toBeDisabled();
    for (let g = 2; g <= Number(a) + (i === 0 ? 1 : 0); g++) {
      await page.locator(".group-copy").click();
      await expect(page.locator(".groups-done .group-card")).toHaveCount(g);
      await expect(page.locator(".group-total").last()).toHaveText(String(g * b));
    }
    if (i === 0) {
      // Une copie de trop : on le dit, et on peut en enlever une.
      await page.locator(".group-done").click();
      await expect(page.locator("#feedback")).toContainText(`Il faut ${a}`);
      await page.locator(".group-uncopy").click();
      await expect(page.locator(".groups-done .group-card")).toHaveCount(Number(a));
    }
    await page.locator(".group-done").click();
    await expect(page.locator("#prompt")).toHaveText(`${a} × ${b} = ${a * b}`);
    await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
    await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
    await page.click("#next-word-btn");
  }
  // Passer un calcul : les groupes complets sont montrés.
  const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  await page.click("#skip-btn");
  await expect(page.locator(".groups-done .group-card.ok")).toHaveCount(Number(a));
  await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
  expect(errors).toEqual([]);
});

test("tables : chaque calcul enchaîne construire, trouver parmi 3 et écrire", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", level: "help",
    config: { tables: [3], count: 3, max: 5, mult_steps: ["type", "build", "choose"], mult_order: "items" } });
  const payload = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(payload.mult_steps).toEqual(["build", "choose", "type"]); // toujours dans cet ordre
  const words = payload.lists.flatMap((l) => l.words);
  expect(words).toHaveLength(3);
  for (const w of words) expect(w.b).toBeLessThanOrEqual(5); // pas plus loin que 3 × 5

  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("Pour chaque calcul");
  await page.click("#play-intro-start");
  const stage = (n) => expect(page.locator("#mult-stages .path-dot").nth(n)).toHaveClass(/now/);
  await expect(page.locator("#mult-stages .path-dot")).toHaveCount(3);
  await stage(0);
  // 1. Construire : « 3 × 4 » se lit ici « 4 groupes de 3 » (réglage de la mission).
  const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  await expect(page.locator(".build-goal")).toContainText(new RegExp(`Fais ${b} \\S+ de ${a} `));
  for (let k = 0; k < Number(a); k++) await page.locator(".item-pool .drag-item").first().click();
  await page.locator(".group-ready").click();
  for (let g = 1; g < Number(b); g++) await page.locator(".group-copy").click();
  await page.locator(".group-done").click();
  await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
  await expect(page.locator("#next-word-btn")).toHaveText("➡ Continuer");
  await page.click("#next-word-btn");
  // 2. Le même calcul, trouver parmi 3, avec l'image d'aide.
  await stage(1);
  await expect(page.locator("#prompt")).toHaveText(`${a} × ${b} = ?`, { timeout: 8000 });
  await expect(page.locator(".choice-answer")).toHaveCount(3);
  await expect(page.locator(".groups-picture")).toBeVisible();
  await page.locator(".choice-answer", { hasText: new RegExp(`^${a * b}$`) }).click();
  await page.click("#next-word-btn");
  // 3. Le même calcul, écrire le résultat.
  await stage(2);
  await expect(page.locator(".num-pad")).toBeVisible({ timeout: 8000 });
  for (const d of String(a * b)) await page.locator(".num-key", { hasText: new RegExp(`^${d}$`) }).click();
  await page.locator(".num-ok").click();
  await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
  await page.click("#next-word-btn");
  // Puis le calcul suivant, qui recommence par la construction.
  await expect(page.locator("#progress-text")).toHaveText("2/3", { timeout: 8000 });
  await stage(0);
  await expect(page.locator(".group-ready")).toBeVisible();
  // Passer un calcul le termine, quelle que soit la façon de jouer.
  await page.click("#skip-btn");
  await page.click("#next-word-btn");
  await expect(page.locator("#progress-text")).toHaveText("3/3", { timeout: 8000 });
  await page.click("#skip-btn");
  await page.click("#next-word-btn");
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 8000 });
  await expect(page.locator("#result-list li")).toHaveCount(3);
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
  const { family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { code: "ALBUM2026" } })).json();
  const kid = await browser.newPage();
  await kid.goto(`/#/enfant/${family_code}/ALBUM2026`);
  await expect(kid.locator("#kid-album")).toContainText("1 autocollant");
  await expect(kid.locator("#kid-album .sticker:not(.next)")).toHaveCount(1);
});

test("créer une mission de tables depuis le formulaire", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click('.kind-choice:has-text("Tables")');
  await page.click("#session-forward");
  await page.click('.table-choice:has-text("× 7")');
  // Les 3 façons de jouer sont cochées ; on en garde au moins une.
  await expect(page.locator("#session-mult-mode input:checked")).toHaveCount(3);
  const box = (n) => page.locator("#session-mult-mode .mode-box").nth(n);
  await box(0).click();
  await box(1).click();
  await expect(page.locator("#session-mult-mode input").nth(2)).toBeDisabled();
  await box(0).click();
  await expect(page.locator("#session-mult-mode input:checked")).toHaveCount(2);
  await page.selectOption("#session-count", "3");
  await page.selectOption("#session-max", "12");
  await expect(page.locator("#session-max-hint")).toContainText("2 × 12");
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("Tables de 2, 7");
  await expect(page.locator("#session-create")).toBeEnabled();
  await page.click("#session-create");
  await expect(page.locator("#sessions-by-child")).toContainText("Tables de 2, 7 · 3 calculs · jusqu'à × 12");
  await expect(page.locator("#sessions-by-child")).toContainText("🧺 → ⌨️ pour chaque calcul");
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
  await openFolds(page);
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

test("première démonstration : le bouton touché pendant qu'elle s'affiche répond bien", async ({ page }) => {
  const { id } = await mission(page, { texts: ["le chat"] });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#feedback")).toContainText("Touche une lettre");
  await page.click("#skip-btn");
  await expect(page.locator("#feedback")).toContainText("Voici le mot");
});

test("petit téléphone : le calcul et toutes les réponses tiennent à l'écran", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const inside = async (sel) => {
    const all = await page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    expect(all.length).toBeGreaterThan(0);
    for (const [left, top, right, bottom] of all) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(360);
      expect(bottom).toBeLessThanOrEqual(640);
    }
  };
  const { id, child } = await mission(page, { kind: "mult", level: "help", config: { tables: [6], count: 3, max: 10, mult_steps: ["build", "choose", "type"] } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  for (let k = 0; k < Number(b); k++) await page.locator(".item-pool .drag-item").first().click();
  await page.locator(".group-ready").click();
  for (let g = 2; g <= Number(a); g++) await page.locator(".group-copy").click();
  await page.locator(".group-done").click();
  await page.click("#next-word-btn");
  // Après les groupes, tout en bas de la page, la question suivante est à l'écran.
  await expect(page.locator(".choice-answer")).toHaveCount(3);
  await inside("#prompt");
  await inside(".choice-answer");
  await page.locator(".choice-answer", { hasText: new RegExp(`^${a * b}$`) }).click();
  await expect(page.locator("#next-word-btn")).toBeVisible();
  await inside("#next-word-btn");
  await page.click("#next-word-btn");
  await expect(page.locator(".num-key")).toHaveCount(12);
  await inside("#prompt");
  await inside(".num-key");
  for (const d of String(a * b)) await page.locator(".num-key", { hasText: d }).click();
  await page.locator(".num-ok").click();
  await expect(page.locator("#next-word-btn")).toBeVisible();
  await inside("#next-word-btn");

  // Soustraction avec aide : les nombres dessinés et les 3 réponses.
  const sub = await (await page.request.post("/api/sessions", { data: { child_id: child.id, name: "Moins", kind: "calc", level: "help", config: { ops: ["sub"], sum_max: 100, count: 3, mult_steps: ["choose"] } } })).json();
  await page.goto(`/#/play/${sub.id}`);
  await page.click("#play-intro-start");
  await inside("#prompt");
  await inside(".nb-picture");
  await inside(".choice-answer");
});

test("téléphone couché : à chaque façon de jouer, le calcul est à l'écran", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  const { id } = await mission(page, { kind: "mult", level: "help", config: { tables: [9], count: 3, max: 10, mult_steps: ["choose"] } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#prompt")).toBeInViewport({ ratio: 1 });
  // Passer depuis le bas de la page : « Continuer » vient à l'écran.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.click("#skip-btn");
  await expect(page.locator("#next-word-btn")).toBeInViewport({ ratio: 1 });
  await page.click("#next-word-btn");
  await expect(page.locator("#progress-text")).toHaveText("2/3");
  await expect(page.locator("#prompt")).toBeInViewport({ ratio: 1 });
});
