/* Une mission pour plusieurs enfants : création, changement et suppression, pour tous ou pour un seul. */
import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

const kids = async (page, list) => {
  const out = [];
  for (const [name, settings] of list) out.push(await (await page.request.post("/api/children", { data: { name, settings } })).json());
  return out;
};
const missions = async (page) => (await page.request.get("/api/sessions")).json();

test("créer une mission pour plusieurs enfants, la changer pour tous, puis pour un seul", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await kids(page, [["Léo"], ["Mia"], ["Tom"]]);
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await expect(page.locator("#session-forward")).toBeDisabled();
  await page.click("#session-children-all");
  await expect(page.locator(".child-card.active")).toHaveCount(3);
  await page.click(".child-card:has-text('Tom')");
  await page.click("#session-forward");
  await page.click('.kind-choice:has-text("Tables")');
  await page.click("#session-forward");
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("Léo");
  await expect(page.locator("#session-recap")).toContainText("Mia");
  await page.fill("#session-name", "Tables de 2");
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toHaveCount(2);
  await expect(page.locator(".session-card .badge", { hasText: "👥 2 enfants" })).toHaveCount(2);
  let all = await missions(page);
  expect(new Set(all.map((s) => s.group_id)).size).toBe(1);

  // Changer pour tous.
  await page.getByRole("button", { name: "Modifier Tables de 2" }).first().click();
  await expect(page.locator("#session-group")).toBeChecked();
  await page.click("#session-forward");
  await page.fill("#session-name", "Tables du soir");
  await page.click("#session-create");
  await expect(page.locator(".session-card", { hasText: "Tables du soir" })).toHaveCount(2);

  // Changer pour un seul : les deux missions se séparent.
  await page.getByRole("button", { name: "Modifier Tables du soir" }).first().click();
  await page.uncheck("#session-group");
  await page.click("#session-forward");
  await page.fill("#session-name", "Tables faciles");
  await page.click("#session-create");
  await expect(page.locator(".session-card", { hasText: "Tables faciles" })).toHaveCount(1);
  await expect(page.locator(".session-card", { hasText: "Tables du soir" })).toHaveCount(1);
  await expect(page.locator(".badge", { hasText: "👥" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("supprimer pour un seul enfant ou pour tous", async ({ page }) => {
  await signup(page);
  const [a, b, c] = await kids(page, [["Léo"], ["Mia"], ["Tom"]]);
  await page.request.post("/api/sessions", { data: { child_ids: [a.id, b.id, c.id], name: "Calculs", kind: "mult", config: { tables: [2], count: 3 } } });
  await page.goto("/#/sessions");
  await page.getByRole("button", { name: "Supprimer Calculs" }).first().click();
  await page.click(".confirm-ok");
  await expect(page.locator(".session-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Supprimer Calculs" }).first().click();
  await page.check(".confirm-box input[type=checkbox]");
  await page.click(".confirm-ok");
  await expect(page.locator(".session-card")).toHaveCount(0);
});

test("texte à lire : chaque enfant garde sa police, même après un changement pour tous", async ({ page }) => {
  await signup(page);
  await kids(page, [["Léo", { font: "opendyslexic" }], ["Mia", { font: "lexend" }]]);
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click(".child-card:has-text('Léo')");
  await page.click(".child-card:has-text('Mia')");
  await page.click("#session-forward");
  await page.click('.kind-choice:has-text("Lire un texte")');
  await page.click("#session-forward");
  await page.fill("#session-read-text", "Le chat dort.");
  await page.click("#session-forward");
  await page.fill("#session-name", "Lecture");
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toHaveCount(2);
  const fonts = async () => (await missions(page)).map((s) => s.config.format.font).sort();
  expect(await fonts()).toEqual(["lexend", "opendyslexic"]);
  await page.getByRole("button", { name: "Modifier Lecture" }).first().click();
  await page.fill("#session-read-text", "Le chat dort sur le lit.");
  await page.click("#session-create");
  await expect(page.locator(".read-excerpt", { hasText: "sur le lit" })).toHaveCount(2);
  expect(await fonts()).toEqual(["lexend", "opendyslexic"]);
  // Un seul réglage changé pour tous : le reste de la mise en forme de chacun ne bouge pas.
  const [s] = await missions(page);
  await page.request.patch(`/api/sessions/${s.id}`, { data: { ...s, group: true, config: { ...s.config, format: { ...s.config.format, chunk: "sentence" } } } });
  expect(await fonts()).toEqual(["lexend", "opendyslexic"]);
  expect((await missions(page)).map((x) => x.config.format.chunk)).toEqual(["sentence", "sentence"]);
});

test("API : seulement ses propres enfants, sans doublon", async ({ page, browser }) => {
  await signup(page);
  const [a, b] = await kids(page, [["Léo"], ["Mia"]]);
  const other = await browser.newPage();
  await signup(other);
  const [x] = await kids(other, [["Zoé"]]);
  const post = (child_ids) => page.request.post("/api/sessions", { data: { child_ids, name: "M", kind: "mult", config: { tables: [2], count: 3 } } });
  expect((await post([a.id, x.id])).status()).toBe(400);
  expect((await missions(page)).length).toBe(0);
  expect((await (await post([a.id, a.id, b.id])).json()).ids.length).toBe(2);
  // Le groupe d'un autre compte ne se touche pas.
  const [s] = await missions(page);
  expect((await other.request.delete(`/api/sessions/${s.id}?group=1`)).status()).toBe(404);
  expect((await missions(page)).length).toBe(2);
});

test("une mission de groupe ne passe pas à un enfant qui l'a déjà", async ({ page }) => {
  await signup(page);
  const [a, b] = await kids(page, [["Léo"], ["Mia"]]);
  await page.request.post("/api/sessions", { data: { child_ids: [a.id, b.id], name: "Calculs", kind: "mult", config: { tables: [2], count: 3 } } });
  const s = (await missions(page)).find((x) => x.child_id === a.id);
  expect((await page.request.patch(`/api/sessions/${s.id}`, { data: { ...s, child_id: b.id, group: true } })).status()).toBe(400);
  expect(new Set((await missions(page)).map((x) => x.child_id)).size).toBe(2);
});
