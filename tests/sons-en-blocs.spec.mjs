import { test, expect } from "@playwright/test";
import { signup, trackErrors, solveWithHints } from "./helpers.mjs";

/** Une mission sur des mots du son « ou », pour un enfant avec « Sons en blocs » allumé (sauf précision). */
async function ouMission(page, { level = "normal", kind = "spell", graphemes = true, texts = ["le chou", "la poule", "le hibou"] } = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  await page.request.patch(`/api/children/${child.id}`, { data: { settings: { ...child.settings, graphemes, pace: "manual" } } });
  const words = await (await page.request.get("/api/words")).json();
  const ids = texts.map((t) => words.find((w) => w.text === t).id);
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind, level, word_ids: ids, name: "Son ou" } })).json();
  return { child, id: s.id };
}

/** Pose les lettres du mot dans l'ordre (sans l'article), puis valide. */
async function spell(page, letters) {
  for (const ch of letters) await page.locator("#tray .tile").filter({ hasText: new RegExp(`^${ch}$`) }).first().click();
  await page.click("#validate-btn");
}

test("découpe en graphèmes : sons de plusieurs lettres, lettres muettes, son de la mission", async ({ page }) => {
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

test("niveau avec aide : « ou » et « ch » se posent d'un seul bloc, « ou » est le son de la mission", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await ouMission(page, { level: "help" });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("body")).toHaveClass(/gph-on/);
  // « Le chou » : deux cases, « ch » et « ou ».
  await expect(page.locator("#slots .slot")).toHaveCount(2);
  await expect(page.locator("#slots .slot.gph-slot")).toHaveCount(2);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveCount(2);
  await expect(page.locator("#tray .tile.gph-target")).toHaveCount(1);
  await expect(page.locator("#tray .tile.gph-target")).toHaveText("ou");
  await expect(page.locator("#tray .tile.gph-target")).toHaveAttribute("aria-label", /Son ou/);
  await solveWithHints(page);
  await expect(page.locator("#slots .slot.right")).toHaveCount(2);
  await page.click("#next-word-btn");
  // « La poule » : p, ou, l, e.
  await expect(page.locator("#slots .slot")).toHaveCount(4);
  await expect(page.locator("#slots .slot.gph-slot")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("niveau normal : tuiles lettre par lettre, l'arc apparaît une fois le mot trouvé", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await ouMission(page);
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot")).toHaveCount(4);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveCount(0); // les tuiles ne donnent pas la réponse
  await expect(page.locator("#slots .gph")).toHaveCount(2); // « ch » et « ou » regroupés…
  await expect(page.locator("#slots .gph.gph-show")).toHaveCount(0); // … sans arc avant la réponse
  await spell(page, ["c", "h", "o", "u"]);
  await expect(page.locator("#feedback.good")).toBeVisible();
  await expect(page.locator("#slots .gph.gph-show")).toHaveCount(2);
  await expect(page.locator("#slots .gph.gph-target")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("le bon mot parmi 3 et le mot modèle montrent les arcs ; réglage éteint, rien ne change", async ({ page }) => {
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

test("pendant la mission, l'enfant allume « Sons en blocs » dans ⚙️ et le choix est gardé", async ({ page }) => {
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

test("l'adulte corrige la découpe d'un mot ; la mission suit sa découpe ; changer le texte l'efface", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await ouMission(page, { level: "help", texts: ["le chou"] });
  // Dans ses mots, « ⌒ » ouvre la découpe de « le chou » : on sépare « o » et « u ».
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
  }).toBe("[3]"); // « c » reste relié à « h »

  // Dans la mission « avec aide » : « ch », puis « o » et « u » séparés.
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot")).toHaveCount(3);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveCount(1);
  await expect(page.locator("#tray .tile.gph-tile")).toHaveText("ch");

  // Retour à la découpe automatique, puis changer le texte efface aussi une découpe corrigée.
  await page.request.patch(`/api/words/${word.id}`, { data: { graphemes: [3, 5] } });
  expect((await (await page.request.patch(`/api/words/${word.id}`, { data: { graphemes: null } })).json()).graphemes).toBeNull();
  await page.request.patch(`/api/words/${word.id}`, { data: { graphemes: [3] } });
  expect((await (await page.request.patch(`/api/words/${word.id}`, { data: { text: "le choux" } })).json()).graphemes).toBeNull();
  expect(errors).toEqual([]);
});

test("découpe corrigée : relier des lettres donne un bloc, et son son s'il en a un", async ({ page }) => {
  await page.goto("/");
  const out = await page.evaluate(async () => {
    const { graphemes, joinsOf } = await import("/js/graphemes.js");
    const cut = (text, joins, silent = []) => graphemes(text, "fr", silent, joins).units.map((u) => u.text + ":" + u.sound).join(" ");
    return {
      femme: cut("femme", [2]), // même découpe que l'automatique : les sons lus dans le mot restent
      ville: cut("ville", [1, 2]), // « ill » relié à la main : son son tout seul
      none: cut("chou", []), // « c » et « h » séparés : chacun garde le son de la découpe automatique, s'il en a un
      joins: joinsOf(graphemes("le bateau").units),
    };
  });
  expect(out.femme).toBe("f:f e:è mm:m e:");
  expect(out.ville).toBe("v:v ill:ill e:");
  expect(out.none).toBe("c:k h: o:o u:u");
  expect(out.joins).toEqual([6, 7]);
});
