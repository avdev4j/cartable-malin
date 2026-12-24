import { test, expect } from "@playwright/test";
import { signup, trackErrors, solveWithHints } from "./helpers.mjs";

/** A mission on words with the « ou » sound, for a child with sound blocks on (unless stated otherwise). */
async function ouMission(page, { level = "normal", kind = "spell", graphemes = true, texts = ["le chou", "la poule", "le hibou"] } = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  await page.request.patch(`/api/children/${child.id}`, { data: { settings: { ...child.settings, graphemes, pace: "manual" } } });
  const words = await (await page.request.get("/api/words")).json();
  const ids = texts.map((t) => words.find((w) => w.text === t).id);
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind, level, word_ids: ids, name: "Son ou" } })).json();
  return { child, id: s.id };
}

/** Places the letters of the word in order (without the article), then checks. */
async function spell(page, letters) {
  for (const ch of letters) await page.locator("#tray .tile").filter({ hasText: new RegExp(`^${ch}$`) }).first().click();
  await page.click("#validate-btn");
}

test("splitting into graphemes: sounds of several letters, silent letters, the mission's sound", async ({ page }) => {
  await page.goto("/");
  const out = await page.evaluate(async () => {
    const { graphemes, targetSounds } = await import("/js/graphemes.js");
    const cut = (text, lang = "fr", silent = []) => graphemes(text, lang, silent).units.map((u) => u.text + ":" + u.sound).join(" ");
    return {
      loup: cut("le loup", "fr", [6]),
      paille: cut("la paille"),
      chien: cut("le chien"),
      bateau: cut("le bateau"),
      semaine: cut("la semaine"),
      soleil: cut("le soleil"),
      parler: cut("parler", "fr", [5]),
      ville: cut("la ville"),
      sheep: cut("a sheep", "en"),
      night: cut("night", "en"),
      cake: cut("a cake", "en"),
      units: graphemes("l'oiseau").unit,
      ou: targetSounds([{ tags: ["CP", "son ou"] }, { tags: ["son ou"] }, { tags: ["animaux"] }]),
      none: targetSounds([{ tags: ["son ou"] }, { tags: ["animaux"] }, { tags: ["nature"] }]),
      sh: targetSounds([{ tags: ["sound sh"] }]),
    };
  });
  expect(out.loup).toBe("l:l e:e l:l ou:ou p:");
  expect(out.paille).toBe("l:l a:a p:p a:a ill:ill e:");
  expect(out.chien).toBe("l:l e:e ch:ch i:i en:in");
  expect(out.bateau).toBe("l:l e:e b:b a:a t:t eau:o");
  expect(out.semaine).toBe("l:l a:a s:s e:e m:m ai:è n:n e:");
  expect(out.soleil).toBe("l:l e:e s:s o:o l:l e:è il:ill");
  expect(out.parler).toBe("p:p a:a r:r l:l e:é r:");
  expect(out.ville).toBe("l:l a:a v:v i:i ll:l e:");
  expect(out.sheep).toBe("a:a sh:sh ee:ee p:p");
  expect(out.night).toBe("n:n igh:igh t:t");
  expect(out.cake).toBe("a:a c:c a:a k:k e:");
  expect(out.units).toEqual([0, -1, 1, 1, 2, 3, 3, 3]); // l ' oi s eau
  expect(out.ou).toEqual(["ou"]);
  expect(out.none).toEqual([]);
  expect(out.sh).toEqual(["sh"]);
});

