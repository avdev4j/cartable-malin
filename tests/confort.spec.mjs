import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

const PICS = "ABCDEFGHJKMNPRST";
const NAMES = ["chien", "chat", "lapin", "renard", "ours", "panda", "grenouille", "singe", "lion", "cochon", "vache", "poule", "poisson", "papillon", "tortue", "éléphant"];

async function setup(page, settings = {}) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  if (Object.keys(settings).length) await page.request.patch(`/api/children/${child.id}`, { data: { settings: { ...child.settings, ...settings } } });
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat", "la girafe", "le lapin"].map((t) => words.find((w) => w.text === t).id);
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "choose", word_ids: ids, name: "Choix" } })).json();
  return { child, s };
}

test("code en images : l'enfant touche 5 images pour entrer", async ({ page, browser }) => {
  const { child } = await setup(page);
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { pictures: true } })).json();
  expect(access_code).toMatch(/^IMG[A-HJKMNPRST]{5}$/);
  await page.goto("/#/children");
  await page.getByRole("button", { name: /Accès enfant/ }).click();
  await expect(page.locator(".access-pics .access-pic")).toHaveCount(5);

  const kid = await browser.newPage();
  await kid.goto("/#/enfant");
  // Appareil neuf : le code de famille d'abord (une seule fois), puis le code de l'enfant.
  await kid.fill("#kid-family", family_code);
  await kid.click("#kid-family-form button[type=submit]");
  // Mauvaises images d'abord, puis les bonnes.
  for (let k = 0; k < 5; k++) await kid.getByRole("button", { name: NAMES[(PICS.indexOf(access_code[3]) + 1) % 16], exact: true }).click();
  await expect(kid.locator("#kid-pics-error")).toContainText("pas les bonnes images");
  await expect(kid.locator(".kid-pics-chosen .on")).toHaveCount(0);
  const right = [...access_code.slice(3)].map((c) => kid.getByRole("button", { name: NAMES[PICS.indexOf(c)], exact: true }));
  await right[0].click();
  await kid.waitForTimeout(1000); // l'enfant recommence tout de suite : ses nouvelles images restent
  await expect(kid.locator(".kid-pics-chosen .on")).toHaveCount(1);
  for (const pic of right.slice(1)) await pic.click();
  await expect(kid.locator("#kid-sessions")).toContainText("Choix");
  await expect(kid.locator(".kid-session .btn-say").first()).toBeVisible();
});

test("rythme « je passe moi-même », mode calme, consigne et points de progression", async ({ page }) => {
  const errors = trackErrors(page);
  const { s } = await setup(page, { pace: "manual", calm: true });
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#instruction")).toContainText("bien écrit");
  await expect(page.locator("#progress-dots span")).toHaveCount(3);
  await expect(page.locator("#progress-dots span.current")).toHaveCount(1);
  // La bonne réponse : celle qui correspond au mot lu (on la retrouve dans les données de la page).
  const answers = await page.locator(".choice-answer").allTextContents();
  const right = answers.find((a) => ["Le chat", "La girafe", "Le lapin"].includes(a));
  await page.locator(".choice-answer").filter({ hasText: new RegExp(`^${right}$`) }).click();
  await expect(page.locator("#next-word-btn")).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(page.locator("#progress-dots span.done")).toHaveCount(0); // pas de passage automatique
  await expect(page.locator("#confetti span")).toHaveCount(0); // mode calme
  await page.click("#next-word-btn");
  await expect(page.locator("#progress-dots span.done")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("pause : la série reprend là où l'enfant s'était arrêté", async ({ page }) => {
  const { s } = await setup(page);
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await page.click("#skip-btn");
  await expect(page.locator("#progress-dots span.done")).toHaveCount(1, { timeout: 5000 });
  await page.click("#quit-btn");
  await page.goto(`/#/play/${s.id}`);
  await expect(page.locator("#play-intro-paused")).toContainText("1 mot déjà fait");
  await page.click("#play-intro-resume");
  await expect(page.locator("#progress-text")).toHaveText("2/3");
});

test("« montrer le mot avant » est une option de la mission", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = [words.find((w) => w.text === "le chat").id];
  const withModel = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, config: { show_model: true } } })).json();
  const without = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids } })).json();
  await page.goto(`/#/play/${withModel.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#model-wrap")).toBeVisible();
  await page.click("#model-skip");
  await expect(page.locator("#model-again")).toBeVisible();
  await page.goto(`/#/play/${without.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#slots .slot").first()).toBeVisible();
  await expect(page.locator("#model-wrap")).toBeHidden();
  // Dans le formulaire de mission, la case existe ; elle n'est plus dans les réglages de l'enfant.
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click("#session-forward");
  await page.fill("#session-search", "le chat");
  await page.press("#session-search", "Enter");
  await page.click("#session-forward");
  await expect(page.locator("#session-model-field")).toBeVisible();
});

