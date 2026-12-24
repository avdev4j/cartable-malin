import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs } from "./helpers.mjs";

/** Texts requested in English without a translation since the page was loaded. */
const missing = (page) => page.evaluate(() => [...(window.__i18nMissing || [])]);

test("language: the sign-in screen switches to English and remembers it", async ({ page }) => {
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

test("language: the whole HQ and a mission in English, with no text forgotten", async ({ page }) => {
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

test("language: a child in French keeps their screens in French with an English-speaking adult", async ({ page }) => {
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

test("privacy page: the device's language, and the other one in a click", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.locator(".privacy-link", { hasText: "Confidentialité" })).toHaveAttribute("href", "/privacy.html");
  await page.goto("/privacy.html");
  await expect(page.locator("h1:visible")).toHaveText("🔒 Confidentialité");
  await expect(page.locator("#fr")).toContainText("Si tu connectes un assistant IA");
  await page.click("text=English");
  await expect(page.locator("h1:visible")).toHaveText("🔒 Privacy");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Privacy · Cartable Malin");
  // Both languages say the same thing: as many titles, paragraphs and list items.
  const shape = (lang) => page.locator(`#${lang} :is(h2, p, li)`).evaluateAll((all) => all.map((x) => x.tagName).join(" "));
  expect(await shape("en")).toBe(await shape("fr"));
  await page.evaluate(() => localStorage.setItem("cm-lang", "en"));
  await page.goto("/privacy.html");
  await expect(page.locator("h1:visible")).toHaveText("🔒 Privacy");
  // The old addresses, already shared or saved, still lead to the page.
  for (const old of ["/confidentialite", "/confidentialite.html"]) {
    await page.goto(old);
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.locator("h1:visible")).toHaveText("🔒 Privacy");
  }
  expect(errors).toEqual([]);
});

test("privacy page: kept offline, without taking the app's place", async ({ page, context }) => {
  await page.goto("/");
  // Locally (http), the app does not install its service worker: the test does it.
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  // Awaited by watching the page: the "controllerchange" event may have gone by before we listen to it.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.goto("/privacy.html");
  await expect(page.locator("#fr h1")).toBeVisible();
  await context.setOffline(true);
  await page.goto("/");
  await expect(page.locator("#auth-form")).toBeVisible();
  await page.goto("/privacy.html");
  await expect(page.locator("#fr h1")).toBeVisible();
  await context.setOffline(false);
});
