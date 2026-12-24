import { test, expect } from "@playwright/test";
import { sentenceIssue, sentenceLines, sentenceParts, splitText } from "../public/js/sentence.js";
import { HOMOPHONES, homoQuestion, homoQuestions } from "../public/js/homophones.js";
import { signup, trackErrors } from "./helpers.mjs";

const SENTENCES = ["Le petit chat dort.", "Où vas-tu ce soir ?"];
async function mission(page, extra = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "order", name: "Phrases", config: { sentences: SENTENCES }, ...extra } });
  expect(res.ok()).toBeTruthy();
  return { child, id: (await res.json()).id };
}
/** Places the words in the given order, by tapping the tiles. */
async function place(page, parts) {
  for (const p of parts) await page.locator(".tray .tile").filter({ has: page.locator(`xpath=self::*[normalize-space(translate(., "\u00a0", " "))="${p}"]`) }).first().click();
}

test("sentences: splitting into words, punctuation marks and limits", () => {
  expect(sentenceParts("Où vas-tu ce soir ?")).toEqual(["Où", "vas-tu", "ce", "soir\u00a0?"]);
  expect(sentenceParts("Il dit : « Viens vite ! »")).toEqual(["Il", "dit\u00a0:", "«\u00a0Viens", "vite\u00a0!\u00a0»"]);
  expect(splitText("Le chat dort. Il rêve ! Et toi ?")).toBe("Le chat dort.\nIl rêve !\nEt toi ?");
  expect(splitText("M. Dupont pèse 3.5 kg de plus. « Viens vite ! » dit Paul.")).toBe("M. Dupont pèse 3.5 kg de plus.\n« Viens vite ! » dit Paul.");
  expect(sentenceLines("a b c\n\n a  b c \n")).toEqual(["a b c"]);
  expect(sentenceIssue("Il dort.")).toBe("short");
  expect(sentenceIssue(Array(13).fill("a").join(" "))).toBe("long");
});

test("sentences: fixing the order, skipping a sentence, then finding it all in the history", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await mission(page);
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toHaveText("2 phrases à remettre dans l'ordre.");
  await page.click("#play-intro-start");
  await expect(page.locator(".tray .word-tile")).toHaveCount(4);
  await expect(page.locator("#hint-btn")).toBeHidden();
  // The child's reading aids: syllables and b d p q in colour.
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
  // Game played without internet, sentence changed since by the guide: the result is kept, unless the text is made up.
  const { lists } = await (await page.request.get(`/api/sessions/${id}`)).json();
  await page.request.patch(`/api/sessions/${id}`, { data: { child_id: child.id, kind: "order", config: { sentences: ["Une tout autre phrase."] } } });
  const w = lists[0].words[0];
  await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "p", play_id: "tard", words: [{ word_id: w.id, text: w.text, success: true, attempts: 1 }, { word_id: "phrase:00000000", text: "Un texte inventé ici.", success: true }] } });
  expect((await (await page.request.get(`/api/children/${child.id}/stats`)).json()).phrases_played).toBe(3);
  expect(errors).toEqual([]);
});

