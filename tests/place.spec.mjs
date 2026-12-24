import { test, expect } from "@playwright/test";
import { dbFull } from "../src/audio.js";
import { PASSWORD, signup, trackErrors } from "./helpers.mjs";

test("place des voix : le guide et l'admin voient ce qui est utilisé", async ({ page, browser }) => {
  const errors = trackErrors(page);
  const { email } = await signup(page);
  const word = await (await page.request.post("/api/words", { data: { text: "tracteur" } })).json();
  const put = (url, size) => page.request.put(url, { headers: { "Content-Type": "audio/mp4" }, data: Buffer.alloc(size, 1) });
  expect((await put(`/api/words/${word.id}/audio`, 700_000)).ok()).toBeTruthy();
  expect((await put("/api/phrases/bravo/audio", 300_000)).ok()).toBeTruthy();
  const space = await (await page.request.get("/api/account/space")).json();
  expect(space).toEqual({ recordings: 2, used: 1_000_000, max: 60 * 1024 * 1024 });
  await page.goto("/#/account");
  await expect(page.locator("#space-card")).toContainText("1 Mo utilisés sur 60 Mo · 2 enregistrements");
  await expect(page.locator("#space-card")).not.toContainText("null");
  expect((await page.request.get("/api/admin/space")).status()).toBe(403);

  const admin = await browser.newPage();
  const login = { data: { email: "admin-test@example.com", password: PASSWORD } };
  if (!(await admin.request.post("/api/auth/signup", login)).ok()) await admin.request.post("/api/auth/login", login);
  const all = await (await admin.request.get("/api/admin/space")).json();
  expect(all.used).toBeGreaterThan(1_000_000);
  expect(all.voices).toBeGreaterThanOrEqual(1_000_000);
  expect(all.guides.length).toBeLessThanOrEqual(5);
  await admin.goto("/#/admin");
  await expect(admin.locator("#admin-space-text")).toContainText("sur 500 Mo, dont");
  await admin.fill("#admin-q", email);
  await expect(admin.locator("#admin-count")).toHaveText("1 guide trouvé");
  await admin.locator(".admin-guides .row", { hasText: email }).getByText("👁 Voir").click();
  await expect(admin.locator(".admin-facts")).toContainText("Voix : 1 Mo sur 60 Mo");
  expect(errors).toEqual([]);
});

test("place des voix : la base s'arrête aux enregistrements avant d'être pleine", () => {
  expect(dbFull(100 * 1048576)).toBe(false);
  expect(dbFull(451 * 1048576)).toBe(true);
  expect(dbFull(undefined)).toBe(false);
});
