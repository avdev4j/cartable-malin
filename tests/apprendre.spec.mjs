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
  await expect(card).toContainText("Pas encore assez de réponses pour le dire.");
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
  await expect(card).toContainText("L'erreur la plus fréquente : l'ordre des lettres, 3 fois. Par exemple « La gifare » pour « La girafe ».");
  await expect(card).toContainText("Assembler les syllabes");

  // Une partie ouverte le reste quand on revient sur la fiche ; l'impression déplie tout puis referme.
  await page.click("#fold-mistakes > summary");
  await expect(page.locator("#fold-mistakes")).toContainText("Types d'erreurs");
  await page.click("#stats-back");
  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator("#stats-body > .fold[open]")).toHaveCount(1);
  await page.evaluate(() => { window.print = () => { window.openAtPrint = document.querySelectorAll("#stats-body details:not([open])").length; window.dispatchEvent(new Event("afterprint")); }; });
  await page.click("text=🖨 Imprimer le bilan");
  expect(await page.evaluate(() => window.openAtPrint)).toBe(0);
  await expect(page.locator("#stats-body > .fold[open]")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("bilan court : ce qui progresse et ce qui bloque, d'après les chiffres", async ({ page }) => {
  await page.goto("/");
  const run = (over, lang) => page.evaluate(async ([o, l]) => {
    const { summaryOf } = await import("/js/summary.js");
    const { setLang } = await import("/js/i18n.js");
    if (l) await setLang(l);
    const weeks = (list) => list.map(([n, ok], i) => ({ week: i, n, ok, helped: 0 }));
    const none = Array.from({ length: 8 }, () => [0, 0]);
    const err = { n: 0, examples: [] };
    const st = { child: { name: "Léo", settings: {} }, words_played: 80, mults_played: 0, phrases_played: 0, phrases_recent: 0, boxes: Array.from({ length: 5 }, () => ({ n: 0 })),
      by_table: [], by_op: {}, by_tag: [], hardest: [], due_today: 0, mult_due_today: 0, eval_avg: null, errors: { order: err, mirror: err, sound: err, length: err, other: err }, ...o };
    return summaryOf({ ...st, timeline: weeks(o.timeline || none), mult_timeline: weeks(o.mult_timeline || none) });
  }, [over, lang]);
  const week = (n, ok) => Array.from({ length: 4 }, () => [n, ok]);

  let s = await run({ timeline: [...week(10, 5), ...week(10, 8)] });
  expect(s.good).toEqual(["Mots réussis sans aide : 80 % ces 4 dernières semaines, contre 50 % avant."]);
  expect(s.hard).toEqual([]);
  expect(s.next).toEqual(["Continue comme ça : quelques minutes, plusieurs fois par semaine."]);
  // Trop peu de réponses avant : pas de comparaison.
  expect((await run({ timeline: [...week(3, 1), ...week(10, 8)] })).good).toEqual([]);
  s = await run({ mult_timeline: [...week(10, 9), ...week(10, 6)], by_table: [{ table: 7, n: 20, ok: 8 }, { table: 2, n: 20, ok: 20 }, { table: 5, n: 10, ok: 9 }] });
  expect(s.good).toEqual(["Les tables de 2 et 5 sont presque toujours justes."]);
  expect(s.hard).toEqual(["Les calculs sont moins réussis : 60 % ces 4 dernières semaines, contre 90 % avant.", "La table de 7 : 40 % de calculs justes."]);
  expect(s.next[0]).toContain("Pour la table de 7");
});
