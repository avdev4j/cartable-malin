import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs, solveWithHints } from "./helpers.mjs";

test("creating a mission and playing it to the end", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo", avatar: "🐼" } });

  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("#session-forward"); // activity: build the word, already chosen
  for (const w of ["le chat", "la girafe"]) {
    await page.fill("#session-search", w);
    await page.press("#session-search", "Enter");
  }
  await expect(page.locator("#session-chosen .picked-word")).toHaveCount(2);
  await expect(page.locator("#session-novoice")).toContainText("ta voix");
  await page.click("#session-forward"); // last page: the settings
  await page.check('input[name="session-level"][value="help"]', { force: true });
  await page.fill("#session-name", "Test");
  await page.click("#session-form button[type=submit]");
  await expect(page.locator("#toast")).toContainText("Mission créée");

  await page.click("text=▶ Jouer >> nth=0");
  await page.click("#play-intro-start");
  for (let word = 0; word < 2; word++) {
    await solveWithHints(page);
    if (word === 0) await page.waitForTimeout(2200);
  }
  await expect(page.locator("#screen-results, #screen-end").first()).toBeVisible({ timeout: 10000 });
  expect(errors).toEqual([]);
});

test("the child gets in with their code and sees their missions", async ({ page, browser }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Mia" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  await page.request.post("/api/sessions", { data: { child_id: child.id, mode: "immediate", level: "normal", review: true, word_ids: words.slice(0, 3).map((w) => w.id), name: "Dictée" } });
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { code: "MIA2026" } })).json();
  expect(access_code).toBe("MIA2026");

  const kid = await browser.newPage();
  await kid.goto("/#/enfant");
  // New device: the family code first (only once), then the child's code.
  await kid.fill("#kid-family", family_code);
  await kid.click("#kid-family-form button[type=submit]");
  await kid.click(".kid-letters > summary");
  await kid.fill("#kid-code", "mia 2026");
  await kid.click("#kid-submit");
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  await expect(kid.locator("#kid-sessions")).toContainText("3 mots");
});

/** Pastes a text into a box, as from a document. */
const paste = (page, selector, text) => page.locator(selector).evaluate((input, value) => {
  const data = new DataTransfer();
  data.setData("text", value);
  const e = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: data });
  input.dispatchEvent(e);
}, text);

