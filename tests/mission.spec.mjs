import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs, solveWithHints } from "./helpers.mjs";

test("créer une mission et la jouer jusqu'au bout", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo", avatar: "🐼" } });

  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("#session-forward"); // activité : recomposer le mot, déjà choisie
  for (const w of ["le chat", "la girafe"]) {
    await page.fill("#session-search", w);
    await page.press("#session-search", "Enter");
  }
  await expect(page.locator("#session-chosen .picked-word")).toHaveCount(2);
  await expect(page.locator("#session-novoice")).toContainText("ta voix");
  await page.click("#session-forward"); // dernière page : les réglages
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

test("l'enfant entre avec son code et voit ses missions", async ({ page, browser }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Mia" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  await page.request.post("/api/sessions", { data: { child_id: child.id, mode: "immediate", level: "normal", review: true, word_ids: words.slice(0, 3).map((w) => w.id), name: "Dictée" } });
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { code: "MIA2026" } })).json();
  expect(access_code).toBe("MIA2026");

  const kid = await browser.newPage();
  await kid.goto("/#/enfant");
  // Appareil neuf : le code de famille d'abord (une seule fois), puis le code de l'enfant.
  await kid.fill("#kid-family", family_code);
  await kid.click("#kid-family-form button[type=submit]");
  await kid.click(".kid-letters > summary");
  await kid.fill("#kid-code", "mia 2026");
  await kid.click("#kid-submit");
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  await expect(kid.locator("#kid-sessions")).toContainText("3 mots");
});

/** Colle un texte dans une case, comme depuis un document. */
const paste = (page, selector, text) => page.locator(selector).evaluate((input, value) => {
  const data = new DataTransfer();
  data.setData("text", value);
  const e = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: data });
  input.dispatchEvent(e);
}, text);

test("entrer les mots : Entrée prend le mot tapé, et une liste collée s'ajoute d'un coup", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("#session-forward");
  const search = page.locator("#session-search");
  const chosen = page.locator("#session-chosen .picked-word");
  const enter = async (word) => { await search.pressSequentially(word); await search.press("Enter"); };

  // « jaune » existe déjà : la case se vide, le mot suivant ne s'y colle pas.
  await enter("jaune");
  await expect(chosen).toHaveText([/jaune/i]);
  await expect(search).toHaveValue("");
  await enter("sept");
  await expect(chosen).toHaveText([/jaune/i, /sept/i]);
  // « ver » ne donne pas « l'hiver » : le mot est créé. « chat » donne « le chat ».
  await enter("ver");
  await expect(chosen).toHaveText([/jaune/i, /sept/i, /^3 ver×$/i]);
  await enter("chat");
  await expect(chosen.nth(3)).toContainText(/le chat/i);
  await expect(chosen).toHaveCount(4);
  // Déjà choisi : dit, sans doublon.
  await enter("le chat");
  await expect(page.locator("#toast")).toContainText("déjà dans la mission");
  await expect(chosen).toHaveCount(4);

  // Une liste numérotée, avec un doublon, un mot déjà choisi et deux nouveaux.
  await paste(page, "#session-search", "Mots de la semaine :\n1. la girafe\n2) le chat\n- xylophage\nLa girafe\no\t« zinzoliner »\n\n");
  const box = page.locator(".confirm-overlay");
  await expect(box.locator("h2")).toHaveText("Ajouter 4 mots ? (2 nouveaux)");
  await box.locator(".confirm-ok").click();
  await expect(chosen).toHaveCount(7);
  await expect(chosen.nth(6)).toContainText(/zinzoliner/i);
  // Avec des virgules, à la main ; refuser ne change rien.
  await enter("rouge, vert");
  await box.locator(".confirm-cancel").click();
  await expect(chosen).toHaveCount(7);
  await search.press("Enter");
  await box.locator(".confirm-ok").click();
  await expect(chosen).toHaveCount(9);
  await expect(search).toHaveValue("");

  // Frappe rapide avec un réseau lent : chaque mot reste entier.
  await page.route("**/api/words", async (r) => { if (r.request().method() === "POST") await new Promise((ok) => setTimeout(ok, 400)); await r.continue(); });
  await enter("zorglub");
  await enter("2. zirkon");
  await enter("lapin");
  await expect(chosen).toHaveCount(12);
  const names = (await chosen.allTextContents()).join(" ").toLowerCase();
  for (const w of ["zorglub", "zirkon", "le lapin"]) expect(names).toContain(` ${w}×`);
  // Réseau coupé pendant une liste : les mots qui existent s'ajoutent, les autres restent dans la case.
  await page.route("**/api/words", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await paste(page, "#session-search", "zigomar\nle cheval\nzazou");
  await box.locator(".confirm-ok").click();
  await expect(search).toHaveValue("zigomar, zazou");
  await expect(chosen).toHaveCount(13);
  await page.unroute("**/api/words");

  // Dans « Mots et familles » : la liste collée arrive dans les mots du guide.
  await page.goto("/#/words");
  await paste(page, "#bank-input", "un zébulon\nun zigoto");
  await box.locator(".confirm-ok").click();
  await expect(page.locator("#toast")).toContainText("2 mots dans ta liste");
  // Dans une famille : Entrée range le mot tapé, une liste s'y ajoute.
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

test("listes de mots : numéros, puces et titres retirés, mots gardés entiers", async () => {
  // Les règles de word-entry.js, sans la page.
  const src = (await import("node:fs")).readFileSync(new URL("../public/js/dashboard/word-entry.js", import.meta.url), "utf8");
  const code = src.slice(src.indexOf("export const cleanQuery"), src.indexOf("/** Coller une liste dans")).replace(/^export /gm, "");
  const { cleanItem, splitWords } = new Function("isLetter", "wordKey", "langOf", `${code}; return { cleanItem, splitWords };`)(
    (c) => /\p{L}/u.test(c), (w) => String(w).trim().toLowerCase(), (w) => w.lang || "fr");
  for (const [from, to] of [["1. bizut", "bizut"], ["12) l'eau", "l'eau"], ["(3) un œuf", "un œuf"], ["a) chat", "chat"], ["- bizou", "bizou"], ["▪ mer", "mer"], ["« lune »", "lune"],
    ["1/ feu", "feu"], ["4-leaf clover", "4-leaf clover"], ["2-roues", "2-roues"], ["1er", "1er"], ["arc-en-ciel", "arc-en-ciel"], ["à", "à"], ["y", "y"], ["l'été.", "l'été"]]) expect(cleanItem(from)).toBe(to);
  expect(splitWords("pomme de terre")).toBeNull();
  expect(splitWords("Liste :\nchat, chien ; Chat\t12\n\n")).toEqual(["chat", "chien"]);
});
