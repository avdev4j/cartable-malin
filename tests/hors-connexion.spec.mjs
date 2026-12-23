// Hors connexion : l'appareil de l'enfant garde ses missions et La Récré, et envoie ce qu'il a fait au retour d'internet.
import { test, expect } from "@playwright/test";
import { batched } from "../src/batched.js";
import { signup, trackErrors } from "./helpers.mjs";

const STEPS = [{ kind: "choose", level: "help" }, { kind: "missing", level: "help" }, { kind: "spell", level: "normal" }];

/** Un guide, un enfant avec une mission simple et un parcours, et la page de l'enfant connectée. */
async function setup(page, browser, testInfo, ip) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Noa" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat"].map((t) => words.find((w) => w.text === t).id);
  const simple = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Dictée" } })).json();
  const path = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Parcours", kind: "path", config: { steps: STEPS } } })).json();
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  // Une adresse à part : securite.spec.mjs bloque volontairement les codes enfant de l'adresse habituelle.
  const kid = await browser.newPage({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": ip } });
  expect((await kid.request.post("/api/kid/login", { data: { family: family_code, code: access_code } })).ok()).toBeTruthy();
  return { child, kid, ids, simple, path };
}

test("hors connexion : le paquet de l'enfant, et un envoi tardif compté une seule fois à la bonne date", async ({ page, browser }, testInfo) => {
  const { child, kid, ids, simple, path } = await setup(page, browser, testInfo, "10.0.3.1");
  const pack = await (await kid.request.get("/api/kid/offline")).json();
  expect(pack.child_id).toBe(child.id);
  expect(pack.me.name).toBe("Noa");
  expect(pack.sessions.map((s) => s.name)).toEqual(expect.arrayContaining(["Dictée", "Parcours"]));
  expect(pack.payloads[simple.id].current.lists[0].words.map((w) => w.text)).toEqual(["le chat"]);
  // Parcours : chaque étape est dans le paquet, pour enchaîner sans réseau.
  expect(Object.keys(pack.payloads[path.id].steps)).toEqual(["1", "2", "3"]);
  expect(pack.payloads[path.id].steps[2].kind).toBe("missing");
  // La Récré : une réserve de mots (les mots de l'enfant, complétés par des mots de départ).
  expect(pack.app_words.words.length).toBeGreaterThan(10);
  expect(pack.apps).toEqual({ off: [], progress: {} });

  // Une partie jouée il y a deux jours, envoyée deux fois (la réponse s'était perdue) : une seule partie dans l'historique.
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
  // Le serveur ne remonte pas plus loin que 30 jours.
  await kid.request.post(`/api/kid/sessions/${simple.id}/results`, { data: { ...body, play_id: "play-old", send_id: "send-offline-0003", played_ago: 365 * 86400000 } });
  const older = (await (await page.request.get(`/api/children/${child.id}/history`)).json()).find((p) => p.id === "play-old");
  expect(Date.now() - older.started_at).toBeLessThan(31 * 86400000);

  const stats = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(stats.child.synced_at).toBeGreaterThan(Date.now() - 600000);

  // Côté adulte : la partie est marquée « Sans internet », et la fiche dit quand l'appareil a pris ses missions.
  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator(".synced-at")).toContainText("Dernière mise à jour des missions");
  await expect(page.locator(".history-play").first()).toContainText("Sans internet");
});

