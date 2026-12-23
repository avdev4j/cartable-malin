import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs, openFolds } from "./helpers.mjs";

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
  await expect(page.locator("#stats-body")).toContainText("semaine par semaine");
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

test("fiche de l'enfant : un bilan court en haut, le détail replié dessous", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, ids, id } = await setup(page, ["le chat", "la girafe", "le bonbon"]);
  await page.goto(`/#/child/${child.id}`);
  const card = page.locator("#summary-card");
  await expect(card).toContainText("Pas encore assez de réponses pour comparer.");
  await expect(card).toContainText("Prépare une première mission courte");
  await expect(page.locator("#stats-body > .fold[open]")).toHaveCount(0);

  // Trois fois la même sorte d'erreur : le bilan la nomme, donne un exemple et propose une activité.
  for (const play of ["p1", "p2", "p3"]) {
    await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "part-1", play_id: play, words: [
      { word_id: ids[0], success: true, attempts: 1, answer: "Le chat" },
      { word_id: ids[1], success: false, attempts: 2, answer: "La gifare" },
    ] } });
  }
  await page.reload();
  await expect(card).toContainText("Une erreur qui revient : l'ordre des lettres, 3 fois. Par exemple « La gifare » pour « La girafe ».");
  await expect(card).toContainText("Assembler les syllabes");

  // Une partie ouverte le reste quand on revient sur la fiche ; l'impression déplie tout puis referme.
  await page.click("#fold-mistakes > summary");
  await expect(page.locator("#fold-mistakes")).toContainText("Types d'erreurs");
  await page.click("#stats-back");
  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator("#stats-body > .fold[open]")).toHaveCount(1);
  await page.evaluate(() => { window.print = () => { window.openAtPrint = document.querySelectorAll("#stats-body details:not([open]):not(.recre-info)").length; window.dispatchEvent(new Event("afterprint")); }; });
  await page.click("text=🖨 Imprimer le bilan");
  expect(await page.evaluate(() => window.openAtPrint)).toBe(0);
  await expect(page.locator("#stats-body > .fold[open]")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("bilan court : ce qui progresse et ce qui bloque, d'après les chiffres", async ({ page }) => {
  await page.goto("/");
  const run = (recent, over = {}) => page.evaluate(async ([r, o]) => {
    const { summaryOf } = await import("/js/summary.js");
    const zero = { n: 0, ok: 0, alone: 0 }, none = { n: 0, examples: [] };
    const st = { child: { name: "Léo", mirror_colors: true }, boxes: Array.from({ length: 5 }, () => ({ n: 0 })), due_today: 0, mult_due_today: 0, ...o };
    return summaryOf({ ...st, recent: { last_at: Date.now() - (r.days || 0) * 86400000, words: { now: zero, before: zero }, sums: { now: zero, before: zero },
      errors: { order: none, mirror: none, sound: none, length: none, other: none }, ops: { add: zero, sub: zero }, tables: [], tags: [], missed: [], phrases: zero, homophones: zero, feeling: null, ...r } });
  }, [recent, over]);
  const part = (n, ok, alone = ok) => ({ n, ok, alone });

  let s = await run({ words: { now: part(40, 36, 32), before: part(40, 34, 20) } });
  expect(s.good).toEqual(["Mots réussis sans aide : 80 % ces 4 dernières semaines, contre 50 % avant."]);
  expect(s.hard).toEqual([]);
  expect(s.next).toEqual(["Continue comme ça : quelques minutes, plusieurs fois par semaine."]);
  // Plus d'ampoule, autant de mots trouvés : ce n'est pas un recul.
  expect((await run({ words: { now: part(40, 40, 8), before: part(40, 32, 32) } })).hard).toEqual([]);
  // Trop peu de réponses avant : pas de comparaison.
  s = await run({ words: { now: part(40, 36), before: part(5, 1) } });
  expect([s.good, s.compared, s.enough]).toEqual([[], false, true]);
  s = await run({ sums: { now: part(40, 24), before: part(40, 36) }, tables: [{ table: 2, n: 9, ok: 9, sure: true }, { table: 5, n: 9, ok: 9, sure: true }, { table: 7, n: 20, ok: 8, sure: false }] });
  expect(s.good).toEqual(["Les tables de 2 et 5 sont presque toujours justes."]);
  expect(s.hard).toEqual(["Moins de calculs justes : 60 % ces 4 dernières semaines, contre 90 % avant.", "La table de 7 : 40 % de calculs justes."]);
  expect(s.next[1]).toContain("Pour la table de 7");
  // Couleurs déjà allumées : le conseil change. Une classe n'est pas une famille difficile.
  s = await run({ errors: { order: part(0, 0), mirror: { n: 4, examples: [{ text: "le bonbon", answer: "Le bondon" }] }, sound: part(0, 0), length: part(0, 0), other: part(0, 0) }, tags: [{ tag: "CE1", n: 20, ok: 2 }] });
  expect(s.hard).toHaveLength(1);
  expect(s.next).toEqual(["Pour les lettres miroir : une mission « Le bon mot parmi 3 » avec ces mots."]);
  s = await run({ days: 10, phrases: part(12, 3) });
  expect(s.hard[0]).toContain("Les phrases à remettre dans l'ordre : 25 %");
  expect(s.next[0]).toContain("Rien de joué depuis une semaine");
});
