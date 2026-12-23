import { test, expect } from "@playwright/test";
import { sentenceIssue, sentenceLines, sentenceParts, splitText } from "../public/js/sentence.js";
import { signup, trackErrors } from "./helpers.mjs";

const SENTENCES = ["Le petit chat dort.", "Où vas-tu ce soir ?"];
async function mission(page, extra = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "order", name: "Phrases", config: { sentences: SENTENCES }, ...extra } });
  expect(res.ok()).toBeTruthy();
  return { child, id: (await res.json()).id };
}
/** Pose les mots dans l'ordre donné, en touchant les tuiles. */
async function place(page, parts) {
  for (const p of parts) await page.locator(".tray .tile").filter({ has: page.locator(`xpath=self::*[normalize-space(translate(., "\u00a0", " "))="${p}"]`) }).first().click();
}

test("phrases : découpe en mots, signes de ponctuation et limites", () => {
  expect(sentenceParts("Où vas-tu ce soir ?")).toEqual(["Où", "vas-tu", "ce", "soir\u00a0?"]);
  expect(sentenceParts("Il dit : « Viens vite ! »")).toEqual(["Il", "dit\u00a0:", "«\u00a0Viens", "vite\u00a0!\u00a0»"]);
  expect(splitText("Le chat dort. Il rêve ! Et toi ?")).toBe("Le chat dort.\nIl rêve !\nEt toi ?");
  expect(splitText("M. Dupont pèse 3.5 kg de plus. « Viens vite ! » dit Paul.")).toBe("M. Dupont pèse 3.5 kg de plus.\n« Viens vite ! » dit Paul.");
  expect(sentenceLines("a b c\n\n a  b c \n")).toEqual(["a b c"]);
  expect(sentenceIssue("Il dort.")).toBe("short");
  expect(sentenceIssue(Array(13).fill("a").join(" "))).toBe("long");
});

test("phrases : corriger l'ordre, passer une phrase, puis retrouver le tout dans l'historique", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await mission(page);
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toHaveText("2 phrases à remettre dans l'ordre.");
  await page.click("#play-intro-start");
  await expect(page.locator(".tray .word-tile")).toHaveCount(4);
  await expect(page.locator("#hint-btn")).toBeHidden();
  // Les aides de lecture de l'enfant : syllabes et b d p q en couleur.
  const look = (sel, prop) => page.locator(sel).first().evaluate((x, p) => getComputedStyle(x)[p], prop);
  expect(await look(".word-tile .syl-a", "backgroundColor")).toBe("rgb(219, 234, 254)");
  expect(await look(".word-tile .mir-p", "color")).toBe("rgb(30, 158, 85)");
  await place(page, ["Le", "chat", "petit", "dort."]);
  await page.click("#validate-btn");
  await expect(page.locator("#feedback")).toHaveText("2 mots bien placés ✓. Change l'ordre des 2 mots marqués ✗.");
  await page.locator('.slot[data-slot="1"] .tile').click();
  await page.locator('.slot[data-slot="2"] .tile').click();
  await place(page, ["petit", "chat"]);
  await page.click("#validate-btn");
  await expect(page.locator("#progress-text")).toHaveText("2/2");
  await page.click("#skip-btn");
  await expect(page.locator("#feedback")).toContainText("Voici la phrase");
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 10000 });
  await expect(page.locator("#result-list")).toContainText("Le petit chat dort.");
  await expect(page.locator("#result-list")).toContainText("Ta réponse : Le chat petit dort.");
  const [play] = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  expect(play.groups[0].words.map((w) => [w.text, w.answer, w.success, w.skipped])).toEqual([[SENTENCES[0], "Le chat petit dort.", false, false], [SENTENCES[1], null, false, true]]);
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect([stats.phrases_played, stats.words_played, stats.boxes.reduce((n, b) => n + b.n, 0)]).toEqual([2, 0, 0]);
  // Partie jouée sans internet, phrase changée depuis par le guide : le résultat est gardé, sauf si le texte est inventé.
  const { lists } = await (await page.request.get(`/api/sessions/${id}`)).json();
  await page.request.patch(`/api/sessions/${id}`, { data: { child_id: child.id, kind: "order", config: { sentences: ["Une tout autre phrase."] } } });
  const w = lists[0].words[0];
  await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "p", play_id: "tard", words: [{ word_id: w.id, text: w.text, success: true, attempts: 1 }, { word_id: "phrase:00000000", text: "Un texte inventé ici.", success: true }] } });
  expect((await (await page.request.get(`/api/children/${child.id}/stats`)).json()).phrases_played).toBe(3);
  expect(errors).toEqual([]);
});

test("phrases : avec aide, l'ampoule place un mot ; au doigt, un mot glisse dans sa case", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { level: "help", config: { sentences: [SENTENCES[0]] } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await page.click("#hint-btn");
  await expect(page.locator('.slot[data-slot="0"]')).toHaveText("Le");
  const from = await page.locator(".tray .tile", { hasText: "dort." }).boundingBox();
  const to = await page.locator('.slot[data-slot="3"]').boundingBox();
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.slot[data-slot="3"]')).toHaveText("dort.");
  await place(page, ["petit", "chat"]);
  await page.click("#validate-btn");
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 10000 });
  expect(errors).toEqual([]);
});

test("phrases : le guide colle un texte, corrige une phrase trop courte et crée la mission", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.reload();
  await page.click("#new-session-btn");
  await page.locator(".kind-choice", { hasText: "Remettre la phrase en ordre" }).click();
  await page.click("#session-forward");
  await expect(page.locator("#session-forward")).toBeDisabled();
  await page.locator("#session-order-text").evaluate((box) => {
    const data = new DataTransfer();
    data.setData("text/plain", "Le chat dort. Il rêve. La nuit est douce.");
    box.focus();
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, cancelable: true, bubbles: true }));
  });
  await expect(page.locator("#session-order-text")).toHaveValue("Le chat dort.\nIl rêve.\nLa nuit est douce.");
  await expect(page.locator("#session-order-preview li").nth(1)).toContainText("Trop courte");
  await expect(page.locator("#session-forward")).toBeDisabled();
  await page.fill("#session-order-text", "Le chat dort.\nIl rêve de souris.");
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("2 phrases");
  await expect(page.locator("#session-level-advanced")).toBeHidden();
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toContainText("2 phrases : Le chat dort. Il rêve de souris.");
  const [s] = await (await page.request.get("/api/sessions")).json();
  expect(s.config).toEqual({ sentences: ["Le chat dort.", "Il rêve de souris."], lang: "fr" });
  const bad = (sentences) => page.request.post("/api/sessions", { data: { child_id: s.child_id, kind: "order", config: { sentences } } });
  for (const x of [[], "abc", ["Il dort."], Array.from({ length: 21 }, (_, i) => `Le chat ${i} dort.`)]) expect((await bad(x)).status()).toBe(400);
  expect(errors).toEqual([]);
});
