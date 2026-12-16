import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs } from "./helpers.mjs";

test("mots anglais : base de départ, même texte dans les deux langues, pas de mission mélangée", async ({ page }) => {
  await signup(page);
  const words = await (await page.request.get("/api/words")).json();
  const apple = words.find((w) => w.text === "an apple");
  expect(apple?.lang).toBe("en");
  expect(apple.tags).toEqual(expect.arrayContaining(["Year 1", "food"]));
  expect(words.find((w) => w.text === "la girafe")?.lang).toBe("fr");
  const knife = words.find((w) => w.text === "a knife");
  expect(knife.silent).toEqual([2]); // le k muet

  // « orange » existe en français (couleur) et en anglais : deux mots différents.
  const fr = await (await page.request.post("/api/words", { data: { text: "bonjour" } })).json();
  expect(fr.lang).toBe("fr");
  const en = await (await page.request.post("/api/words", { data: { text: "orange", lang: "en" } })).json();
  const enAgain = await (await page.request.post("/api/words", { data: { text: "Orange", lang: "en" } })).json();
  expect(enAgain.id).toBe(en.id);
  const frOrange = await (await page.request.post("/api/words", { data: { text: "orange", lang: "fr" } })).json();
  expect(frOrange.id).not.toBe(en.id);
  expect(frOrange.lang).toBe("fr");

  const child = await (await page.request.post("/api/children", { data: { name: "Leo" } })).json();
  const mixed = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [apple.id, fr.id] } });
  expect(mixed.status()).toBe(400);
  expect((await mixed.json()).error).toContain("ne mélange pas");
  const ok = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [apple.id, en.id] } });
  expect(ok.ok()).toBeTruthy();
  const s = await (await page.request.get(`/api/sessions/${(await ok.json()).id}`)).json();
  expect(s.lists[0].words.map((w) => w.lang)).toEqual(["en", "en"]);
});

test("mots anglais : onglet Mots en anglais, mission d'un enfant anglais, article « an » tout fait", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Leo", settings: { lang: "en" } } });

  // Onglet Mots : on passe aux mots anglais, et un nouveau mot y est créé en anglais.
  await page.goto("/#/words");
  await page.locator("#words-lang").getByRole("button", { name: "English" }).click();
  await expect(page.locator("#words-lang [aria-pressed=true]")).toHaveText("English");
  await expect(page.locator("#bank-input")).toHaveAttribute("placeholder", /a giraffe/);
  await page.fill("#bank-filter", "apple");
  await expect(page.locator("#bank-words .word-chips").first()).toContainText("n");
  await expect(page.locator("#bank-words li")).toHaveCount(1);
  await page.fill("#bank-filter", "");
  await page.fill("#bank-input", "a giraffe");
  await page.click("#bank-form button[type=submit]");
  await expect(page.locator("#bank-words li")).toHaveCount(1);
  const words = await (await page.request.get("/api/words")).json();
  expect(words.find((w) => w.text === "a giraffe")?.lang).toBe("en");

  // Mission : l'enfant est en anglais, la mission aussi ; on ne voit que des mots anglais.
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("#session-forward");
  await expect(page.locator("#session-lang [aria-pressed=true]")).toHaveText("English");
  await page.fill("#session-search", "apple");
  await page.locator("#session-results .suggestion:not(.create)").first().click();
  await page.fill("#session-search", "girafe");
  await expect(page.locator("#session-results .suggestion:not(.create)")).toHaveCount(0);
  await page.click("#session-forward");
  await page.locator("#session-form").getByRole("button", { name: /Créer la mission/ }).click();
  await expect(page.locator(".toast")).toContainText("Mission créée");

  const sessions = await (await page.request.get("/api/sessions")).json();
  await page.goto(`/#/play/${sessions[0].id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .fixed-char.article")).toHaveText("An");
  await expect(page.locator("#slots .slot")).toHaveCount(5); // a-p-p-l-e
  expect(errors).toEqual([]);
});

test("syllabes anglaises : « Assembler les syllabes » découpe à l'anglaise (rab-bit, ti-ger, ap-ple)", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Leo", settings: { lang: "en" } } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["a rabbit", "a tiger", "an apple"].map((t) => words.find((w) => w.text === t).id);
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "syllables", word_ids: ids, level: "help", config: { syl_max: 3 } } })).json();
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".syl-row")).toHaveCount(3);
  await expect(page.locator(".syl-row").first().locator(".fixed-char.article")).toHaveText("A");
  for (const row of await page.locator(".syl-row").all()) await expect(row.locator(".syl-slot")).toHaveCount(2);
  const tiles = (await page.locator("#tray .syl-tile").allTextContents()).map((x) => x.toLowerCase()).sort();
  expect(tiles).toEqual(["ap", "bit", "ger", "ple", "rab", "ti"]);
  expect(errors).toEqual([]);
});
