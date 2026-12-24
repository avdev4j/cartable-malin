import { test, expect } from "@playwright/test";
import { pageKey, readPages } from "../public/js/sentence.js";
import { signup, trackErrors } from "./helpers.mjs";

const TEXT = "Le chat dort. Il rêve.\n\nLa souris mange du fromage.";
const keys = (text, chunk = "para") => readPages(text, chunk).map(pageKey);
const audio = (size = 2000) => ({ headers: { "Content-Type": "audio/mp4" }, data: Buffer.alloc(size, 1) });
/** Faux micro : un enregistrement court, sans appareil. */
const fakeMic = () => {
  const stream = { getTracks: () => [{ stop() {} }] };
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => stream } });
  window.MediaRecorder = class {
    constructor() { this.state = "inactive"; this.mimeType = "audio/mp4"; }
    static isTypeSupported() { return true; }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.ondataavailable({ data: new Blob([new Uint8Array(500)]) }); this.onstop(); }
  };
};

test("voix de lecture : le guide enregistre une page, l'enfant l'entend, le texte changé ne garde pas l'ancienne voix", async ({ page, browser }) => {
  const errors = trackErrors(page);
  await page.addInitScript(fakeMic);
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const save = (config, id) => page.request[id ? "patch" : "post"](`/api/sessions${id ? "/" + id : ""}`, { data: { child_id: child.id, kind: "read", name: "Le chat", config } });
  const { id } = await (await save({ text: TEXT, format: { chunk: "para" } })).json();
  await page.goto("/#/sessions");
  await page.reload();
  await page.click('[aria-label="Enregistrer ma voix pour Le chat"]');
  const box = page.locator(".record-box");
  await expect(box).toContainText("Partie 1 sur 2");
  await expect(box.locator(".record-word")).toHaveText("Le chat dort. Il rêve.");
  await box.locator(".btn-mic").click();
  await box.locator(".btn-mic.recording").click();
  await expect(box).toContainText("Ta voix est enregistrée");
  await box.getByText("Fermer").click();
  const [first, second] = keys(TEXT);
  expect(Object.keys(await (await page.request.get("/api/read-voices")).json())).toEqual([first]);

  // Le jeu demande la voix du guide pour la page enregistrée, la voix de l'appareil pour l'autre.
  const asked = [];
  page.on("request", (r) => { if (r.url().includes("/read-voices/")) asked.push(r.url()); });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await page.locator("#speak-btn").click({ force: true });
  await expect.poll(() => asked.some((u) => u.includes(`/api/read-voices/${first}/audio?v=`))).toBe(true);
  expect(asked.some((u) => u.includes(second))).toBe(false);

  // Autre découpe : la voix est gardée. Texte changé : elle est effacée.
  const list = async () => Object.keys(await (await page.request.get("/api/read-voices")).json());
  await save({ text: TEXT, format: { chunk: "sentence" } }, id);
  expect(await list()).toEqual([first]);
  await save({ text: TEXT.replace("dort", "saute"), format: { chunk: "para" } }, id);
  expect(await list()).toEqual([]);

  // Un autre guide n'atteint pas ces voix ; un identifiant inventé est refusé.
  await page.request.put(`/api/read-voices/${second}/audio`, audio());
  const other = await browser.newPage();
  await signup(other);
  expect((await other.request.get(`/api/read-voices/${second}/audio`)).status()).toBe(404);
  expect((await page.request.put("/api/read-voices/abc/audio", audio())).status()).toBe(404);
  expect((await (await page.request.get("/api/account/space")).json()).used).toBe(2000);
  expect(await (await page.request.get("/api/account/voices")).json()).toEqual([expect.objectContaining({ page: second, file: `lectures/${second}.m4a` })]);
  await page.request.delete(`/api/children/${child.id}`);
  expect(await list()).toEqual([]);
  expect(errors).toEqual([]);
});

