import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import fs from "node:fs";
import { signup, openFolds } from "./helpers.mjs";

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

/** Serious or critical accessibility problems (WCAG 2.2 AA) on the displayed page. */
async function axeViolations(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }))
    .violations.filter((v) => ["serious", "critical"].includes(v.impact))
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`));
}

test.use({ bypassCSP: true, viewport: { width: 390, height: 844 } });

test("accessibility: zoom allowed, correct contrasts and roles", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute("content", /user-scalable=no|maximum-scale/);
  expect(await axeViolations(page)).toEqual([]);
  await page.goto("/#/enfant");
  expect(await axeViolations(page)).toEqual([]);

  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat", "la girafe"].map((t) => words.find((w) => w.text === t).id);
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids } })).json();
  for (const tab of ["sessions", "words", "children", "account"]) {
    await page.goto("/#/" + tab);
    await page.waitForTimeout(400);
    expect(await axeViolations(page), tab).toEqual([]);
  }
  await page.goto(`/#/child/${child.id}`);
  await page.waitForTimeout(600);
  expect(await axeViolations(page), "stats").toEqual([]);
  await page.goto("/privacy.html");
  await page.locator("h1:visible").waitFor();
  expect(await axeViolations(page), "privacy").toEqual([]);
  for (const lang of ["fr", "en"]) {
    await page.goto(`/docs/${lang}`);
    expect(await axeViolations(page), `docs ${lang}`).toEqual([]);
  }
  await page.goto(`/#/child/${child.id}`);
  await openFolds(page);
  expect(await axeViolations(page), "unfolded stats").toEqual([]);
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(400);
  expect(await axeViolations(page), "game").toEqual([]);
});

test("accessibility: playing without a mouse or letters on the keyboard (Tab, Enter), settings window", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const id = words.find((w) => w.text === "le chat").id;
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [id], level: "normal" } })).json();
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  // New screen: the focus is on its title.
  await expect(page.locator("#screen-game h1")).toBeFocused();
  await expect(page.locator("#progress-bar")).toHaveAttribute("aria-valuetext", "Mot 1 sur 1");

  // The tiles can be reached with Tab and are placed with Enter; the focus stays in the letters.
  const tiles = page.locator("#tray .tile");
  const n = await tiles.count();
  await tiles.first().focus();
  for (let i = 0; i < n; i++) {
    await expect(page.locator("#tray .tile:focus, #validate-btn:focus")).toHaveCount(1);
    await page.keyboard.press(i % 2 ? "Enter" : " ");
  }
  await expect(page.locator("#tray .tile")).toHaveCount(0);
  await expect(page.locator("#validate-btn")).toBeFocused();
  // A placed letter goes back to the available letters with Enter.
  await page.locator("#slots .tile").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect(page.locator("#tray .tile")).toBeFocused();

  // Settings: the focus enters the window, Tab stays in it, it goes back to ⚙️ on closing.
  await page.click("#font-btn");
  await expect(page.locator("#font-close")).toBeFocused();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement.closest("#font-panel"))).toBe(true);
  }
  // A choice redraws the window without losing the focus.
  await page.locator("#size-choices .size-choice").nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#size-choices .size-choice").nth(1)).toBeFocused();
  await expect(page.locator("#size-choices .size-choice").nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator("#font-btn")).toBeFocused();
});

test("accessibility: groups of objects with the keyboard, calm mode, emojis not read, focus kept in the HQ", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, kind: "mult", config: { tables: [2], count: 10, mult_mode: "build" }, review: false } })).json();

  // Buttons with an emoji have a name without the emoji.
  await page.goto(`/#/play/${s.id}`);
  await expect(page.locator("#play-intro-start")).toHaveAttribute("aria-label", "Commencer");
  await page.click("#play-intro-start");

  // Building groups with the keyboard: the focus stays in the supply, the number is announced.
  const [, , b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  await page.locator(".item-pool .drag-item").first().focus();
  for (let k = 0; k < Number(b); k++) await page.keyboard.press("Enter");
  await expect(page.locator(".group-drop .drag-item")).toHaveCount(Number(b));
  await expect(page.locator(".item-pool .drag-item").first()).toBeFocused();
  await expect(page.locator("#sr-status")).toHaveText(new RegExp(`^${b} \\S+ dans (le |la |l')\\S+`));
  await page.locator(".group-ready").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".groups-done .group-card.ok")).toHaveCount(1);
  // Then the focus goes to "Copy", and each copy announces the total.
  await expect(page.locator(".group-copy")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".group-copy")).toBeFocused();
  await expect(page.locator("#sr-status")).toContainText(`${2 * b} `);

  // Calm mode: no animation at all.
  await page.evaluate(() => document.body.classList.add("calm"));
  expect(await page.evaluate(() => getComputedStyle(document.querySelector("#speak-btn")).animationName)).toBe("none");

  // HQ: tapping a silent letter redraws the list, the focus stays on the letter.
  await page.goto("/#/words");
  const chip = page.locator("#bank-words .chip").first();
  await chip.focus();
  const label = await chip.textContent();
  await page.keyboard.press("Enter");
  await expect(page.locator("#bank-words .chip").first()).toBeFocused();
  await expect(page.locator("#bank-words .chip").first()).toHaveText(label);
});
