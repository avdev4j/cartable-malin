// Public documentation: /docs/, readable without an account, in French and in English.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { trackErrors } from "./helpers.mjs";

test("docs: open without an account, in the device's language or the chosen one", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.locator('.privacy-link[href="/docs/"]')).toBeVisible();
  await page.goto("/docs/");
  await expect(page).toHaveURL(/\/docs\/fr$/);
  await expect(page.locator("#start")).toHaveText("Commencer");
  await page.click(".legal-langs >> text=English");
  await expect(page).toHaveURL(/\/docs\/en$/);
  await expect(page.locator("#start")).toHaveText("Getting started");
  await page.evaluate(() => localStorage.setItem("cm-lang", "en"));
  await page.goto("/docs");
  await expect(page).toHaveURL(/\/docs\/en$/);
  expect(errors).toEqual([]);
});

test("docs: both languages have the same content, and every image and link works", async ({ page }) => {
  const shapes = {};
  for (const lang of ["fr", "en"]) {
    await page.goto(`/docs/${lang}`);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    const seen = await page.locator(".docs :is(h1, h2, h3, p, li, dt, dd, img)").evaluateAll((all) =>
      all.map((x) => x.tagName + (x.id ? "#" + x.id : "") + (x.tagName === "IMG" ? " " + x.getAttribute("src").split("/").pop() : "")));
    shapes[lang] = seen;
    const images = await page.locator(".docs img").evaluateAll((all) => all.map((x) => ({ src: x.getAttribute("src"), alt: x.alt })));
    for (const { src, alt } of images) {
      expect(src).toMatch(new RegExp(`^/docs/images/${lang}/`));
      expect(alt, src).not.toBe("");
      expect((await page.request.get(src)).headers()["content-type"], src).toBe("image/webp");
    }
    // No screenshot left behind when a section goes away.
    expect(fs.readdirSync(`public/docs/images/${lang}`).sort()).toEqual([...new Set(images.map((i) => i.src.split("/").pop()))].sort());
    const anchors = await page.locator('.docs a[href^="#"]').evaluateAll((all) => all.map((a) => a.getAttribute("href")));
    for (const a of anchors) await expect(page.locator(a)).toHaveCount(1);
  }
  expect(shapes.en).toEqual(shapes.fr);
});

test("docs: reading them does not replace the app kept for offline use", async ({ page, context }) => {
  await page.goto("/");
  // Over http, the app does not install its service worker: the test does it.
  await page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.goto("/docs/fr");
  await expect(page.locator("#start")).toBeVisible();
  const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(kept.filter((p) => p.startsWith("/docs"))).toEqual([]);
  await context.setOffline(true);
  await page.goto("/");
  await expect(page.locator("#auth-form")).toBeVisible();
  await context.setOffline(false);
});
