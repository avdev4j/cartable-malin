import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

test("guided start: a child, a trial mission, then play", async ({ page }) => {
  const errors = trackErrors(page);
  await signup(page);
  await page.goto("/#/sessions");
  const gs = page.locator("#getting-started");
  await expect(gs).toBeVisible();
  await gs.locator("input").fill("Léo");
  await gs.locator("button[type=submit]").click();
  await expect(gs).toContainText("Préparer une mission pour Léo");
  await gs.locator("text=Essayer avec 6 mots de CP").click();
  await expect(gs).toContainText("Lancer la mission avec Léo");
  await expect(page.locator(".session-card")).toHaveCount(1);
  await gs.locator("text=Jouer ici avec Léo").click();
  await expect(page.locator("#play-intro-steps li")).toHaveCount(3);
  await expect(page.locator("#play-intro-steps")).toContainText("Je range les lettres");
  // Once the child has started (mission played or access created), the card goes away.
  const kids = await (await page.request.get("/api/children")).json();
  await page.request.post(`/api/children/${kids[0].id}/access`, { data: {} });
  await page.goto("/#/sessions");
  await expect(page.locator(".session-card")).toHaveCount(1);
  await expect(gs).toBeHidden();
  expect(errors).toEqual([]);
});

test("after creating a mission: play it or create the child's access", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Mia" } });
  await page.goto("/#/sessions");
  await page.click("#getting-started >> text=Masquer");
  await page.click("#new-session-btn");
  // A single child: no « Pour qui ? » page, the wizard starts with the activity.
  await expect(page.locator("#session-stepper li")).toHaveCount(3);
  await expect(page.locator("#session-page-kind")).toBeVisible();
  await page.click("#session-forward");
  // Without a word, there is no going further.
  await expect(page.locator("#session-forward")).toBeDisabled();
  await expect(page.locator("#session-wait")).toContainText("au moins un mot");
  await page.fill("#session-search", "le chat");
  await page.press("#session-search", "Enter");
  // Enter in the search field adds the word without changing page.
  await expect(page.locator("#session-page-content")).toBeVisible();
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("Pour 🦊 Mia");
  await expect(page.locator('input[name="session-level"][value="normal"]')).toBeChecked();
  await page.click("#session-create");
  const next = page.locator("#session-next");
  await expect(next).toContainText("est prête pour Mia");
  await next.locator("text=Créer l'accès de Mia").click();
  await expect(page.locator(".access-box")).toContainText("Accès de Mia");
});

test("child's area: the mission to start with is highlighted", async ({ page, browser }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Zoé" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  for (const name of ["Une", "Deux"]) await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: words.slice(0, 2).map((w) => w.id), name } });
  const { family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { code: "ZOE2026" } })).json();
  const kid = await browser.newPage();
  await kid.goto(`/#/enfant/${family_code}/ZOE2026`);
  await expect(kid.locator(".kid-session.next")).toHaveCount(1);
  await expect(kid.locator(".kid-session.next")).toContainText("Commence par celle-ci");
  await expect(kid.locator("#kid-sessions")).not.toContainText("null");
});

test("adding a child: the first name is enough; the trial mission takes CP words", async ({ page }) => {
  await signup(page);
  await page.goto("/#/sessions");
  const gs = page.locator("#getting-started");
  await expect(gs.locator("text=Ce qui l'aide")).toHaveCount(0);
  await gs.locator("input").fill("Noé");
  const saved = (path) => page.waitForResponse((r) => r.url().endsWith(path) && r.request().method() === "POST" && r.ok());
  await Promise.all([saved("/api/children"), gs.locator("button[type=submit]").click()]);
  const [kid] = await (await page.request.get("/api/children")).json();
  expect(kid.settings.grade).toBeUndefined();
  expect(kid.settings.needs).toBeUndefined();
  await Promise.all([saved("/api/sessions"), gs.locator("text=Essayer avec 6 mots de CP").click()]);
  const [s] = await (await page.request.get("/api/sessions")).json();
  const words = await (await page.request.get("/api/words")).json();
  const byId = new Map(words.map((w) => [w.id, w]));
  expect(s.word_ids.length).toBe(6);
  expect(s.word_ids.every((id) => byId.get(id).tags.includes("CP"))).toBeTruthy();
});