test("« montrer le mot avant » : bon mot parmi 3, et temps d'affichage", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = [words.find((w) => w.text === "le chat").id];
  // Par défaut, le mot reste jusqu'au bouton, puis les propositions arrivent.
  const choose = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "choose", word_ids: ids, config: { show_model: true } } })).json();
  await page.goto(`/#/play/${choose.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#model-wrap")).toBeVisible();
  await page.waitForTimeout(6000);
  await expect(page.locator("#model-wrap")).toBeVisible();
  await page.click("#model-skip");
  await expect(page.locator("#choices .choice-answer").first()).toBeVisible();
  await expect(page.locator("#model-again")).toBeVisible();
  // Avec un temps choisi, le mot se ferme seul.
  const timed = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "choose", word_ids: ids, config: { show_model: true, model_time: 3 } } })).json();
  await page.goto(`/#/play/${timed.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#model-wrap")).toBeVisible();
  await expect(page.locator("#model-wrap")).toBeHidden({ timeout: 6000 });
  await expect(page.locator("#choices .choice-answer").first()).toBeVisible();
  // Dans le formulaire, la case et le temps existent pour le bon mot parmi 3.
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.getByRole("radio", { name: /Le bon mot parmi 3/ }).click();
  await page.click("#session-forward");
  await page.fill("#session-search", "le chat");
  await page.press("#session-search", "Enter");
  await page.click("#session-forward");
  await expect(page.locator("#session-model-field")).toBeVisible();
  await expect(page.locator("#session-model-time-field")).toBeHidden();
  await page.check("#session-model");
  await expect(page.locator("#session-model-time")).toHaveValue("0");
});

test("le bon mot parmi 3 : les mots proposés suivent les réglages de lecture", async ({ page }) => {
  const { s } = await setup(page, { mirror_colors: true, syllables: true, size: "xlarge" });
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  const first = page.locator(".choice-answer").first();
  await expect(first).toBeVisible();
  // Syllabes en couleur, comme sur les tuiles ; pas de lettres muettes grisées (ce serait donner la réponse).
  await expect(first.locator(".ch.syl-a").first()).toHaveCSS("background-color", "rgb(219, 234, 254)");
  await expect(page.locator(".choice-answer .ch.silent")).toHaveCount(0);
  // Lettres qui se ressemblent : un « p » proposé prend sa couleur.
  const p = page.locator(".choice-answer .ch.mir-p");
  if (await p.count()) await expect(p.first()).toHaveCSS("color", "rgb(30, 158, 85)");
});

test("niveau avec aide : une lettre posée garde la couleur de sa syllabe", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  await page.request.patch(`/api/children/${child.id}`, { data: { settings: { ...child.settings, syllables: true } } });
  const words = await (await page.request.get("/api/words")).json();
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, level: "help", word_ids: [words.find((w) => w.text === "le lapin").id] } })).json();
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".slot.syl-a").first()).toHaveCSS("background-color", "rgb(219, 234, 254)");
  // On pose toutes les lettres : chaque tuile posée (non muette) a le fond de sa syllabe.
  const n = await page.locator(".slot").count();
  for (let k = 0; k < n; k++) await page.locator("#tray .tile").first().click();
  await expect(page.locator("#tray .tile")).toHaveCount(0);
  for (const [cls, bg] of [["syl-a", "rgb(219, 234, 254)"], ["syl-b", "rgb(255, 228, 236)"]]) {
    const tiles = page.locator(`.slot.${cls} .tile:not(.silent)`);
    for (let k = 0; k < await tiles.count(); k++) await expect(tiles.nth(k)).toHaveCSS("background-color", bg);
  }
});

