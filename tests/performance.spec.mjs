import { test, expect } from "@playwright/test";
import { readdirSync } from "node:fs";
import { signup } from "./helpers.mjs";

test("each JS module is preloaded by the home page", async ({ page }) => {
  const res = await page.request.get("/");
  const html = await res.text();
  const preloaded = [...html.matchAll(/<link rel="modulepreload" href="\/js\/([\w/-]+\.js)">/g)].map((m) => m[1]).sort();
  const files = readdirSync(new URL("../public/js/", import.meta.url), { recursive: true }).filter((f) => f.endsWith(".js") && !f.startsWith("vendor/")).sort();
  expect(preloaded).toEqual(files);
  // Offline: the service worker keeps the same files.
  const sw = await (await page.request.get("/sw.js")).text();
  expect(files.filter((f) => !sw.includes(`"/js/${f}"`))).toEqual([]);
});

test("missions per word: counted without going through the whole database", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Zoé" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const [a, b, c] = words;
  await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [a.id, b.id], name: "Une" } });
  await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [a.id], name: "Deux" } });
  const after = await (await page.request.get("/api/words")).json();
  // Starter words copied into the account change id: we find them again by their text.
  const find = (w) => after.find((x) => x.text === w.text);
  expect([find(a).session_count, find(b).session_count, find(c).session_count]).toEqual([2, 1, 0]);
  [a.id, b.id] = [find(a).id, find(b).id];
  // The word returned after a change keeps the same count.
  const patched = await (await page.request.patch(`/api/words/${a.id}`, { data: { tags: ["essai"] } })).json();
  expect(patched.session_count).toBe(2);
  // A deleted word disappears from the missions (the guide's list and the child's).
  await page.request.delete(`/api/words/${b.id}`);
  const sessions = await (await page.request.get("/api/sessions")).json();
  expect(sessions.find((s) => s.name === "Une").word_ids).toEqual([a.id]);
});