test("sentences: with help, the light bulb places a word; with the finger, a word slides into its slot", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await mission(page, { level: "help", config: { sentences: [SENTENCES[0]] } });
  // Without the demo: its text arrives after 0.9 s and shifts the words during the gesture.
  await page.addInitScript((key) => localStorage.setItem(key, "1"), `cm-demo-${child.id}`);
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

test("sentences: the guide pastes a text, fixes a sentence that is too short and creates the mission", async ({ page }) => {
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

test("homophones: the bank is well formed", () => {
  const ids = new Set();
  for (const set of HOMOPHONES) {
    expect(set.id).toMatch(/^[a-z]+$/);
    for (const q of homoQuestions(set)) {
      expect(set.words, q.text).toContain(q.answer);
      expect(q.text).not.toMatch(/[{}]/);
      expect(q.text.length).toBeLessThanOrEqual(80); // limit of the server voice
      expect(homoQuestion(q.id)).toEqual(q);
      ids.add(q.id);
    }
    // Each word of the group is used at least twice.
    for (const w of set.words) expect(homoQuestions(set).filter((q) => q.answer === w).length, w).toBeGreaterThanOrEqual(2);
  }
  expect(ids.size).toBe(HOMOPHONES.reduce((n, s) => n + s.sentences.length, 0));
  expect(homoQuestion("phrase:h-a-99")).toBe(null);
});

test("homophones: the guide chooses the groups, the child makes a mistake, sees the tip, then it is all in the history", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("text=Choisir le mot (a ou à)");
  await page.click("#session-forward");
  await expect(page.locator("#session-homo-sets .active")).toHaveText("a / à");
  await expect(page.locator("#session-homo-hint")).toContainText("la mission a 8 phrases");
  await page.click("#session-homo-all > summary");
  await expect(page.locator("#session-homo-list")).toContainText("Il a faim.");
  await page.locator("#session-homo-sets button", { hasText: "a / à" }).click();
  await expect(page.locator("#session-forward")).toBeDisabled();
  await page.locator("#session-homo-sets button", { hasText: "et / est" }).click();
  await page.selectOption("#session-homo-count", "5");
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("et / est · 5 phrases");
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toContainText("et / est · 5 phrases");

  const [s] = await (await page.request.get("/api/sessions")).json();
  await page.goto(`/#/play/${s.id}`);
  await expect(page.locator("#play-intro-text")).toHaveText("5 phrases où il manque un mot.");
  await page.click("#play-intro-start");
  await expect(page.locator("#gap-tip-row")).toBeHidden();
  const right = async () => { const start = (await page.locator("#prompt").innerText()).trim(); return HOMOPHONES.find((x) => x.id === "et").sentences.map((x) => x.replace(/\{.*\}/, "").replace(/\s+/g, "")).indexOf(start.replace(/\s+/g, "")); };
  const answer = (i) => /\{(.*)\}/.exec(HOMOPHONES.find((x) => x.id === "et").sentences[i])[1];
  const pick = (w) => page.locator("#choices button").filter({ hasText: new RegExp(`^${w}$`) }).click();
  const first = answer(await right());
  await pick(first === "et" ? "est" : "et");
  await expect(page.locator("#gap-tip")).toContainText("Essaie avec « était »");
  await pick(first);
  await expect(page.locator(".gap.filled")).toHaveText(first);
  for (let k = 2; k <= 5; k++) {
    await expect(page.locator("#progress-text")).toHaveText(`${k}/5`, { timeout: 8000 });
    await expect(page.locator("#gap-tip-row")).toBeHidden();
    await pick(answer(await right()));
  }
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 8000 });
  await expect(page.locator("#result-list")).toContainText("Ta réponse : ");
  const [play] = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  const words = play.groups[0].words;
  expect(words.map((w) => w.success)).toEqual([false, true, true, true, true]);
  expect(words[0].text).not.toBe(words[0].answer);
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect([stats.phrases_played, stats.words_played, stats.recent.phrases.n, stats.recent.homophones]).toEqual([5, 0, 0, { n: 5, ok: 4 }]);
  expect(errors).toEqual([]);
});

test("homophones: in English with help, and refused settings", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Mia", settings: { lang: "en" } } })).json();
  const create = (config, extra) => page.request.post("/api/sessions", { data: { child_id: child.id, kind: "homophones", config, ...extra } });
  expect((await create({ sets: [] })).status()).toBe(400);
  expect((await create({ sets: ["to", "a"] })).status()).toBe(400);
  const { id } = await (await create({ sets: ["to", "its"], lang: "en", count: 20 }, { level: "help" })).json();
  const { lists } = await (await page.request.get(`/api/sessions/${id}`)).json();
  const all = lists.flatMap((l) => l.words);
  expect(all.length).toBe(16);
  expect(new Set(all.map((w) => w.id)).size).toBe(16);
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#instruction")).toHaveText("Read the sentence, then tap the missing word.");
  await expect(page.locator("#gap-tip")).toContainText("If ");
  await page.click("#skip-btn");
  await expect(page.locator(".gap.filled")).toBeVisible();
  await page.goto("/#/sessions");
  await expect(page.locator(".session-card")).toContainText("16 sentences");
  await page.locator(".session-card .btn-icon").first().click();
  await expect(page.locator("#session-homo-sets .active")).toHaveCount(2);
  expect(await page.evaluate(() => [...(window.__i18nMissing || [])])).toEqual([]);
});

test("homophones: a pause keeps the drawn sentences and their order", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const { id } = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "homophones", mode: "continuous", config: { sets: ["a", "et", "on", "son", "ou"], count: 8 } } })).json();
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const seen = [];
  const play = async (from, to) => {
    for (let k = from; k <= to; k++) {
      await expect(page.locator("#progress-text")).toHaveText(`${k}/8`);
      seen.push(await page.locator("#prompt").innerText());
      await page.locator("#choices button").first().click();
    }
  };
  await play(1, 3);
  await expect(page.locator("#progress-text")).toHaveText("4/8");
  await page.click("#quit-btn");
  await page.goto("/#/sessions");
  await page.goto(`/#/play/${id}`); // the mission is drawn again
  await page.click("#play-intro-resume");
  await play(4, 8);
  await expect(page.locator("#screen-results")).toBeVisible();
  expect(new Set(seen).size).toBe(8);
});
