// Révisions des calculs, stats séparées, album gardé, lecture reprise, export complet, écran de jeu sur téléphone.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { signup, trackErrors, acceptDialogs, openFolds } from "./helpers.mjs";

async function family(page, texts = []) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  return { child, ids: texts.map((t) => words.find((w) => w.text === t).id) };
}
const create = async (page, data) => {
  const res = await page.request.post("/api/sessions", { data });
  expect(res.ok()).toBeTruthy();
  return res.json();
};
const send = async (page, id, words, playId = "p1") => {
  const res = await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "part-1", play_id: playId, words } });
  expect(res.status()).toBe(201);
};
const stats = async (page, id) => (await page.request.get(`/api/children/${id}/stats`)).json();

test("calculs ratés : ils reviennent dans « Calculs du jour », à part des mots", async ({ page, browser }, testInfo) => {
  const errors = trackErrors(page);
  const { child, ids } = await family(page, ["le chat"]);
  const words = await create(page, { child_id: child.id, word_ids: ids, name: "Mots" });
  const mult = await create(page, { child_id: child.id, name: "Tables", kind: "mult", config: { tables: [7], count: 3, mult_steps: ["type"] } });
  await send(page, words.id, [{ word_id: ids[0], success: false, attempts: 2, answer: "Le caht" }]);
  await send(page, mult.id, [
    { word_id: "mult:7x8", success: false, attempts: 2, answer: "54" },
    { word_id: "mult:7x2", success: true, attempts: 1, answer: "14" },
    // Le même calcul deux fois : la moins bonne réponse décide de la boîte.
    { word_id: "mult:7x3", success: false, attempts: 2, answer: "20" },
    { word_id: "mult:7x3", success: true, attempts: 1, answer: "21" },
    // Hors des tables de l'app : gardé dans l'historique, jamais dans les boîtes.
    { word_id: "mult:99x99", success: false, attempts: 1 },
  ], "p2");

  let st = await stats(page, child.id);
  expect(st.boxes.map((b) => b.n)).toEqual([1, 0, 0, 0, 0]);
  expect(st.mult_boxes.map((b) => b.n)).toEqual([2, 1, 0, 0, 0]);
  expect(st.mult_due_today).toBe(0);

  await page.goto(`/#/child/${child.id}`);
  await openFolds(page);
  await page.click("text=⏩ Passer au lendemain");
  await expect(page.locator("text=Jouer la mission du jour (1 mot)")).toBeVisible();
  st = await stats(page, child.id);
  expect(st.mult_due_today).toBe(2);

  // L'enfant voit deux missions séparées, et le paquet hors connexion contient les deux.
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": "10.0.9.1" } });
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  const pack = await (await kid.request.get("/api/kid/offline")).json();
  expect(pack.payloads["daily-mult"].current.lists[0].words.map((w) => w.prompt).sort()).toEqual(["7 × 3", "7 × 8"]);
  expect(pack.payloads.daily.steps[3].lists[0].words.map((w) => w.text)).toEqual(["le chat"]);
  await kid.goto("/#/kid");
  await expect(kid.locator(".kid-session.daily")).toHaveCount(2);
  await expect(kid.locator(".kid-session.daily").nth(0)).toContainText("Mission du jour");
  await expect(kid.locator(".kid-session.daily").nth(1)).toContainText("Calculs du jour");
  await expect(kid.locator(".kid-session.daily").nth(1)).toContainText("2 calculs à revoir aujourd'hui");
  await kid.close();

  // Le guide les joue depuis la fiche, avec la façon de jouer de la dernière mission de tables (écrire le résultat).
  await page.click("text=Jouer les calculs du jour (2 calculs)");
  await expect(page.locator("#play-intro-text")).toContainText("2 calculs");
  await page.click("#play-intro-start");
  for (let i = 0; i < 2; i++) {
    await expect(page.locator("#progress-text")).toHaveText(`${i + 1}/2`);
    const [a, b] = (await page.locator("#prompt").textContent()).match(/\d+/g).map(Number);
    await page.keyboard.type(String(a * b));
    await page.locator(".num-ok").click();
    await page.click("#next-word-btn");
  }
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 8000 });
  await expect.poll(async () => (await stats(page, child.id)).mult_boxes.map((b) => b.n)).toEqual([0, 3, 0, 0, 0]);
  st = await stats(page, child.id);
  expect(st.mult_due_today).toBe(0);
  expect(st.due_today).toBe(1); // les mots n'ont pas bougé
  expect(errors).toEqual([]);
});

