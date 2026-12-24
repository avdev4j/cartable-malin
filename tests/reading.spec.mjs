import { expect } from "@playwright/test";
import { test, signup, trackErrors, acceptDialogs } from "./helpers.mjs";

const TEXT = "Le petit chat dort sur le tapis. Il rêve d'une souris.\n\nQuand il se réveille, il a très faim. Il court vers sa gamelle !";

test("reading: the guide pastes a text, sets its layout, the child reads it page by page", async ({ page }) => {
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

  // Settings: no level or mode, the layout and its preview.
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

  // The child reads: one paragraph per page, coloured syllables, a tapped word is read and its line is highlighted.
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

  // ⚙️: the child removes the coloured syllables, the text is redrawn.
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

  // History: the reading, without a score, with the words listened to. It does not count in the words' success.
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

/** A "photo" made in the page: a short poem, with a shadow that darkens one side and some grain. */
async function photo(page, { turn = false } = {}) {
  const b64 = await page.evaluate((turn) => {
    const lines = ["Le petit chat dort sur le tapis,", "Il rêve d'une souris grise.", "Quand il se réveille enfin,", "Il court vers sa gamelle."];
    const c = document.createElement("canvas");
    c.width = 1400; c.height = 620;
    const x = c.getContext("2d");
    x.fillStyle = "#f4f1ea"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#111"; x.font = "52px sans-serif";
    lines.forEach((l, i) => x.fillText(l, 70, 120 + i * 120));
    // Shadow of a hand on the left, and photo grain.
    const g = x.createLinearGradient(0, 0, c.width, 0);
    g.addColorStop(0, "rgba(0,0,0,.55)"); g.addColorStop(0.5, "rgba(0,0,0,.15)"); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height);
    let seed = 7;
    for (let i = 0; i < d.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const n = ((seed / 2147483647) - 0.5) * 30;
      d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n;
    }
    x.putImageData(d, 0, 0);
    let out = c;
    if (turn) {
      out = document.createElement("canvas");
      out.width = c.height; out.height = c.width;
      const y = out.getContext("2d");
      y.translate(out.width / 2, out.height / 2); y.rotate(-Math.PI / 2); y.drawImage(c, -c.width / 2, -c.height / 2);
    }
    return out.toDataURL("image/jpeg", 0.7).split(",")[1];
  }, turn);
  return { name: "page.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
}

test("reading: a photo of a page is read, its lines are kept and its text goes into the mission", async ({ page }) => {
  test.setTimeout(150000);
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("text=+ Nouvelle mission");
  await page.click('.kind-choice:has-text("Lire un texte")');
  await page.click("#session-forward");
  await page.setInputFiles("#session-read-photo", await photo(page));
  await expect(page.locator("#session-read-ocr")).toContainText("lus sur la photo", { timeout: 100000 });
  const value = await page.inputValue("#session-read-text");
  // The lines of the poem stay one under the other, the apostrophe is the right one, with no stain from the shadow.
  const lines = value.split("\n");
  expect(lines.length).toBe(4);
  expect(lines[0]).toContain("chat");
  expect(lines[1]).toMatch(/^Il rêve d’une souris/);
  expect(lines[3]).toContain("gamelle");
  expect(value).not.toMatch(/[_|"]/);
  await expect(page.locator("#session-forward")).toBeEnabled();

  // A page taken sideways (in landscape) is put upright.
  await page.click("#session-read-clear");
  await expect(page.locator("#session-read-text")).toHaveValue("");
  await page.setInputFiles("#session-read-photo", await photo(page, { turn: true }));
  await expect(page.locator("#session-read-text")).toHaveValue(/souris/, { timeout: 100000 });
  expect((await page.inputValue("#session-read-text")).split(/\n+/)).toHaveLength(4);

  // In the preview, each line of the poem is on its own line.
  await page.click("#session-forward");
  await page.click('.read-format-row:has-text("Le texte s\'affiche") button:has-text("en entier")');
  await expect(page.locator("#session-read-preview .read-par")).toContainText("gamelle");
  expect(await page.locator("#session-read-preview br").count() + await page.locator("#session-read-preview .read-par").count()).toBe(4);
  expect(errors).toEqual([]);
});

test("reading: the text read from the photo is tidied up", async ({ page }) => {
  await page.goto("/");
  const out = await page.evaluate(async () => {
    const { pageText, tidy } = await import("/js/ocr.js");
    const w = (text, confidence = 95) => ({ text, confidence });
    const line = (...words) => ({ words });
    const blocks = [{ paragraphs: [{ lines: [
      line(w("Noël,"), w("Noël"), w("!"), w("Viens,"), w("je"), w("t\"appelle,", 41)),
      line(w("û", 30), w("roscg", 12)),
      line(w("Et"), w("je"), w("t’attends,"), w("le"), w("cœur"), w("battant.")),
      line(w("Ï", 40), w("_", 60)),
      line(w("Il"), w("court"), w("vers"), w("sa"), w("ga-")),
      line(w("melle"), w("et"), w("mange"), w("tout.")),
    ] }] }];
    return { text: pageText(blocks), tidy: tidy("Noël,Noël! Viens"), il: tidy("I ! rêve d'une souris.\nI! court. Ah ! oui") };
  });
  expect(out.text).toBe("Noël, Noël ! Viens, je t’appelle,\nEt je t’attends, le cœur battant.\nIl court vers sa gamelle et mange tout.");
  expect(out.tidy).toBe("Noël, Noël ! Viens");
  expect(out.il).toBe("Il rêve d’une souris.\nIl court. Ah ! oui");
});

test("reading: the server checks the text, and the child sees the mission in their list", async ({ page }) => {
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

  // One sentence at a time: 4 sentences, 4 pages.
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toHaveText("Un texte à lire, en 4 parties.");

  // On the child's side: the mission is in their list.
  const access = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await page.context().browser().newContext({ baseURL: `http://localhost:${process.env.PW_PORT || 8788}` });
  expect((await kid.request.post("/api/kid/login", { data: { family: access.family_code, code: access.access_code } })).ok()).toBeTruthy();
  const list = await (await kid.request.get("/api/kid/sessions")).json();
  expect(list.some((x) => x.id === id && x.kind === "read" && x.word_count === 1)).toBeTruthy();
  await kid.close();
});

test("reading: in English, nothing is forgotten", async ({ page }) => {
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
