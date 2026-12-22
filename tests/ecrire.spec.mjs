import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

async function mission(page, { texts, settings = {}, lang = "fr", ...data }) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo", settings } })).json();
  const ids = [];
  for (const text of texts) ids.push((await (await page.request.post("/api/words", { data: { text, lang } })).json()).id);
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Écrire", kind: "write", ...data } });
  expect(res.ok()).toBeTruthy();
  return { child, id: (await res.json()).id };
}
const start = async (page, id) => { await page.goto(`/#/play/${id}`); await page.click("#play-intro-start"); };
const key = (page, ch) => page.locator(".write-key").and(page.locator(`[aria-label="${ch === " " ? "Espace" : ch}"]`)).click();
const type = async (page, text) => { for (const ch of text) await key(page, ch); };
const line = (page) => page.locator(".write-ch").evaluateAll((all) => all.map((x) => x.textContent).join(""));

test("écrire le mot : clavier à l'écran, article tout fait, lettre fausse puis juste", async ({ page }) => {
  const errors = trackErrors(page);
  const { id, child } = await mission(page, { texts: ["la forêt", "une pomme de terre"], config: { show_model: true } });
  await start(page, id);
  // Ni tuiles, ni modèle, même si la demande en contient un.
  await expect(page.locator("#model-wrap")).toBeHidden();
  await expect(page.locator("#tray")).toBeHidden();
  await expect(page.locator(".write-article")).toHaveText("La ");
  await expect(page.locator("#write-ok")).toBeDisabled();
  await type(page, "foret");
  await page.click("#write-ok");
  await expect(page.locator(".write-ch.wrong")).toHaveText(["e"]);
  await expect(page.locator("#feedback")).toHaveText("4 lettres justes. Change la lettre marquée ✗.");
  // Le curseur attend juste après la lettre fausse : on efface et on écrit la bonne.
  await key(page, "Effacer la lettre");
  await type(page, "ê");
  expect(await line(page)).toBe("forêt");
  await page.click("#write-ok");
  await expect(page.locator("#feedback")).toHaveClass(/good/);
  await expect(page.locator("#progress-text")).toHaveText("2/2");
  // Une lettre oubliée au milieu : l'endroit est montré, les autres lettres restent justes.
  await type(page, "pome de terre");
  await page.click("#write-ok");
  await expect(page.locator(".write-gap")).toHaveCount(1);
  await expect(page.locator(".write-ch.wrong")).toHaveCount(0);
  await expect(page.locator("#feedback")).toContainText("Il manque une lettre.");
  await type(page, "m");
  await page.click("#write-ok");
  await expect(page.locator("#screen-results")).toBeVisible();
  const hist = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  expect(JSON.stringify(hist)).toContain("La foret");
  expect(errors).toEqual([]);
});

test("écrire le mot : clavier d'ordinateur, accent en deux touches, flèches, mode continu et mot passé", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { texts: ["la fête", "le cœur", "le chat"], mode: "continuous" });
  await start(page, id);
  await page.keyboard.type("fte");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Dead", bubbles: true })));
  await page.keyboard.type("e");
  expect(await line(page)).toBe("fête");
  await page.keyboard.press("Enter");
  await expect(page.locator("#progress-text")).toHaveText("2/3");
  await page.keyboard.type("COEUR"); // majuscules et « oe » acceptés
  await page.keyboard.press("Enter");
  await expect(page.locator("#progress-text")).toHaveText("3/3");
  await page.keyboard.type("cha");
  await page.keyboard.press("Enter");
  await expect(page.locator("#screen-results")).toBeVisible();
  await expect(page.locator(".result-item.ok")).toHaveCount(2);
  await expect(page.locator(".result-item.ko")).toContainText("Ta réponse : Le cha");
  await page.click("#fix-btn");
  await page.click("#skip-btn");
  await expect(page.locator(".result-item.ko")).toContainText("Mot passé");
  expect(errors).toEqual([]);
});

test("écrire le mot avec aide : un trait par lettre, l'ampoule écrit la suivante", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { texts: ["le chat"], level: "help", article: true });
  await start(page, id);
  await expect(page.locator(".write-dash:not(.space)")).toHaveCount(6);
  await page.click("#hint-btn");
  expect(await line(page)).toBe("L");
  await page.click("#hint-btn");
  await expect(page.locator("#feedback")).toContainText("Écris d'abord une lettre toi-même");
  await type(page, "e chet");
  await page.click("#hint-btn"); // remplace le « e » par « a »
  expect((await line(page)).replace("\u00a0", " ")).toBe("Le chat");
  await page.click("#write-ok");
  await expect(page.locator("#screen-results")).toBeVisible();
  expect(errors).toEqual([]);
});

