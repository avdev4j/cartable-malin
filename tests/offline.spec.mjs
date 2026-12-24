// Offline: the child's device keeps their missions and Playtime, and sends what they did when the internet comes back.
import { test, expect } from "@playwright/test";
import { batched } from "../src/batched.js";
import { signup, trackErrors } from "./helpers.mjs";

const STEPS = [{ kind: "choose", level: "help" }, { kind: "missing", level: "help" }, { kind: "spell", level: "normal" }];

/** A guide, a child with a simple mission and a path, and the child's page signed in. */
async function setup(page, browser, testInfo, ip) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Noa" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat"].map((t) => words.find((w) => w.text === t).id);
  const simple = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Dictée" } })).json();
  const path = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Parcours", kind: "path", config: { steps: STEPS } } })).json();
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  // A separate address: security.spec.mjs blocks the child codes of the usual address on purpose.
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": ip } });
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  return { child, kid, ids, simple, path };
}

test("offline: the child's bundle, and a late item counted only once on the right date", async ({ page, browser }, testInfo) => {
  const { child, kid, ids, simple, path } = await setup(page, browser, testInfo, "10.0.3.1");
  const pack = await (await kid.request.get("/api/kid/offline")).json();
  expect(pack.child_id).toBe(child.id);
  expect(pack.me.name).toBe("Noa");
  expect(pack.sessions.map((s) => s.name)).toEqual(expect.arrayContaining(["Dictée", "Parcours"]));
  expect(pack.payloads[simple.id].current.lists[0].words.map((w) => w.text)).toEqual(["le chat"]);
  // Path: each step is in the bundle, to carry on without a network.
  expect(Object.keys(pack.payloads[path.id].steps)).toEqual(["1", "2", "3"]);
  expect(pack.payloads[path.id].steps[2].kind).toBe("missing");
  // Playtime: a supply of words (the child's words, completed with starter words).
  expect(pack.app_words.words.length).toBeGreaterThan(10);
  expect(pack.apps).toEqual({ off: [], progress: {} });

  // A game played two days ago, sent twice (the answer had been lost): a single game in the history.
  const twoDays = 2 * 86400000;
  const body = { list_id: "part-1", list_name: "Dictée", play_id: "play-offline-1", send_id: "send-offline-0001", played_ago: twoDays,
    words: [{ word_id: ids[0], success: true, attempts: 1 }] };
  expect((await kid.request.post(`/api/kid/sessions/${simple.id}/results`, { data: body })).status()).toBe(201);
  const again = await kid.request.post(`/api/kid/sessions/${simple.id}/results`, { data: body });
  expect(await again.json()).toEqual({ ok: true, duplicate: true });
  await kid.request.post(`/api/kid/sessions/${simple.id}/eval`, { data: { level: 4, play_id: "play-offline-1", send_id: "send-offline-0002", played_ago: twoDays } });

  const history = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  expect(history).toHaveLength(1);
  expect(history[0].groups[0].words).toHaveLength(1);
  expect(history[0].offline).toBe(true);
  expect(history[0].feeling).toBe(4);
  expect(Math.abs(Date.now() - twoDays - history[0].started_at)).toBeLessThan(60000);
  // The server does not go back further than 30 days.
  await kid.request.post(`/api/kid/sessions/${simple.id}/results`, { data: { ...body, play_id: "play-old", send_id: "send-offline-0003", played_ago: 365 * 86400000 } });
  const older = (await (await page.request.get(`/api/children/${child.id}/history`)).json()).find((p) => p.id === "play-old");
  expect(Date.now() - older.started_at).toBeLessThan(31 * 86400000);

  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.child.synced_at).toBeGreaterThan(Date.now() - 600000);

  // On the adult's side: the game is marked « Sans internet », and the child's page says when the device fetched its missions.
  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator(".synced-at")).toContainText("Dernière mise à jour des missions");
  await expect(page.locator(".history-play").first()).toContainText("Sans internet");
});

