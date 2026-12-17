import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs } from "./helpers.mjs";

const TEXT = "Le petit chat dort sur le tapis. Il rêve d'une souris.\n\nQuand il se réveille, il a très faim. Il court vers sa gamelle !";

test("lecture : le guide colle un texte, règle sa mise en forme, l'enfant le lit page par page", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();

  await page.goto("/#/sessions");
  await page.click("text=+ Nouvelle mission");
  await page.click('.kind-choice:has-text("Lire un texte")');
  await page.click("#session-forward");
  await expect(page.locator("#session-content-q")).toHaveText("Quel texte ?");
  await expect(page.locator("#session-forward")).toBeDisabled();
  await page.fill("#session-read-text", TEXT);
  await expect(page.locator("#session-read-count")).toContainText("24 mots");
  await page.click("#session-forward");

  // Réglages : pas de niveau ni de mode, la mise en forme et son aperçu.
  await expect(page.locator("#session-level-field")).toBeHidden();
  await expect(page.locator("#session-mode-field")).toBeHidden();
  await expect(page.locator("#session-recap")).toContainText("Texte de 24 mots");
  await page.click('.read-format-row:has-text("Police") button:has-text("OpenDyslexic")');
  await page.locator('#session-read-options label.check:has-text("b d p q")').locator("input").check();
  const preview = page.locator("#session-read-preview");
  await expect(preview).toHaveClass(/rf-opendyslexic/);
  await expect(preview).toHaveClass(/r-mir/);
  await expect(preview.locator(".rw").first()).toHaveText("Le");
  await expect(preview).toContainText("2 parties");
  await page.fill("#session-name", "Le chat");
  await page.click("#session-create");
  await expect(page.locator(".session-card:has-text('Le chat')")).toContainText("Le petit chat dort");

  const s = (await (await page.request.get("/api/sessions")).json()).find((x) => x.name === "Le chat");
  expect(s.kind).toBe("read");
  expect(s.config.format.font).toBe("opendyslexic");
  expect(s.config.format.mirror).toBe(true);

  // L'enfant lit : un paragraphe par page, syllabes en couleur, un mot touché est lu et sa ligne est surlignée.
  await page.goto(`/#/play/${s.id}`);
  await expect(page.locator("#play-intro-text")).toHaveText("Un texte à lire, en 2 parties.");
  await page.click("#play-intro-start");
  const text = page.locator("#read-text");
  await expect(text).toContainText("Le petit chat dort sur le tapis.");
  await expect(text).not.toContainText("gamelle");
  await expect(text.locator(".syl-b").first()).toBeVisible();
  await expect(text.locator(".mir-p").first()).toBeVisible();
  await expect(page.locator("#progress-bar")).toHaveAttribute("aria-valuetext", "Partie 1 sur 2");
  await expect(page.locator("#read-prev")).toBeHidden();
  await text.locator('.rw[data-word="souris"]').click();
  await expect(text.locator('.rw[data-word="souris"]')).toHaveClass(/heard/);
  await expect(text.locator(".read-band.focus")).toHaveCount(1);

  // ⚙️ : l'enfant enlève les syllabes en couleur, le texte est redessiné.
  await page.click("#font-btn");
  await page.locator('#read-toggles button:has-text("Syllabes")').click();
  await page.click("#font-close");
  await expect(text.locator(".syl-b")).toHaveCount(0);

  await page.click("#read-next");
  await expect(text).toContainText("Il court vers sa gamelle !");
  await expect(page.locator("#read-next")).toHaveText("✔ J'ai fini de lire");
  await page.click("#read-next");
  await expect(page.locator("#screen-end")).toBeVisible();
  await page.locator(".eval-choice").nth(3).click();
  await expect(page.locator("#end-back-btn")).toBeVisible();

  // Historique : la lecture, sans score, avec les mots écoutés. Elle ne compte pas dans la réussite des mots.
  await page.waitForTimeout(500);
  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.words_played).toBe(0);
  await page.goto(`/#/child/${child.id}`);
  const play = page.locator(".history-play").first();
  await expect(play).toContainText("Texte lu");
  await expect(play).toContainText("1 mot écouté");
  await expect(play).toContainText("souris");
  expect(errors).toEqual([]);
});

test("lecture : une photo de page est lue et son texte arrive dans la mission", async ({ page }) => {
  test.setTimeout(120000);
  const errors = trackErrors(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("text=+ Nouvelle mission");
  await page.click('.kind-choice:has-text("Lire un texte")');
  await page.click("#session-forward");
  // Une « photo » faite dans la page : du texte noir sur fond blanc.
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1200; c.height = 360;
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#000"; x.font = "48px serif";
    x.fillText("Le petit chat dort sur le tapis.", 50, 110);
    x.fillText("Il rêve d'une souris grise.", 50, 220);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.setInputFiles("#session-read-photo", { name: "page.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.locator("#session-read-ocr")).toContainText("lus sur la photo", { timeout: 100000 });
  const value = await page.inputValue("#session-read-text");
  expect(value).toContain("chat");
  expect(value).toContain("souris");
  await expect(page.locator("#session-forward")).toBeEnabled();
  expect(errors).toEqual([]);
});

test("lecture : le serveur vérifie le texte, et l'enfant voit la mission dans sa liste", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const empty = await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "read", config: { text: "   " } } });
  expect(empty.status()).toBe(400);
  const long = await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "read", config: { text: "a ".repeat(3500) } } });
  expect(long.status()).toBe(400);
  const ok = await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "read", config: { text: TEXT, format: { font: "<b>", chunk: "sentence" } } } });
  expect(ok.status()).toBe(201);
  const { id } = await ok.json();
  const data = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(data.read.text).toBe(TEXT);
  expect(data.read.format.font).toBe("andika");
  expect(data.read.format.chunk).toBe("sentence");

  // Une phrase à la fois : 4 phrases, 4 pages.
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toHaveText("Un texte à lire, en 4 parties.");

  // Côté enfant : la mission est dans sa liste.
  const access = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await page.context().browser().newContext({ baseURL: "http://localhost:8788" });
  expect((await kid.request.post("/api/kid/login", { data: { family: access.family_code, code: access.access_code } })).ok()).toBeTruthy();
  const list = await (await kid.request.get("/api/kid/sessions")).json();
  expect(list.some((x) => x.id === id && x.kind === "read" && x.word_count === 1)).toBeTruthy();
  await kid.close();
});

test("lecture : en anglais, rien n'est oublié", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await page.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Leo", settings: { lang: "en" } } })).json();
  await page.goto("/#/sessions");
  await page.click("text=+ New mission");
  await page.click('.kind-choice:has-text("Read a text")');
  await page.click("#session-forward");
  await page.fill("#session-read-text", "The cat is asleep. It dreams of a mouse.\n\nThen it wakes up.");
  await page.click("#session-forward");
  await page.click("#session-create");
  await expect(page.locator(".session-card").first()).toContainText("The cat is asleep");
  const s = (await (await page.request.get("/api/sessions")).json())[0];
  expect(s.config.lang).toBe("en");
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await page.click("#read-next");
  await page.click("#read-next");
  await page.locator(".eval-choice").first().click();
  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator(".history-play").first()).toContainText("Text read");
  expect(await page.evaluate(() => [...(window.__i18nMissing || [])])).toEqual([]);
  expect(errors).toEqual([]);
});