test("écrire le mot : dernière étape d'un parcours, et réglages adaptés dans le formulaire", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { texts: ["le chat"], kind: "path", config: { show_model: true, steps: [{ kind: "choose", level: "help" }, { kind: "write", level: "advanced" }] } });
  const step2 = await (await page.request.get(`/api/sessions/${id}?step=2`)).json();
  expect(step2).toMatchObject({ kind: "write", level: "normal", show_model: false });
  await start(page, id);
  await page.click("#model-skip");
  await page.locator(".choice-answer", { hasText: /^Le chat$/ }).click();
  await page.click("#next-btn");
  await expect(page.locator("#path-next-text")).toContainText("Écrire le mot");
  await page.click("#path-continue");
  await page.click("#play-intro-start");
  await type(page, "chat");
  await page.click("#write-ok");
  await page.click("#next-btn");
  await expect(page.locator("#end-sub")).toContainText("Parcours fini");

  await page.goto("/#/sessions");
  await page.click("text=+ Nouvelle mission");
  await page.click('.kind-choice:has-text("Écrire le mot")');
  await page.click("#session-forward");
  await page.fill("#session-search", "la girafe");
  await page.locator("#session-results .suggestion").first().click();
  await page.click("#session-forward");
  await expect(page.locator("#session-level-advanced")).toBeHidden();
  await expect(page.locator("#session-model-field")).toBeHidden();
  await expect(page.locator("#session-article-text")).toContainText("Écrire aussi l'article");
  expect(errors).toEqual([]);
});

test("écrire le mot : clavier anglais, touches assez grandes, Valider visible sans défiler", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  await page.setViewportSize({ width: 390, height: 664 }); // iPhone, barres de Safari comprises
  const { id } = await mission(page, { texts: ["a bird"], lang: "en", settings: { lang: "en" } });
  await start(page, id);
  await expect(page.locator(".write-key").first()).toHaveText("q");
  await expect(page.locator(".write-key.accent")).toHaveCount(0);
  const box = await page.locator(".write-key").first().boundingBox();
  expect(box.width).toBeGreaterThan(28);
  expect(box.height).toBeGreaterThanOrEqual(44);
  const check = await page.locator("#write-ok").boundingBox();
  expect(check.y + check.height).toBeLessThanOrEqual(664);
  expect(await page.evaluate(() => window.__i18nMissing ? [...window.__i18nMissing] : [])).toEqual([]);
});

test("écrire le mot : ponctuation toute faite, chiffres, lettres inversées, « oe » et apostrophe", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { texts: ["Où es-tu ?", "10 euros", "le chat", "le cœur", "aujourd'hui"] });
  await start(page, id);
  const feedback = page.locator("#feedback");
  const next = async (n) => { await page.click("#write-ok"); await expect(feedback).toHaveClass(/good/); if (n) await expect(page.locator("#progress-text")).toHaveText(`${n}/5`); };
  await expect(page.locator(".write-article")).toHaveText(" ?");
  await page.click("#speak-btn", { force: true }); // après un clic, Espace écrit une espace
  await page.keyboard.type("ou");
  await page.keyboard.press("Backspace");
  await key(page, "ù");
  await page.keyboard.type(" es-tu");
  expect((await line(page)).replace("\u00a0", " ")).toBe("Où es-tu");
  await next(2);
  await type(page, "10 euros");
  await next(3);
  await type(page, "caht");
  await page.click("#write-ok");
  await expect(feedback).toHaveText("2 lettres justes. Deux lettres sont inversées : celles marquées ✗.");
  await page.click("#clear-btn");
  await page.keyboard.type("chat");
  await next(4);
  await type(page, "coeurr");
  await page.click("#write-ok");
  expect(await line(page)).toBe("cœurr");
  await expect(page.locator(".write-ch.wrong")).toHaveCount(1);
  await expect(feedback).toContainText("Enlève la lettre marquée ✗.");
  await key(page, "Effacer la lettre");
  await next(5);
  await type(page, "aujourdhui");
  await page.click("#write-ok");
  await expect(feedback).toContainText("Il manque une apostrophe.");
  await key(page, "Apostrophe");
  await next();
  expect(errors).toEqual([]);
});