test("offline: the child plays a mission and Playtime without a network, then everything goes when the internet comes back", async ({ page, browser }, testInfo) => {
  const { child, kid, simple } = await setup(page, browser, testInfo, "10.0.3.2");
  const errors = trackErrors(kid);
  // First opening with internet: the device takes its copy of the missions.
  const packed = kid.waitForResponse((r) => r.url().endsWith("/api/kid/offline") && r.ok());
  await kid.goto("/#/kid");
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  await packed;
  await expect(kid.locator("#offline-banner")).toBeHidden();

  await kid.context().setOffline(true);
  await kid.locator(".kid-session", { hasText: "Dictée" }).locator(".btn-play").click();
  await expect(kid.locator("#screen-play-intro")).toBeVisible();
  await expect(kid.locator("#offline-banner")).toBeVisible();
  await kid.click("#play-intro-start");
  await kid.click("#skip-btn");
  // If it fails, the message says where the child got to.
  const where = async () => [await kid.locator(".screen.active").getAttribute("id"), await kid.locator("#feedback").textContent(),
    (await kid.locator("#skip-btn").isDisabled()) ? "passé" : "pas passé", await kid.locator("#sound-hint").getAttribute("class"), ...errors].join(" | ");
  await expect.poll(where, { timeout: 8000 }).toMatch(/^screen-results/);
  await kid.click("#next-btn");
  await expect(kid.locator("#eval-box")).toBeVisible();
  await kid.locator(".eval-choice").nth(3).click();
  await kid.click("#end-back-btn");
  // The home screen comes from the copy: the played mission is stored with those already done.
  await expect(kid.locator(".kid-done")).toContainText("Dictée");
  // Nothing has reached the adult's side yet.
  expect(await (await page.request.get(`/api/children/${child.id}/history`)).json()).toEqual([]);

  // Playtime works too: the list of games and the words of a game come from the copy.
  await kid.click("#kid-recre-link");
  await expect(kid.locator(".recre-app")).toHaveCount(7);
  await kid.goto("/#/kid/recre/jardin");
  await expect(kid.getByText("Ton jardin est encore vide")).toBeVisible();
  await expect(kid.locator(".jardin-bag .jardin-seed").first()).toBeVisible();

  // Without internet, there is no signing out: the child would lose their missions and could not come back.
  await kid.goto("/#/kid");
  await kid.click("#kid-logout");
  await expect(kid.locator(".confirm-overlay")).toContainText("tu ne peux pas sortir maintenant");
  await expect(kid.locator(".confirm-cancel")).toHaveCount(0);
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator(".kid-done")).toContainText("Dictée");

  // The internet comes back: the game and the feelings go out, with the time the child played.
  await kid.context().setOffline(false);
  await expect.poll(async () => (await (await page.request.get(`/api/children/${child.id}/history`)).json()).length, { timeout: 15000 }).toBe(1);
  const [played] = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  expect(played.session_id).toBe(simple.id);
  expect(played.offline).toBe(true);
  await expect.poll(async () => (await (await page.request.get(`/api/children/${child.id}/history`)).json())[0].feeling).toBe(4);
  await kid.goto("/#/kid");
  await expect(kid.locator("#offline-banner")).toBeHidden();
  expect(errors).toEqual([]);
});

test("offline: a path goes on from one step to the next without a network", async ({ page, browser }, testInfo) => {
  const { child, kid } = await setup(page, browser, testInfo, "10.0.3.3");
  const errors = trackErrors(kid);
  const packed = kid.waitForResponse((r) => r.url().endsWith("/api/kid/offline") && r.ok());
  await kid.goto("/#/kid");
  await packed;
  await kid.context().setOffline(true);
  await kid.locator(".kid-session", { hasText: "Parcours" }).locator(".btn-play").click();
  await expect(kid.locator("#play-intro-text")).toContainText("Étape 1 sur 3");
  await kid.click("#play-intro-start");
  await kid.click("#skip-btn");
  await expect(kid.locator("#screen-results")).toBeVisible({ timeout: 8000 });
  await kid.click("#next-btn");
  await kid.click("#path-continue");
  await expect(kid.locator("#play-intro-text")).toContainText("Étape 2 sur 3");
  // Pause: the home screen (local copy) knows that step 2 is the next one.
  await kid.click("#play-intro-back");
  await expect(kid.locator(".kid-session", { hasText: "Parcours" })).toContainText("étape 2 sur 3");
  await kid.context().setOffline(false);
  await expect.poll(async () => (await (await page.request.get(`/api/children/${child.id}/history`)).json()).length, { timeout: 15000 }).toBe(1);
  expect(errors).toEqual([]);
});

