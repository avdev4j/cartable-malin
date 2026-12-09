import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import fs from "node:fs";
import { signup } from "./helpers.mjs";

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

/** Problèmes d'accessibilité graves ou critiques (WCAG 2.2 AA) sur la page affichée. */
async function axeViolations(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }))
    .violations.filter((v) => ["serious", "critical"].includes(v.impact))
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`));
}

test.use({ bypassCSP: true, viewport: { width: 390, height: 844 } });

test("accessibilité : zoom permis, contrastes et rôles corrects", async ({ page }) => {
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
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(400);
  expect(await axeViolations(page), "jeu").toEqual([]);
});

test("accessibilité : jouer sans souris ni lettres au clavier (Tab, Entrée), fenêtre des réglages", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const id = words.find((w) => w.text === "le chat").id;
  const s = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [id], level: "normal" } })).json();
  await page.goto(`/#/play/${s.id}`);
  await page.click("#play-intro-start");
  // Nouvel écran : le focus est sur son titre.
  await expect(page.locator("#screen-game h1")).toBeFocused();
  await expect(page.locator("#progress-bar")).toHaveAttribute("aria-valuetext", "Mot 1 sur 1");

  // Les tuiles sont atteignables avec Tab et se posent avec Entrée ; le focus reste dans les lettres.
  const tiles = page.locator("#tray .tile");
  const n = await tiles.count();
  await tiles.first().focus();
  for (let i = 0; i < n; i++) {
    await expect(page.locator("#tray .tile:focus, #validate-btn:focus")).toHaveCount(1);
    await page.keyboard.press(i % 2 ? "Enter" : " ");
  }
  await expect(page.locator("#tray .tile")).toHaveCount(0);
  await expect(page.locator("#validate-btn")).toBeFocused();
  // Une lettre posée revient dans les lettres disponibles avec Entrée.
  await page.locator("#slots .tile").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect(page.locator("#tray .tile")).toBeFocused();

  // Réglages : le focus entre dans la fenêtre, Tab y reste, il revient sur ⚙️ à la fermeture.
  await page.click("#font-btn");
  await expect(page.locator("#font-close")).toBeFocused();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement.closest("#font-panel"))).toBe(true);
  }
  // Un choix redessine la fenêtre sans perdre le focus.
  await page.locator("#size-choices .size-choice").nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#size-choices .size-choice").nth(1)).toBeFocused();
  await expect(page.locator("#size-choices .size-choice").nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator("#font-btn")).toBeFocused();
});