test("child access: a QR code of the direct link", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Mia" } })).json();
  await page.request.post(`/api/children/${child.id}/access`, { data: { pictures: true } });
  await page.goto("/#/children");
  await page.click("text=🔑 Accès enfant");
  await expect(page.locator(".access-qr svg path")).toHaveCount(1);
  await expect(page.locator(".access-qr")).toContainText("scanne");
});

test("the tags are in the Words tab; #/tags opens it on the tags", async ({ page }) => {
  await signup(page);
  await page.goto("/#/sessions");
  await expect(page.locator('.tab[data-tab="tags"]')).toHaveCount(0);
  await page.goto("/#/tags");
  await expect(page.locator("#panel-words")).toBeVisible();
  await expect(page.locator("#tags-card")).toHaveAttribute("open", "");
  await expect(page.locator("#tags-body")).toContainText("CP");
});

test("first word: a hand shows the gesture, only once, and never in calm mode", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const calm = await (await page.request.post("/api/children", { data: { name: "Zen", settings: { calm: true } } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = words.slice(0, 2).map((w) => w.id);
  const s1 = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids } })).json();
  const s2 = await (await page.request.post("/api/sessions", { data: { child_id: calm.id, word_ids: ids } })).json();
  await page.goto(`/#/play/${s1.id}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".demo-hand")).toHaveCount(1);
  await expect(page.locator("#feedback")).toContainText("Touche une lettre");
  await page.locator("#tray .tile").first().click();
  await expect(page.locator(".demo-hand")).toHaveCount(0);
  await page.goto("/#/sessions");
  await page.goto(`/#/play/${s1.id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(1500);
  await expect(page.locator(".demo-hand")).toHaveCount(0);
  await page.goto(`/#/play/${s2.id}`);
  await page.click("#play-intro-start");
  await page.waitForTimeout(1500);
  await expect(page.locator(".demo-hand")).toHaveCount(0);
});

test("end of a set: the button to continue is on the screen, the answers are folded and the words whole", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["Le papillon", "La girafe", "L'école"].map((t) => words.find((w) => w.text.toLowerCase() === t.toLowerCase() || w.text.toLowerCase().endsWith(t.toLowerCase().replace(/^(le |la |l')/, "")))?.id).filter(Boolean);
  expect(ids).toHaveLength(3);
  const { id } = await (await page.request.post("/api/sessions", { data: { child_id: child.id, name: "Fin", mode: "continuous", level: "normal", article: true, review: false, word_ids: ids } })).json();
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  for (let i = 1; i <= 3; i++) {
    await expect(page.locator("#progress-text")).toHaveText(`${i}/3`);
    if (i === 2) { await page.click("#skip-btn"); continue; }
    while (await page.locator("#tray .tile").count()) await page.locator("#tray .tile").first().click();
    await page.click("#validate-btn");
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  await expect(page.locator("#next-btn")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#result-list")).toBeHidden();
  await page.click("#result-more-title");
  await expect(page.locator("#result-list li")).toHaveCount(3);
  // The letters of a word stay on one line, within the screen.
  const parts = await page.locator("#result-list .result-part").evaluateAll((els) => els.map((e) => {
    const r = [...e.querySelectorAll(".mini")].map((m) => m.getBoundingClientRect());
    return { lines: new Set(r.map((x) => Math.round(x.top))).size, right: Math.max(0, ...r.map((x) => x.right)) };
  }));
  for (const p of parts) { expect(p.lines).toBeLessThanOrEqual(1); expect(p.right).toBeLessThanOrEqual(360); }
});