test("with help level: « ou » and « ch » are placed as a single block, « ou » is the mission's sound", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await ouMission(page, { level: "help" });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("body")).toHaveClass(/gph-on/);
  // « Le chou »: two slots, « ch » and « ou ».
  await expect(page.locator("#slots .slot")).toHaveCount(2);
  await expect(page.locator("#slots .slot.gph-slot")).toHaveCount(2);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveCount(2);
  await expect(page.locator("#tray .tile.gph-target")).toHaveCount(1);
  await expect(page.locator("#tray .tile.gph-target")).toHaveText("ou");
  await expect(page.locator("#tray .tile.gph-target")).toHaveAttribute("aria-label", /Son ou/);
  await solveWithHints(page);
  await expect(page.locator("#slots .slot.right")).toHaveCount(2);
  await page.click("#next-word-btn");
  // « La poule »: p, ou, l, e.
  await expect(page.locator("#slots .slot")).toHaveCount(4);
  await expect(page.locator("#slots .slot.gph-slot")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("normal level: tiles letter by letter, the arc appears once the word is found", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await ouMission(page);
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot")).toHaveCount(4);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveCount(0); // the tiles don't give the answer away
  await expect(page.locator("#slots .gph")).toHaveCount(2); // « ch » and « ou » grouped…
  await expect(page.locator("#slots .gph.gph-show")).toHaveCount(0); // … without an arc before the answer
  await spell(page, ["c", "h", "o", "u"]);
  await expect(page.locator("#feedback.good")).toBeVisible();
  await expect(page.locator("#slots .gph.gph-show")).toHaveCount(2);
  await expect(page.locator("#slots .gph.gph-target")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("the right word out of 3 and the model word show the arcs; with the setting off, nothing changes", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await ouMission(page, { kind: "choose" });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".choice-answer").first()).toBeVisible();
  expect(await page.locator(".choice-answer .gph.gph-show").count()).toBeGreaterThan(0);
  expect(errors).toEqual([]);

  const other = await ouMission(page, { graphemes: false });
  await page.goto(`/#/play/${other.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot")).toHaveCount(4);
  await expect(page.locator("body")).not.toHaveClass(/gph-on/);
  await expect(page.locator("#slots .gph")).toHaveCount(0);
});

test("during the mission, the child turns on « Sons en blocs » in ⚙️ and the choice is kept", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, id } = await ouMission(page, { graphemes: false });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .gph")).toHaveCount(0);
  await page.click("#font-btn");
  await page.getByRole("switch", { name: "Sons en blocs" }).click();
  await expect(page.getByRole("switch", { name: "Sons en blocs" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("body")).toHaveClass(/gph-on/);
  await expect(page.locator("#slots .gph")).toHaveCount(2);
  await expect.poll(async () => {
    const kids = await (await page.request.get("/api/children")).json();
    return kids.find((k) => k.id === child.id).settings.graphemes;
  }).toBe(true);
  expect(errors).toEqual([]);
});

test("the adult corrects a word's split; the mission follows it; changing the text clears it", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await ouMission(page, { level: "help", texts: ["le chou"] });
  // In their words, « ⌒ » opens the split of « le chou »: we separate « o » and « u ».
  await page.goto("/#/words");
  await page.fill("#bank-filter", "le chou");
  const item = page.locator("#bank-words .word-item").filter({ hasText: "ta voix" }).or(page.locator("#bank-words .word-item")).first();
  await item.getByRole("button", { name: /Sons en blocs : corriger la découpe pour le chou/ }).click();
  await expect(page.locator(".gph-edit .gph-preview .gph")).toHaveCount(2); // « ch », « ou »
  await page.getByRole("button", { name: "Séparer o et u" }).click();
  await expect(page.locator(".gph-edit .gph-preview .gph")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "↺ Revenir à la découpe automatique" })).toBeVisible();
  let word;
  await expect.poll(async () => {
    word = (await (await page.request.get("/api/words")).json()).find((w) => w.text === "le chou");
    return JSON.stringify(word.graphemes);
  }).toBe("[3]"); // « c » stays joined to « h »

  // In the "with help" mission: « ch », then « o » and « u » separate.
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot")).toHaveCount(3);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveCount(1);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveText("ch");

  // Back to the automatic split, then changing the text also clears a corrected split.
  await page.request.patch(`/api/words/${word.id}`, { data: { graphemes: [3, 5] } });
  expect((await (await page.request.patch(`/api/words/${word.id}`, { data: { graphemes: null } })).json()).graphemes).toBeNull();
  await page.request.patch(`/api/words/${word.id}`, { data: { graphemes: [3] } });
  expect((await (await page.request.patch(`/api/words/${word.id}`, { data: { text: "le choux" } })).json()).graphemes).toBeNull();
  expect(errors).toEqual([]);
});

test("corrected split: joining letters makes a block, with its sound if it has one", async ({ page }) => {
  await page.goto("/");
  const out = await page.evaluate(async () => {
    const { graphemes, joinsOf } = await import("/js/graphemes.js");
    const cut = (text, joins, silent = []) => graphemes(text, "fr", silent, joins).units.map((u) => u.text + ":" + u.sound).join(" ");
    return {
      femme: cut("femme", [2]), // same split as the automatic one: the sounds read within the word stay
      ville: cut("ville", [1, 2]), // « ill » joined by hand: its sound on its own
      none: cut("chou", []), // « c » and « h » separated: each keeps the sound from the automatic split, if it has one
      joins: joinsOf(graphemes("le bateau").units),
    };
  });
  expect(out.femme).toBe("f:f e:è mm:m e:");
  expect(out.ville).toBe("v:v ill:ill e:");
  expect(out.none).toBe("c:k h: o:o u:u");
  expect(out.joins).toEqual([6, 7]);
});
