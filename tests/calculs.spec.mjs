import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

async function mission(page, kind, config, extra = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, kind, name: "Calculs", config, ...extra } });
  expect(res.ok()).toBeTruthy();
  return { child, id: (await res.json()).id };
}
const words = async (page, id) => (await (await page.request.get(`/api/sessions/${id}`)).json()).lists.flatMap((l) => l.words);
const typeNumber = async (page, n) => { for (const d of String(n)) await page.locator(".num-key", { hasText: new RegExp(`^${d}$`) }).click(); await page.click(".num-ok"); };

test("calculs : additions et soustractions tirées selon les réglages", async ({ page }) => {
  const { child, id } = await mission(page, "calc", { ops: ["add", "sub"], sum_max: 20, count: 30, carry: false });
  const list = await words(page, id);
  expect(list).toHaveLength(30);
  expect(list.filter((w) => w.op === "+")).toHaveLength(15);
  for (const w of list) {
    expect(w.total).toBe(w.op === "+" ? w.a + w.b : w.a - w.b);
    expect(Math.max(w.a, w.b, w.total)).toBeLessThanOrEqual(20);
    expect(w.total).toBeGreaterThan(0);
    if (w.op === "+") expect((w.a % 10) + (w.b % 10)).toBeLessThan(10);
    else expect(w.a % 10).toBeGreaterThanOrEqual(w.b % 10);
  }
  const post = (config) => page.request.post("/api/sessions", { data: { child_id: child.id, kind: "calc", config } });
  expect((await post({ ops: [] })).status()).toBe(400);
  expect((await post({ ops: ["div"] })).status()).toBe(400);
  expect((await post({ ops: ["add"], sum_max: 100000, count: 5000 })).status()).toBe(201); // valeurs inconnues : réglages de départ
});

test("calculs : trouver puis écrire une soustraction, et elle revient dans les calculs du jour", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await mission(page, "calc", { ops: ["sub"], sum_max: 50, count: 3, mult_steps: ["build", "choose", "type"] }, { level: "help" });
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("3 calculs à faire.");
  await page.click("#play-intro-start");
  for (let i = 0; i < 3; i++) {
    const [, a, b] = /(\d+) − (\d+) = \?/.exec(await page.locator("#prompt").textContent());
    await expect(page.locator(".nb-picture")).toBeVisible();
    await expect(page.locator(".choice-answer")).toHaveCount(3);
    await page.locator(".choice-answer", { hasText: new RegExp(`^${a - b}$`) }).click();
    await page.click("#next-word-btn");
    if (i === 0) { await typeNumber(page, a - b === 1 ? 2 : 1); await expect(page.locator(".num-entry")).toHaveClass(/wrong/); }
    await typeNumber(page, a - b);
    await expect(page.locator("#prompt")).toHaveText(`${a} − ${b} = ${a - b}`);
    await page.click("#next-word-btn");
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  await expect(page.locator(".result-choice-good").first()).toHaveText(/^\d+ − \d+ = \d+$/);
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.mults_played).toBe(3);
  expect(stats.by_op.sub).toEqual({ n: 3, ok: 2 });
  expect(stats.mult_boxes.reduce((n, b) => n + b.n, 0)).toBe(3);
  expect(errors).toEqual([]);
});

test("tables à trou : l'enfant trouve le nombre qui manque, l'historique le montre", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await mission(page, "mult", { tables: [7], count: 3, max: 10, hole: true, mult_steps: ["build", "choose", "type"] });
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("tu trouves le nombre qui manque parmi 3, puis tu l'écris");
  await page.click("#play-intro-start");
  await expect(page.locator("#instruction")).toHaveText("Trouve le nombre qui manque.");
  for (let i = 0; i < 3; i++) {
    const [, total] = /^7 × \? = (\d+)$/.exec(await page.locator("#prompt").textContent());
    await page.locator(".choice-answer", { hasText: new RegExp(`^${total / 7}$`) }).click();
    await page.click("#next-word-btn");
    await expect(page.locator("#instruction")).toHaveText("Écris le nombre qui manque avec les chiffres.");
    await typeNumber(page, total / 7);
    await expect(page.locator("#prompt")).toHaveText(`7 × ${total / 7} = ${total}`);
    await page.click("#next-word-btn");
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  const history = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  expect(history[0].groups[0].words[0].text).toMatch(/^7 × \? = \d+$/);
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.by_table).toEqual([{ table: 7, n: 3, ok: 3 }]);
  expect(errors).toEqual([]);
});

test("calculs : créer une mission d'additions dans le formulaire", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("text=+ Nouvelle mission");
  await page.click('.kind-choice:has-text("Additions et soustractions")');
  await page.click("#session-forward");
  await expect(page.locator("#session-mult-tables")).toBeHidden();
  await page.click('#session-ops button:has-text("Additions")');
  await expect(page.locator("#session-forward")).toBeDisabled();
  await page.click('#session-ops button:has-text("Soustractions")');
  await page.selectOption("#session-sum-max", "100");
  await page.uncheck("#session-carry");
  await expect(page.locator("#session-mult-mode input")).toHaveCount(2);
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("Soustractions jusqu'à 100 · sans retenue");
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toContainText("Soustractions jusqu'à 100 · sans retenue · 5 calculs");
  // Une table à trou : pas de groupes à construire.
  await page.click("text=+ Nouvelle mission");
  await page.click('.kind-choice:has-text("Tables de multiplication")');
  await page.click("#session-forward");
  await expect(page.locator("#session-mult-mode input")).toHaveCount(3);
  await page.click('#session-hole label:has-text("7 × ? = 56")');
  await expect(page.locator("#session-mult-mode input")).toHaveCount(2);
  await page.click("#session-forward");
  await page.click("#session-create");
  await expect(page.locator(".session-card", { hasText: "nombre qui manque" })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("calculs : une pause garde les mêmes calculs, et un sans-faute monte d'une boîte", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await mission(page, "calc", { ops: ["add"], sum_max: 100, count: 3, mult_steps: ["choose", "type"] });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const solve = async () => {
    const [, a, b] = /(\d+) \+ (\d+)/.exec(await page.locator("#prompt").textContent());
    await page.locator(".choice-answer", { hasText: new RegExp(`^${+a + +b}$`) }).click();
    await page.click("#next-word-btn");
    await typeNumber(page, +a + +b);
    await page.click("#next-word-btn");
  };
  await solve();
  await solve();
  const third = await page.locator("#prompt").textContent();
  await page.click("#quit-btn");
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-paused")).toContainText("2 calculs déjà faits.");
  await page.click("#play-intro-resume");
  await expect(page.locator("#prompt")).toHaveText(third);
  await solve();
  await expect(page.locator("#screen-results")).toBeVisible();
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.mult_boxes.find((b) => b.box === 2).n).toBe(3);
  expect(errors).toEqual([]);
});

test("calculs du jour : une addition ratée est annoncée comme un calcul, pas comme une table", async ({ page }) => {
  const { child, id } = await mission(page, "mult", { tables: [3], count: 3, mult_steps: ["build", "choose", "type"] });
  await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "p", play_id: "x1", words: [{ word_id: "calc:7+5", success: false, attempts: 2 }] } });
  await page.request.post(`/api/children/${child.id}/advance`, { data: {} });
  const daily = await (await page.request.get(`/api/children/${child.id}/daily-mult`)).json();
  expect(daily.lists.length).toBe(1);
  await page.goto(`/#/daily-mult/${child.id}`);
  await expect(page.locator("#play-intro-text")).toContainText("1 calcul à faire.");
  await expect(page.locator("#play-intro-steps")).not.toContainText("groupes");
});