test("offline: « Sortir » with a network that does not answer keeps the missions", async ({ page, browser }, testInfo) => {
  const { kid } = await setup(page, browser, testInfo, "10.0.3.4");
  const packed = kid.waitForResponse((r) => r.url().endsWith("/api/kid/offline") && r.ok());
  await kid.goto("/#/kid");
  await packed;
  // The browser thinks it is online, but the server does not answer.
  await kid.route("**/api/**", (r) => r.abort());
  await kid.click("#kid-logout");
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator(".confirm-overlay")).toContainText("tu ne peux pas sortir maintenant");
  await kid.locator(".confirm-ok").click();
  await kid.reload();
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  // The server answers, but with an error: the child stays, with their missions.
  await kid.unroute("**/api/**");
  await kid.route("**/api/kid/logout", (r) => r.fulfill({ status: 500, json: {} }));
  await kid.click("#kid-logout");
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator("#toast")).toContainText("Erreur 500");
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  // The network comes back: signing out is possible.
  await kid.unroute("**/api/kid/logout");
  await kid.click("#kid-logout");
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator("#screen-kid-login")).toBeVisible();
});

test("offline: the bundle keeps all the missions when there are many", async ({ page, browser }, testInfo) => {
  const { child, kid, ids } = await setup(page, browser, testInfo, "10.0.3.5");
  for (let n = 0; n < 12; n++) {
    await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: `Mission ${n}`, ...(n % 2 ? { kind: "path", config: { steps: STEPS } } : {}) } });
  }
  const pack = await (await kid.request.get("/api/kid/offline")).json();
  expect(pack.sessions).toHaveLength(14);
  for (const s of pack.sessions) {
    expect(pack.payloads[s.id].current.lists[0].words.map((w) => w.text)).toEqual(["le chat"]);
    expect(Object.keys(pack.payloads[s.id].steps || {})).toEqual(s.path ? ["1", "2", "3"] : []);
  }
});

test("grouped reads: a single call to the database, and never the same read twice", async () => {
  const calls = [];
  const db = {
    prepare: (sql) => ({ bind: (...args) => ({ sql, args, all: async () => { calls.push(1); return { results: [{ sql, n: args[0] }] }; }, run: async () => { calls.push("run"); } }) }),
    batch: async (list) => { calls.push(list.length); return list.map((s) => ({ results: s.args[0] === 0 ? [] : [{ sql: s.sql, n: s.args[0] }] })); },
  };
  const b = batched(db);
  const rows = await Promise.all([1, 2, 2, 0].map((n) => b.prepare("SELECT").bind(n).first()));
  expect(rows.map((r) => r && r.n)).toEqual([1, 2, 2, null]);
  expect(calls).toEqual([3]);
  rows[1].n = 9; // a changed row does not change the others' copy
  expect((await b.prepare("SELECT").bind(2).first()).n).toBe(2);
  expect(calls).toEqual([3]);
  // After a write, we read again.
  await b.prepare("UPDATE").bind(1).run();
  expect((await b.prepare("SELECT").bind(2).first()).n).toBe(2);
  expect(calls).toEqual([3, "run", 1]);
});

test("answer cut off on the way: treated as a network outage, not as an empty answer", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.route("**/api/children", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[{" }));
  await page.goto("/#/sessions");
  await page.reload();
  await expect(page.locator("#toast")).toContainText("Pas de connexion internet");
  expect(errors).toEqual([]);
});