test("voix de lecture : dans l'espace de l'enfant et dans le formulaire", async ({ page, browser }, testInfo) => {
  const errors = trackErrors(page);
  await page.addInitScript(fakeMic);
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const [first] = keys(TEXT);
  await page.request.put(`/api/read-voices/${first}/audio`, audio());
  const { id } = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "read", name: "Le chat", config: { text: TEXT, format: { chunk: "para" } } } })).json();
  await page.goto("/#/sessions");
  await page.reload();
  await page.click('[aria-label="Modifier Le chat"]');
  await page.click("#session-forward");
  await expect(page.locator("#session-read-voice-count")).toHaveText("1 partie enregistrée sur 2");
  await page.click("#session-read-record");
  // Fermer pendant un nouvel enregistrement : l'ancienne voix reste.
  const version = async () => (await (await page.request.get("/api/read-voices")).json())[first];
  const before = await version();
  await page.locator(".record-box .btn-mic").click();
  await expect(page.locator(".record-box .btn-mic.recording")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".record-box")).toHaveCount(0);
  expect(await version()).toBe(before);
  await page.click("#session-read-record");
  await page.getByText("🗑 Effacer ma voix").click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await expect(page.getByText("🗑 Effacer ma voix")).toHaveCount(0);
  await page.locator(".record-box").getByText("Fermer").click();
  await expect(page.locator("#session-read-voice-count")).toHaveText("0 partie enregistrée sur 2");
  await page.request.put(`/api/read-voices/${first}/audio`, audio());

  // Texte collé avec des accents décomposés : la voix enregistrée avant de sauver est gardée.
  await page.locator("#session-read-text").evaluate((x, v) => { x.value = v; x.dispatchEvent(new Event("input")); }, `${TEXT}\n\n${"L'élève rêve.".normalize("NFD")}`);
  await page.click("#session-read-record");
  for (let i = 0; i < 2; i++) await page.locator(".record-nav .btn-go").click();
  await page.locator(".record-box .btn-mic").click();
  await page.locator(".record-box .btn-mic.recording").click();
  await expect(page.locator(".record-box")).toContainText("Ta voix est enregistrée");
  await page.locator(".record-nav .btn-go").click();
  await page.click("#session-create");
  await expect(page.locator("#session-form")).toBeHidden();
  expect(Object.keys(await (await page.request.get("/api/read-voices")).json()).sort()).toEqual([first, keys("L'élève rêve.")[0]].sort());

  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": "192.0.2.77" } });
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  const read = (await (await kid.request.get(`/api/kid/sessions/${id}`)).json()).read;
  expect(read.voices_base).toBe("/api/kid/read-voices");
  expect((await kid.request.get(`${read.voices_base}/${first}/audio?v=${read.voices[first]}`)).status()).toBe(200);
  expect(errors).toEqual([]);
});

test("effacer ma voix : un mot, depuis l'onglet Mots", async ({ page }, testInfo) => {
  const errors = trackErrors(page);
  await signup(page);
  const word = async () => (await (await page.request.get("/api/words")).json()).find((w) => w.text === "la girafe");
  const { id } = await word();
  await page.request.put(`/api/words/${id}/audio`, audio());
  const saved = await word(); // un mot de départ enregistré est copié dans le compte
  expect(saved.has_audio).toBe(true);
  await page.goto("/#/words");
  await page.reload();
  await page.fill("#bank-filter", "girafe");
  const item = page.locator("#bank-words .word-item").filter({ hasText: "ta voix" });
  const del = page.getByRole("button", { name: "Effacer ma voix pour la girafe" });
  await expect(item).toHaveCount(1);
  await del.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(400); // fin de l'animation d'entrée
  // Un mot sur deux lignes reste groupé : pas de grand vide entre les lignes ni autour.
  expect(await page.locator("#bank-words .word-chips").first().evaluate((box) => {
    const chips = [...box.querySelectorAll(".chip")].map((c) => c.getBoundingClientRect());
    return box.offsetHeight - (Math.max(...chips.map((r) => r.bottom)) - Math.min(...chips.map((r) => r.top)));
  })).toBeLessThan(6);
  expect(await page.locator("#bank-words .word-chips").first().evaluate((box) => box.offsetHeight)).toBeLessThan(100);
  await page.screenshot({ path: testInfo.outputPath("mot.png") });
  // Annuler garde la voix.
  await del.click();
  await expect(page.locator(".confirm-overlay")).toContainText("L'enfant entendra la voix de l'appareil à la place.");
  await page.getByRole("button", { name: "Annuler" }).click();
  expect((await word()).has_audio).toBe(true);
  await del.click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await expect(del).toHaveCount(0);
  await expect(item).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enregistrer ma voix pour la girafe" })).toBeVisible();
  expect((await word()).has_audio).toBe(false);
  expect((await page.request.get(`/api/words/${saved.id}/audio`)).status()).toBe(404);
  expect(errors).toEqual([]);
});

test("effacer ma voix : une consigne, et la voix refaite n'a pas l'adresse de l'ancienne", async ({ page }, testInfo) => {
  const errors = trackErrors(page);
  await page.addInitScript(fakeMic);
  await signup(page);
  const phrases = async () => (await page.request.get("/api/phrases")).json();
  await page.request.put("/api/phrases/instr_spell/audio", audio());
  const before = (await phrases()).instr_spell;
  await page.goto("/#/account");
  await expect(page.locator("#phrases-count")).toHaveText("1 phrase enregistrée sur 23");
  await page.click("text=🎙 Réécouter ou refaire");
  const box = page.locator(".record-box");
  await page.screenshot({ path: testInfo.outputPath("consigne.png") });
  await box.getByText("🗑 Effacer ma voix").click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await expect(box.getByText("🗑 Effacer ma voix")).toHaveCount(0);
  expect(await phrases()).toEqual({});
  await box.locator(".btn-mic").click();
  await box.locator(".btn-mic.recording").click();
  await expect(box.getByText("🗑 Effacer ma voix")).toBeVisible();
  expect((await phrases()).instr_spell).toBeGreaterThan(before);
  await box.getByText("🗑 Effacer ma voix").click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await box.getByText("Fermer").click();
  await expect(page.locator("#phrases-count")).toHaveText("0 phrase enregistrée sur 23");
  expect(errors).toEqual([]);
});
