import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

/** A YYYY-MM-DD date, n days after today (on the device's clock). */
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };

async function setup(page) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const word = (await (await page.request.get("/api/words")).json()).find((w) => w.text === "le chat").id;
  const mission = (name, due_on, extra = {}) => page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [word], name, due_on, ...extra } });
  return { child, word, mission };
}

test("due date: the most urgent mission comes first for the child", async ({ page, browser }, testInfo) => {
  const { child, mission } = await setup(page);
  for (const [name, due] of [["Sans date", undefined], ["Dans 3 jours", day(3)], ["Demain", day(1)], ["Hier", day(-1)], ["Vieille", day(-20)], ["Dans un mois", day(30)]]) {
    expect((await mission(name, due)).ok()).toBeTruthy();
  }
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": "10.0.7.1" } });
  const errors = trackErrors(kid);
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  await kid.goto("/#/kid");
  const cards = kid.locator("#kid-sessions .kid-session");
  await expect(cards).toHaveCount(6);
  const names = (await cards.locator(".kid-session-name").allTextContents()).map((n) => n.replace("🔤 ", ""));
  expect(names).toEqual(["Hier", "Demain", "Dans 3 jours", "Dans un mois", "Vieille", "Sans date"]);
  await expect(cards.nth(0)).toContainText("Commence par celle-ci");
  await expect(cards.nth(0).locator(".kid-due")).toHaveText("📅 Dès que tu peux");
  await expect(cards.nth(1).locator(".kid-due")).toHaveText("📅 Pour demain");
  await expect(cards.nth(2).locator(".kid-due")).toHaveText(/^📅 Pour (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/);
  await expect(cards.nth(4).locator(".kid-due")).toHaveCount(0); // too old: no date any more
  expect(errors).toEqual([]);
});

test("due date: today's mission after what is due tomorrow, before the rest", async ({ page }) => {
  await page.goto("/");
  const order = await page.evaluate(async ([tomorrow, later]) => {
    const { byUrgency } = await import("/js/due.js");
    return byUrgency([{ id: "daily", daily: true }, { id: "a" }, { id: "later", due_on: later }, { id: "tomorrow", due_on: tomorrow }]).map((s) => s.id);
  }, [day(1), day(4)]);
  expect(order).toEqual(["tomorrow", "daily", "later", "a"]);
  expect(await page.evaluate(async () => (await import("/js/due.js")).dueText("2098-02-01"))).toBe("Pour samedi 1er février 2098");
});

test("due date: choosing, keeping and removing the date in the form", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, word, mission } = await setup(page);
  expect((await mission("Mauvaise", "2026-02-31")).status()).toBe(400);
  expect((await mission("Mauvaise", "demain")).status()).toBe(400);
  const { id } = await (await mission("Dictée", day(1))).json();
  const get = async () => (await (await page.request.get("/api/sessions")).json()).find((s) => s.id === id);
  // A request that does not mention the date leaves it in place.
  await page.request.patch(`/api/sessions/${id}`, { data: { child_id: child.id, word_ids: [word], name: "Dictée 2" } });
  expect(await get()).toMatchObject({ name: "Dictée 2", due_on: day(1) });
  await page.goto("/#/sessions");
  await expect(page.locator(".badge.due")).toHaveText("📅 Pour demain");
  await page.click('[aria-label="Modifier Dictée 2"]');
  await page.click("#session-forward");
  await expect(page.locator("#session-due")).toHaveValue(day(1));
  await expect(page.locator("#session-recap")).toContainText("Pour demain");
  // An incomplete date is not saved as "no date" (WebKit has no field to fill in with the keyboard).
  if (test.info().project.name === "chromium") {
    await page.focus("#session-due");
    await page.keyboard.press("Backspace");
    await page.click("#session-create");
    await expect(page.getByText("n'est pas complète")).toBeVisible();
    expect((await get()).due_on).toBe(day(1));
  }
  await page.fill("#session-due", day(0));
  await page.click("#session-create");
  await expect(page.locator(".badge.due")).toHaveText("📅 Pour aujourd'hui");
  // A copy starts without a date.
  await page.click('[aria-label="Dupliquer Dictée 2"]');
  expect(await page.locator("#session-due").inputValue()).toBe("");
  await page.click("#session-cancel");
  await page.click('[aria-label="Modifier Dictée 2"]');
  await page.click("#session-forward");
  await page.click("#session-due-clear");
  await page.click("#session-create");
  await expect(page.locator(".badge.due")).toHaveCount(0);
  expect((await get()).due_on).toBe(null);
  expect(errors).toEqual([]);
});