test("ampoule : un indice tout de suite, puis une lettre posée avant chaque nouvel indice ; tables : « Passer ce calcul »", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, level: "help", word_ids: [words.find((w) => w.text === "le chat").id] } })).json();
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await page.click("#hint-btn"); // premier indice : tout de suite
  await expect(page.locator(".slot.locked .tile, .slot .tile.locked")).toHaveCount(1);
  await page.click("#hint-btn"); // deuxième : il faut d'abord poser une lettre
  await expect(page.locator("#feedback")).toContainText("Pose d'abord une lettre");
  await expect(page.locator(".slot .tile.locked")).toHaveCount(1);
  await page.locator("#tray .tile").first().click();
  await page.click("#hint-btn");
  await expect(page.locator(".slot .tile.locked")).toHaveCount(2);
  await expect(page.locator("#skip-btn")).toHaveText("⏭ Passer ce mot");
  const m = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "mult", config: { tables: [2], count: 10 } } })).json();
  await page.goto(`/#/play/${m.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#skip-btn")).toHaveText("⏭ Passer ce calcul");
});

test("réglages de l'enfant rangés en parties, la langue en premier ; séries courtes de 5", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  await page.goto("/#/children");
  await page.getByRole("button", { name: "Modifier Léo" }).click();
  const edit = page.locator(".row-edit");
  await expect(edit.locator(".settings-section")).toHaveText(["🌍 Langue", "📖 Aide à la lecture", "🎨 Écran", "🔊 Sons et voix", "⏱️ Rythme"]);
  await expect(edit).not.toContainText("Ce qui l'aide");
  await expect(edit).not.toContainText("Classe");
  await edit.getByLabel(/Séries courtes/).check();
  await edit.getByLabel(/Bruitages/).uncheck();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForTimeout(500);
  const kids = await (await page.request.get("/api/children")).json();
  expect(kids[0].settings).toMatchObject({ short_series: true, sounds: false });
  const words = await (await page.request.get("/api/words")).json();
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: words.slice(0, 7).map((w) => w.id) } })).json();
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#progress-dots span")).toHaveCount(4);
  await page.click("#font-btn");
  await expect(page.locator("#font-panel .font-panel-section")).toHaveText(["📖 Aide à la lecture", "🎨 Écran", "🔊 Sons et voix", "⏱️ Rythme"]);
  await expect(page.locator("#sound-toggles")).toContainText("Bruitages");
});

test("ma voix pour les consignes : enregistrer une phrase, elle est jouée comme fichier audio", async ({ page, browser }) => {
  await signup(page);
  // Une « voix » enregistrée (un petit fichier audio) pour la consigne de l'activité « reconstruire ».
  const put = await page.request.put("/api/phrases/instr_spell/audio", { headers: { "Content-Type": "audio/wav" }, data: Buffer.from("RIFF0000WAVEfmt ") });
  expect(put.ok()).toBeTruthy();
  expect((await page.request.put("/api/phrases/inconnue/audio", { headers: { "Content-Type": "audio/wav" }, data: Buffer.from("x") })).status()).toBe(404);
  expect(await (await page.request.get("/api/phrases")).json()).toEqual({ instr_spell: expect.any(Number) });
  await page.goto("/#/account");
  await expect(page.locator("#phrases-count")).toHaveText("1 phrase enregistrée sur 23");

  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [words[0].id] } })).json();
  const data = await (await page.request.get(`/api/sessions/${s.id}`)).json();
  expect(data.phrases).toEqual({ instr_spell: expect.any(Number) });
  expect(data.phrases_base).toBe("/api/phrases");
  // L'enfant y a accès avec son code, pas aux autres phrases.
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newContext();
  await kid.request.post(new URL("/api/kid/login", page.url()).href, { data: { family: family_code, code: access_code } });
  expect((await kid.request.get(new URL("/api/kid/phrases/instr_spell/audio", page.url()).href)).status()).toBe(200);
  expect((await kid.request.get(new URL("/api/kid/phrases/bravo/audio", page.url()).href)).status()).toBe(404);
  // Pendant la mission, le bouton 🔈 de la consigne utilise cet enregistrement.
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  const audioReq = page.waitForRequest((r) => r.url().includes("/api/phrases/instr_spell/audio"));
  await page.locator(".instruction .btn-say").click();
  await audioReq;
});

test("missions : 5 par enfant puis « Voir plus », filtre et recherche ; espace enfant : déjà faites repliées", async ({ page, browser }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = [];
  for (let i = 1; i <= 8; i++) ids.push((await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [words[i].id], name: `Mission ${i}` } })).json()).id);
  await page.request.post(`/api/sessions/${ids[0]}/results`, { data: { list_id: "part-1", play_id: "p1", words: [{ word_id: words[1].id, success: true, attempts: 1 }] } });
  await page.goto("/#/sessions");
  await expect(page.locator(".session-card")).toHaveCount(5);
  await page.getByRole("button", { name: /Voir plus \(3 autres\)/ }).click();
  await expect(page.locator(".session-card")).toHaveCount(8);
  await page.getByRole("button", { name: "Déjà jouées" }).click();
  await expect(page.locator(".session-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Toutes" }).click();
  await page.fill("#sessions-q", "mission 7");
  await expect(page.locator(".session-card")).toHaveCount(1);

  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { code: "LEO2026" } })).json();
  const kid = await browser.newPage();
  await kid.goto(`/#/enfant/${family_code}/${access_code}`);
  await expect(kid.locator("#kid-sessions > .kid-session")).toHaveCount(7);
  await expect(kid.locator(".kid-done summary")).toHaveText("✅ Missions déjà faites (1)");
  await kid.click(".kid-done summary");
  await expect(kid.locator(".kid-done .kid-session")).toHaveCount(1);
});