test("stats : mots et calculs séparés, mots avec aide à part, lettre oubliée reconnue", async ({ page }) => {
  const { child, ids } = await family(page, ["le chat", "la girafe", "le bonbon", "la tomate"]);
  const words = await create(page, { child_id: child.id, word_ids: ids, name: "Mots" });
  const mult = await create(page, { child_id: child.id, name: "Tables", kind: "mult", config: { tables: [2], count: 3 } });
  await send(page, words.id, [
    { word_id: ids[0], success: false, attempts: 1, answer: "Le cha" },
    { word_id: ids[1], success: true, attempts: 1, hints: 3, answer: "La girafe" },
    { word_id: ids[2], success: true, attempts: 1, answer: "Le bonbon" },
    { word_id: ids[3], success: false, attempts: 1, answer: "La tommate" },
  ]);
  await send(page, mult.id, [{ word_id: "mult:2x2", success: true, attempts: 1 }, { word_id: "mult:2x3", success: true, attempts: 1 }], "p2");
  const st = await stats(page, child.id);
  expect([st.words_played, st.words_alone, st.words_helped, st.success_rate]).toEqual([4, 1, 1, 0.25]);
  expect([st.mults_played, st.mults_success_rate]).toEqual([2, 1]);
  expect(st.timeline.at(-1)).toMatchObject({ n: 4, ok: 1, helped: 1 });
  expect(st.mult_timeline.at(-1)).toMatchObject({ n: 2, ok: 2 });
  expect(st.errors.length.n).toBe(2);

  await page.goto(`/#/child/${child.id}`);
  await openFolds(page);
  const tiles = page.locator(".stat-tiles");
  await expect(tiles).toContainText("25 %");
  await expect(tiles).toContainText("sur 4 mots joués · 1 réussi avec aide");
  await expect(tiles).toContainText("sur 2 calculs joués");
  await expect(page.locator("#stats-body")).toContainText("Lettre en moins ou en trop");
  await expect(page.locator("#stats-body")).toContainText("Calculs, semaine par semaine");
});

test("remise à zéro : l'album d'autocollants reste", async ({ page }) => {
  const { child, ids } = await family(page, ["le chat"]);
  const s = await create(page, { child_id: child.id, word_ids: ids, name: "Mots" });
  await send(page, s.id, [{ word_id: ids[0], success: true, attempts: 1 }]);
  acceptDialogs(page);
  await page.goto(`/#/child/${child.id}`);
  await openFolds(page);
  await page.click("text=🗑 Remettre les stats à zéro");
  await expect(page.locator(".stat-tiles")).toContainText("pas encore de mot joué");
  expect((await stats(page, child.id)).stickers).toEqual({ days: 1, today: true });
  // Rejouer le même jour ne donne pas un deuxième autocollant.
  await send(page, s.id, [{ word_id: ids[0], success: true, attempts: 1 }], "p2");
  expect((await stats(page, child.id)).stickers.days).toBe(1);
});

test("lecture : l'enfant qui s'arrête reprend à la même page", async ({ page }) => {
  const { child } = await family(page);
  const text = ["Un.", "Deux chats.", "Trois.", "Quatre."].join("\n\n");
  const s = await create(page, { child_id: child.id, name: "Texte", kind: "read", config: { text } });
  const open = async () => { await page.goto("/#/sessions"); await page.goto(`/#/play/${s.id}`); await expect(page.locator("#screen-play-intro")).toBeVisible(); };
  await open();
  await expect(page.locator("#play-intro-resume")).toBeHidden();
  await page.click("#play-intro-start");
  await page.click("#read-next");
  await page.locator('#read-text .rw[data-word="chats"]').click();
  await page.click("#read-next");
  await expect(page.locator("#progress-text")).toHaveText("3/4");
  await page.reload(); // l'app fermée d'un coup, sans passer par la pause
  await expect(page.locator("#play-intro-paused")).toContainText("Tu étais à la partie 3 sur 4.");
  await page.click("#play-intro-resume");
  await expect(page.locator("#progress-text")).toHaveText("3/4");
  await page.click("#read-next");
  await page.click("#read-next");
  await expect(page.locator("#screen-end")).toBeVisible();
  // Les mots écoutés avant la pause sont dans l'historique, et une lecture finie recommence au début.
  await expect.poll(async () => JSON.stringify(await (await page.request.get(`/api/children/${child.id}/history`)).json())).toContain("chats");
  await open();
  await expect(page.locator("#play-intro-resume")).toBeHidden();
});

test("deux adresses ouvertes coup sur coup : la dernière reste à l'écran, même si la première répond plus tard", async ({ page }) => {
  const { child, ids } = await family(page, ["le chat"]);
  const s = await create(page, { child_id: child.id, name: "Mots", word_ids: ids });
  // La première réponse de /api/me est retenue jusqu'à ce que la mission soit affichée.
  let release, calls = 0;
  const held = new Promise((r) => { release = r; });
  await page.route("**/api/me", async (r) => { if (++calls === 1) await held; await r.continue(); });
  await page.goto("about:blank"); // l'app repart de zéro
  await page.goto("/#/sessions");
  await expect.poll(() => calls).toBe(1);
  await page.goto(`/#/play/${s.id}`);
  await expect(page.locator("#screen-play-intro")).toBeVisible();
  const late = page.waitForResponse("**/api/me");
  release();
  await (await late).finished();
  await page.waitForTimeout(500); // le temps que l'ancienne page s'affiche, si elle le faisait encore
  await expect(page.locator("#screen-play-intro")).toBeVisible();
});