test("entering words: Enter takes the typed word, and a pasted list is added in one go", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("#session-forward");
  const search = page.locator("#session-search");
  const chosen = page.locator("#session-chosen .picked-word");
  const enter = async (word) => { await search.pressSequentially(word); await search.press("Enter"); };

  // « jaune » already exists: the box is cleared, the next word does not stick to it.
  await enter("jaune");
  await expect(chosen).toHaveText([/jaune/i]);
  await expect(search).toHaveValue("");
  await enter("sept");
  await expect(chosen).toHaveText([/jaune/i, /sept/i]);
  // « ver » does not give « l'hiver »: the word is created. « chat » gives « le chat ».
  await enter("ver");
  await expect(chosen).toHaveText([/jaune/i, /sept/i, /^3 ver×$/i]);
  await enter("chat");
  await expect(chosen.nth(3)).toContainText(/le chat/i);
  await expect(chosen).toHaveCount(4);
  // Already chosen: said, without a duplicate.
  await enter("le chat");
  await expect(page.locator("#toast")).toContainText("déjà dans la mission");
  await expect(chosen).toHaveCount(4);

  // A numbered list, with a duplicate, a word already chosen and two new ones.
  await paste(page, "#session-search", "Mots de la semaine :\n1. la girafe\n2) le chat\n- xylophage\nLa girafe\no\t« zinzoliner »\n\n");
  const box = page.locator(".confirm-overlay");
  await expect(box.locator("h2")).toHaveText("Ajouter 4 mots ? (2 nouveaux)");
  await box.locator(".confirm-ok").click();
  await expect(chosen).toHaveCount(7);
  await expect(chosen.nth(6)).toContainText(/zinzoliner/i);
  // With commas, by hand; refusing changes nothing.
  await enter("rouge, vert");
  await box.locator(".confirm-cancel").click();
  await expect(chosen).toHaveCount(7);
  await search.press("Enter");
  await box.locator(".confirm-ok").click();
  await expect(chosen).toHaveCount(9);
  await expect(search).toHaveValue("");

  // Fast typing with a slow network: each word stays whole.
  await page.route("**/api/words", async (r) => { if (r.request().method() === "POST") await new Promise((ok) => setTimeout(ok, 400)); await r.continue(); });
  await enter("zorglub");
  await enter("2. zirkon");
  await enter("lapin");
  await expect(chosen).toHaveCount(12);
  const names = (await chosen.allTextContents()).join(" ").toLowerCase();
  for (const w of ["zorglub", "zirkon", "le lapin"]) expect(names).toContain(` ${w}×`);
  // Network cut during a list: the words that exist are added, the others stay in the box.
  await page.route("**/api/words", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await paste(page, "#session-search", "zigomar\nle cheval\nzazou");
  await box.locator(".confirm-ok").click();
  await expect(search).toHaveValue("zigomar, zazou");
  await expect(chosen).toHaveCount(13);
  await page.unroute("**/api/words");

  // In « Mots et familles »: the pasted list goes into the guide's words.
  await page.goto("/#/words");
  await paste(page, "#bank-input", "un zébulon\nun zigoto");
  await box.locator(".confirm-ok").click();
  await expect(page.locator("#toast")).toContainText("2 mots dans ta liste");
  // In a word group: Enter files the typed word, a list is added to it.
  await page.request.post("/api/words", { data: { text: "un zeste", tags: ["dictée 12"] } });
  await page.reload();
  await page.getByText("Mes familles de mots").click();
  await page.locator("#tags-body .row", { hasText: "dictée 12" }).getByRole("button", { name: /Ouvrir/ }).click();
  const group = page.locator("#tag-search");
  await group.pressSequentially("ver");
  await group.press("Enter");
  await expect(group).toHaveValue("");
  await expect(page.locator("#tags-body .picked-word")).toHaveCount(2);
  await paste(page, "#tag-search", "zigzag\nla girafe");
  await box.locator(".confirm-ok").click();
  await expect.poll(async () => (await (await page.request.get("/api/words")).json()).filter((w) => w.tags.includes("dictée 12")).map((w) => w.text.toLowerCase()).sort())
    .toEqual(["la girafe", "un zeste", "ver", "zigzag"]);
  await expect(page.locator("#tags-body")).not.toContainText("null");
  const texts = (await (await page.request.get("/api/words")).json()).map((w) => w.text.toLowerCase());
  expect(texts).toEqual(expect.arrayContaining(["un zébulon", "un zigoto", "xylophage", "ver"]));
  expect(errors).toEqual([]);
});

test("word lists: numbers, bullets and titles removed, words kept whole", async () => {
  // The rules of word-entry.js, without the page.
  const src = (await import("node:fs")).readFileSync(new URL("../public/js/dashboard/word-entry.js", import.meta.url), "utf8");
  const code = src.slice(src.indexOf("export const cleanQuery"), src.indexOf("/** Pasting a list into")).replace(/^export /gm, "");
  const { cleanItem, splitWords } = new Function("isLetter", "wordKey", "langOf", `${code}; return { cleanItem, splitWords };`)(
    (c) => /\p{L}/u.test(c), (w) => String(w).trim().toLowerCase(), (w) => w.lang || "fr");
  for (const [from, to] of [["1. bizut", "bizut"], ["12) l'eau", "l'eau"], ["(3) un œuf", "un œuf"], ["a) chat", "chat"], ["- bizou", "bizou"], ["▪ mer", "mer"], ["« lune »", "lune"],
    ["1/ feu", "feu"], ["4-leaf clover", "4-leaf clover"], ["2-roues", "2-roues"], ["1er", "1er"], ["arc-en-ciel", "arc-en-ciel"], ["à", "à"], ["y", "y"], ["l'été.", "l'été"]]) expect(cleanItem(from)).toBe(to);
  expect(splitWords("pomme de terre")).toBeNull();
  expect(splitWords("Liste :\nchat, chien ; Chat\t12\n\n")).toEqual(["chat", "chien"]);
});