test("hors connexion : l'enfant joue une mission et La Récré sans réseau, puis tout part au retour d'internet", async ({ page, browser }, testInfo) => {
  const { child, kid, simple } = await setup(page, browser, testInfo, "10.0.3.2");
  const errors = trackErrors(kid);
  // Première ouverture avec internet : l'appareil prend sa copie des missions.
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
  // En cas d'échec, le message dit où l'enfant en est resté.
  const where = async () => [await kid.locator(".screen.active").getAttribute("id"), await kid.locator("#feedback").textContent(),
    (await kid.locator("#skip-btn").isDisabled()) ? "passé" : "pas passé", await kid.locator("#sound-hint").getAttribute("class"), ...errors].join(" | ");
  await expect.poll(where, { timeout: 8000 }).toMatch(/^screen-results/);
  await kid.click("#next-btn");
  await expect(kid.locator("#eval-box")).toBeVisible();
  await kid.locator(".eval-choice").nth(3).click();
  await kid.click("#end-back-btn");
  // L'accueil vient de la copie : la mission jouée est rangée avec celles déjà faites.
  await expect(kid.locator(".kid-done")).toContainText("Dictée");
  // Rien n'est encore arrivé côté adulte.
  expect(await (await page.request.get(`/api/children/${child.id}/history`)).json()).toEqual([]);

  // La Récré marche aussi : la liste des jeux et les mots d'une partie viennent de la copie.
  await kid.click("#kid-recre-link");
  await expect(kid.locator(".recre-app")).toHaveCount(7);
  await kid.goto("/#/kid/recre/jardin");
  await expect(kid.getByText("Ton jardin est encore vide")).toBeVisible();
  await expect(kid.locator(".jardin-bag .jardin-seed").first()).toBeVisible();

  // Sans internet, on ne sort pas : l'enfant perdrait ses missions et ne pourrait pas revenir.
  await kid.goto("/#/kid");
  await kid.click("#kid-logout");
  await expect(kid.locator(".confirm-overlay")).toContainText("tu ne peux pas sortir maintenant");
  await expect(kid.locator(".confirm-cancel")).toHaveCount(0);
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator(".kid-done")).toContainText("Dictée");

  // Internet revient : la partie et le ressenti partent, à l'heure où l'enfant a joué.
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

test("hors connexion : un parcours s'enchaîne d'une étape à l'autre sans réseau", async ({ page, browser }, testInfo) => {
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
  // Pause : l'accueil (copie locale) sait que l'étape 2 est la prochaine.
  await kid.click("#play-intro-back");
  await expect(kid.locator(".kid-session", { hasText: "Parcours" })).toContainText("étape 2 sur 3");
  await kid.context().setOffline(false);
  await expect.poll(async () => (await (await page.request.get(`/api/children/${child.id}/history`)).json()).length, { timeout: 15000 }).toBe(1);
  expect(errors).toEqual([]);
});

test("hors connexion : « Sortir » avec un réseau qui ne répond pas garde les missions", async ({ page, browser }, testInfo) => {
  const { kid } = await setup(page, browser, testInfo, "10.0.3.4");
  const packed = kid.waitForResponse((r) => r.url().endsWith("/api/kid/offline") && r.ok());
  await kid.goto("/#/kid");
  await packed;
  // Le navigateur se croit en ligne, mais le serveur ne répond pas.
  await kid.route("**/api/**", (r) => r.abort());
  await kid.click("#kid-logout");
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator(".confirm-overlay")).toContainText("tu ne peux pas sortir maintenant");
  await kid.locator(".confirm-ok").click();
  await kid.reload();
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  // Le serveur répond, mais en erreur : l'enfant reste, avec ses missions.
  await kid.unroute("**/api/**");
  await kid.route("**/api/kid/logout", (r) => r.fulfill({ status: 500, json: {} }));
  await kid.click("#kid-logout");
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator("#toast")).toContainText("Erreur 500");
  await expect(kid.locator("#kid-sessions")).toContainText("Dictée");
  // Le réseau revient : on peut sortir.
  await kid.unroute("**/api/kid/logout");
  await kid.click("#kid-logout");
  await kid.locator(".confirm-ok").click();
  await expect(kid.locator("#screen-kid-login")).toBeVisible();
});

test("hors connexion : le paquet garde toutes les missions quand il y en a beaucoup", async ({ page, browser }, testInfo) => {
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

test("lectures regroupées : un seul appel à la base, et pas deux fois la même lecture", async () => {
  const calls = [];
  const db = {
    prepare: (sql) => ({ bind: (...args) => ({ sql, args, all: async () => { calls.push(1); return { results: [{ sql, n: args[0] }] }; }, run: async () => { calls.push("run"); } }) }),
    batch: async (list) => { calls.push(list.length); return list.map((s) => ({ results: s.args[0] === 0 ? [] : [{ sql: s.sql, n: s.args[0] }] })); },
  };
  const b = batched(db);
  const rows = await Promise.all([1, 2, 2, 0].map((n) => b.prepare("SELECT").bind(n).first()));
  expect(rows.map((r) => r && r.n)).toEqual([1, 2, 2, null]);
  expect(calls).toEqual([3]);
  rows[1].n = 9; // une ligne modifiée ne change pas celle des autres
  expect((await b.prepare("SELECT").bind(2).first()).n).toBe(2);
  expect(calls).toEqual([3]);
  // Après une écriture, on relit.
  await b.prepare("UPDATE").bind(1).run();
  expect((await b.prepare("SELECT").bind(2).first()).n).toBe(2);
  expect(calls).toEqual([3, "run", 1]);
});

test("réponse coupée en route : traitée comme une panne de réseau, pas comme une réponse vide", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.route("**/api/children", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[{" }));
  await page.goto("/#/sessions");
  await page.reload();
  await expect(page.locator("#toast")).toContainText("Pas de connexion internet");
  expect(errors).toEqual([]);
});