test("lien direct de l'enfant : l'adresse change avant la réponse, l'enfant arrive quand même à ses missions", async ({ page, browser }) => {
  const { child } = await family(page);
  const access = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await (await browser.newContext({ baseURL: `http://localhost:${process.env.PW_PORT || 8788}` })).newPage();
  let release;
  const held = new Promise((r) => { release = r; });
  await kid.route("**/api/kid/login", async (r) => { await held; await r.continue(); });
  await kid.goto(`/#/enfant/${access.family_code}/${access.access_code}`);
  await kid.goto("/#/enfant");
  await expect(kid.locator("#screen-kid-login")).toBeVisible();
  release();
  await expect(kid.locator("#screen-kid")).toBeVisible();
  await kid.context().close();
});

test("export : missions entières, révisions, Récré, et les voix en ZIP", async ({ page }) => {
  const { child, ids } = await family(page, ["le chat"]);
  await create(page, { child_id: child.id, name: "Texte", kind: "read", config: { text: "Bonjour le monde." } });
  const s = await create(page, { child_id: child.id, name: "Tables", kind: "mult", config: { tables: [3], count: 3 } });
  await send(page, s.id, [{ word_id: "mult:3x4", success: false, attempts: 2, answer: "13" }]);
  const audio = Buffer.from("faux enregistrement");
  const word = await create(page, { child_id: child.id, word_ids: ids, name: "Mots" }).then(async () => (await (await page.request.get("/api/words")).json()).find((w) => w.text === "le chat"));
  expect((await page.request.put(`/api/words/${word.id}/audio`, { data: audio, headers: { "Content-Type": "audio/mp4" } })).ok()).toBeTruthy();

  const data = await (await page.request.get("/api/account/export")).json();
  expect(data.missions.find((m) => m.name === "Texte")).toMatchObject({ kind: "read", config: { text: "Bonjour le monde." } });
  expect(data.missions.find((m) => m.name === "Tables").config.tables).toEqual([3]);
  expect(data.results[0]).toMatchObject({ word_id: "mult:3x4", item: "3 × 4", mission_id: s.id });
  expect(data.review_boxes[0]).toMatchObject({ word_id: "mult:3x4", box: 1 });
  expect(data.playtime).toEqual([]);
  expect(data.voices).toHaveLength(1);
  expect(data.voices[0].file).toMatch(/^mots\/le chat-.+\.m4a$/);

  await page.goto("/#/account");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#voices-zip")]);
  expect(download.suggestedFilename()).toMatch(/^cartable-malin-voix-.*\.zip$/);
  const zip = fs.readFileSync(await download.path());
  expect(zip.subarray(0, 2).toString()).toBe("PK");
  expect(zip.includes(audio)).toBe(true);
  expect(zip.includes(Buffer.from(data.voices[0].file))).toBe(true);
});

test("sans internet : tous les fichiers de La Récré sont gardés sur l'appareil", async ({ page }) => {
  const sw = fs.readFileSync("public/sw.js", "utf8");
  const files = fs.readdirSync("public/apps", { recursive: true }).map(String).filter((f) => f.endsWith(".js") && !f.startsWith("modele"));
  expect(files.length).toBeGreaterThan(10);
  for (const f of files) {
    expect(sw, f).toContain(`"/apps/${f}"`);
    expect((await page.request.get(`/apps/${f}`)).ok(), f).toBeTruthy();
  }
});

for (const [width, height] of [[412, 839], [360, 740], [375, 667]]) {
  test(`téléphone ${width}×${height} : Valider se voit sans défiler`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { child, ids } = await family(page, ["la girafe"]);
    const s = await create(page, { child_id: child.id, word_ids: ids, name: "Mots", level: "advanced" });
    await page.goto(`/#/play/${s.id}`);
    await page.click("#play-intro-start");
    await expect(page.locator("#tray .tile").first()).toBeVisible();
    await expect(page.locator("#validate-btn")).toBeInViewport({ ratio: 1 });
  });
}

for (const [width, height] of [[360, 740], [320, 568]]) {
  test(`phone ${width}×${height}: room to type the name of a word group`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await signup(page);
    await page.goto("/#/words");
    await page.reload();
    await page.fill("#bank-filter", "girafe");
    const input = page.locator("#bank-bulk-tag");
    await expect(input).toBeVisible();
    await input.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: testInfo.outputPath("famille.png") });
    expect((await input.boundingBox()).width).toBeGreaterThan(200);
    // The group is created, and the page does not get wider than the screen.
    await input.fill("dictée 12");
    await page.click("#bank-bulk-btn");
    await expect(page.locator("#bank-words")).toContainText("dictée 12");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
