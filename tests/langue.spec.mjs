import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs } from "./helpers.mjs";

/** Textes demandés en anglais sans traduction depuis le chargement de la page. */
const missing = (page) => page.evaluate(() => [...(window.__i18nMissing || [])]);

test("langue : l'écran de connexion passe en anglais et s'en souvient", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.click('.lang-switch [data-lang="en"]');
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("Your clever school bag: homework, made fun")).toBeVisible();
  await expect(page.locator('.lang-switch [data-lang="en"]')).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByText("Your clever school bag: homework, made fun")).toBeVisible();
  await page.click('.lang-switch [data-lang="fr"]');
  await expect(page.getByText("Les devoirs, en s'amusant")).toBeVisible();
  expect(await missing(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("langue : tout le QG et une mission en anglais, sans texte oublié", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await page.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Leo", settings: { lang: "en" } } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat", "la girafe"].map((t) => words.find((w) => w.text === t).id);
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids } })).json();
  const mult = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "mult", config: { tables: [3], count: 5, mult_steps: ["build", "choose", "type"] } } })).json();

  await page.goto("/#/sessions");
  await expect(page.getByRole("button", { name: "+ New mission" })).toBeVisible();
  for (const tab of ["words", "children", "account", "news", `child/${child.id}`, "sessions"]) {
    await page.goto("/#/" + tab);
    await page.waitForTimeout(500);
  }
  await expect(page.getByText("Missions", { exact: true }).first()).toBeVisible();
  await page.click("text=+ New mission");
  await page.waitForTimeout(400);
  await page.click('.kind-choice:has-text("Put the syllables together")');
  await page.waitForTimeout(300);
  expect(await missing(page)).toEqual([]);

  await page.goto(`/#/play/${s.id}`);
  await expect(page.locator("#play-intro-start")).toBeVisible();
  await page.click("#play-intro-start");
  await expect(page.locator("#progress-bar")).toHaveAttribute("aria-valuetext", "Word 1 of 2");
  await expect(page.locator("#validate-btn")).toContainText("Check");
  await page.click("text=Skip this word");
  await page.waitForTimeout(600);

  const syl = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "syllables", word_ids: ids, level: "help" } })).json();
  await page.goto(`/#/play/${syl.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#skip-btn")).toContainText("Skip these words");
  await page.locator("#tray .tile").first().click();
  await page.click("text=Skip these words");
  await page.waitForTimeout(600);

  await page.goto(`/#/play/${mult.id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(600);
  await expect(page.locator("#progress-bar")).toHaveAttribute("aria-valuetext", "Sum 1 of 5");
  expect(await missing(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("langue : un enfant en français garde ses écrans en français chez un adulte anglais", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cm-lang", "en"));
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo", settings: { lang: "fr" } } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [words.find((w) => w.text === "le chat").id] } })).json();
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#progress-bar")).toHaveAttribute("aria-valuetext", "Mot 1 sur 1");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});

test("page de confidentialité : la langue de l'appareil, et l'autre d'un clic", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.locator(".privacy-link", { hasText: "Confidentialité" })).toHaveAttribute("href", "/confidentialite.html");
  await page.goto("/confidentialite.html");
  await expect(page.locator("h1:visible")).toHaveText("🔒 Confidentialité");
  await expect(page.locator("#fr")).toContainText("Si tu connectes un assistant IA");
  await page.click("text=English");
  await expect(page.locator("h1:visible")).toHaveText("🔒 Privacy");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Privacy · Cartable Malin");
  // Les deux langues disent la même chose : autant de titres, de paragraphes et de points.
  const shape = (lang) => page.locator(`#${lang} :is(h2, p, li)`).evaluateAll((all) => all.map((x) => x.tagName).join(" "));
  expect(await shape("en")).toBe(await shape("fr"));
  await page.evaluate(() => localStorage.setItem("cm-lang", "en"));
  await page.goto("/confidentialite.html");
  await expect(page.locator("h1:visible")).toHaveText("🔒 Privacy");
  expect(errors).toEqual([]);
});

test("page de confidentialité : gardée hors connexion, sans prendre la place de l'app", async ({ page, context }) => {
  await page.goto("/");
  // En local (http), l'app n'installe pas son service worker : le test le fait.
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  // Attendu en regardant la page : l'événement « controllerchange » peut être passé avant qu'on l'écoute.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.goto("/confidentialite.html");
  await expect(page.locator("#fr h1")).toBeVisible();
  await context.setOffline(true);
  await page.goto("/");
  await expect(page.locator("#auth-form")).toBeVisible();
  await page.goto("/confidentialite.html");
  await expect(page.locator("#fr h1")).toBeVisible();
  await context.setOffline(false);
});