// Les boutons de « Mes réglages » montrent leur nouvel état quelle que soit l'activité.
for (const [name, data] of [
  ["choix du mot", { kind: "choose", texts: ["le chat", "la girafe"] }],
  ["tables, 3 réponses", { kind: "mult", config: { tables: [3], count: 10 } }],
  ["tables, pavé de chiffres", { kind: "mult", config: { tables: [3], count: 10, mult_mode: "type" } }],
  ["tables, groupes", { kind: "mult", config: { tables: [3], count: 10, mult_mode: "build" } }],
]) {
  test(`réglages pendant la mission : les boutons changent d'état (${name})`, async ({ page }) => {
    const errors = trackErrors(page);
    await signup(page);
    const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
    const words = await (await page.request.get("/api/words")).json();
    const word_ids = (data.texts || []).map((t) => words.find((w) => w.text === t).id);
    const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids, ...data } })).json();
    await page.goto(`/#/play/${s.id}`);
    await page.click("#play-intro-start");
    await page.click("#font-btn");
    const sw = page.locator("#screen-toggles .toggle-choice").filter({ hasText: "Mode calme" });
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await page.locator("#size-choices button").nth(2).click();
    await expect(page.locator("#size-choices button").nth(2)).toHaveAttribute("aria-pressed", "true");
    await page.locator("#theme-choices button").filter({ hasText: "Contraste" }).click();
    await expect(page.locator("#theme-choices button").filter({ hasText: "Contraste" })).toHaveAttribute("aria-pressed", "true");
    expect(errors).toEqual([]);
  });
}

test("la police et la taille de l'enfant s'appliquent aux consignes, aux messages et aux boutons", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo", settings: { font: "opendyslexic", size: "xlarge" } } })).json();
  const { id } = await (await page.request.post("/api/sessions", { data: { child_id: child.id, name: "Calculs", kind: "mult", config: { tables: [2], count: 3 } } })).json();
  const look = (sel) => page.locator(sel).first().evaluate((e) => { const s = getComputedStyle(e); return { font: s.fontFamily.split(",")[0].replace(/"/g, ""), size: parseFloat(s.fontSize) }; });
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-start")).toBeVisible();
  for (const sel of ["#play-intro-title", "#play-intro-text", "#play-intro-start"]) expect((await look(sel)).font).toBe("OpenDyslexic");
  await page.click("#play-intro-start");
  const big = await look("#instruction");
  expect(big.font).toBe("OpenDyslexic");
  expect((await look("#skip-btn")).font).toBe("OpenDyslexic");
  // Plus petit quand l'enfant choisit A.
  await page.click("#font-btn");
  await page.locator(".size-choice").first().click();
  expect((await look("#instruction")).size).toBeLessThan(big.size);
  await page.click("#font-close");
  // De retour dans le QG, l'adulte retrouve la police de l'app.
  await page.click("#quit-btn");
  await expect(page.locator("#screen-dashboard")).toBeVisible();
  expect((await look("#screen-dashboard .btn")).font).toBe("Fredoka");
});
