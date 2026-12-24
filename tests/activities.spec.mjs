import { expect } from "@playwright/test";
import { test, signup, trackErrors, solveWithHints, openFolds } from "./helpers.mjs";

async function mission(page, data) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = (data.texts || []).map((t) => words.find((w) => w.text === t).id);
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Test", review: false, ...data } });
  expect(res.ok()).toBeTruthy();
  return { child, id: (await res.json()).id };
}
const cap = (t) => t.charAt(0).toLocaleUpperCase("fr-FR") + t.slice(1);

test("times tables: 3 answers, the right one moves on", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", config: { tables: [3], count: 10 } });
  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("10 calculs");
  await page.click("#play-intro-start");
  for (let i = 0; i < 10; i++) {
    const prompt = await page.locator("#prompt").textContent();
    const [, a, b] = /(\d+) × (\d+)/.exec(prompt);
    await expect(page.locator(".choice-answer")).toHaveCount(3);
    if (i === 0) {
      // A wrong answer first: it is crossed out and marked ✗.
      const wrong = page.locator(".choice-answer").filter({ hasNotText: new RegExp(`^${a * b}$`) }).first();
      await wrong.click();
      await expect(wrong).toHaveClass(/wrong/);
    }
    await page.locator(".choice-answer", { hasText: new RegExp(`^${a * b}$`) }).click();
    if (i === 0) {
      // The child has time to read: only the button moves on to the next sum.
      await page.waitForTimeout(2000);
      await expect(page.locator("#progress-text")).toHaveText("1/10");
    }
    await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
    await page.click("#next-word-btn");
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  await expect(page.locator("#sticker-new")).toContainText("Nouvel autocollant");
  expect(errors).toEqual([]);
});

test("tables: writing the result on the number pad", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", config: { tables: [4], count: 10, mult_mode: "type" } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator(".choice-answer")).toHaveCount(0);
  for (let i = 0; i < 10; i++) {
    const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
    if (i === 0) {
      await page.locator(".num-key", { hasText: /^0$/ }).click();
      await page.locator(".num-ok").click();
      await expect(page.locator(".num-entry")).toHaveClass(/wrong/);
    }
    for (const d of String(a * b)) await page.locator(".num-key", { hasText: new RegExp(`^${d}$`) }).click();
    await expect(page.locator(".num-entry")).toHaveText(String(a * b));
    await page.locator(".num-ok").click();
    await expect(page.locator("#prompt")).toHaveText(`${a} × ${b} = ${a * b}`);
    await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
    await page.click("#next-word-btn");
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  expect(errors).toEqual([]);
});

test("tables: filling a group, then copying it", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", config: { tables: [2], count: 10, mult_mode: "build" } });
  const payload = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(payload.mult_mode).toBe("build");
  expect(payload.mult_order).toBe("groups");
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  for (let i = 0; i < 2; i++) {
    const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
    await expect(page.locator(".build-goal")).toContainText(new RegExp(`Fais ${a} \\S+ de ${b} `));
    const plus = page.locator(".item-pool .drag-item").first();
    if (i === 0) {
      // Drag and drop: an object from the supply to the group.
      await plus.dragTo(page.locator(".group-drop"));
      await expect(page.locator(".group-drop .drag-item")).toHaveCount(1);
      // One too many: we say so, and the group stays open.
      for (let k = 1; k <= Number(b); k++) await plus.click();
      await page.locator(".group-ready").click();
      await expect(page.locator(".group-card.current")).toHaveClass(/wrong/);
      await expect(page.locator("#feedback")).toContainText(`Il faut ${b}`);
      await page.locator(".group-drop .drag-item").first().dragTo(page.locator(".item-pool"));
      await expect(page.locator(".group-drop .drag-item")).toHaveCount(Number(b));
    } else for (let k = 0; k < Number(b); k++) await plus.click();
    await page.locator(".group-ready").click();
    // Copying: one more group each time, and the total goes up (2, 4, 6…).
    await expect(page.locator(".groups-done .group-card.ok")).toHaveCount(1);
    await expect(page.locator(".group-uncopy")).toBeDisabled();
    for (let g = 2; g <= Number(a) + (i === 0 ? 1 : 0); g++) {
      await page.locator(".group-copy").click();
      await expect(page.locator(".groups-done .group-card")).toHaveCount(g);
      await expect(page.locator(".group-total").last()).toHaveText(String(g * b));
    }
    if (i === 0) {
      // One copy too many: we say so, and one can be removed.
      await page.locator(".group-done").click();
      await expect(page.locator("#feedback")).toContainText(`Il faut ${a}`);
      await page.locator(".group-uncopy").click();
      await expect(page.locator(".groups-done .group-card")).toHaveCount(Number(a));
    }
    await page.locator(".group-done").click();
    await expect(page.locator("#prompt")).toHaveText(`${a} × ${b} = ${a * b}`);
    await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
    await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
    await page.click("#next-word-btn");
  }
  // Skipping a sum: the complete groups are shown.
  const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  await page.click("#skip-btn");
  await expect(page.locator(".groups-done .group-card.ok")).toHaveCount(Number(a));
  await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
  expect(errors).toEqual([]);
});

test("tables: each sum goes through building, picking out of 3 and writing", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "mult", level: "help",
    config: { tables: [3], count: 3, max: 5, mult_steps: ["type", "build", "choose"], mult_order: "items" } });
  const payload = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(payload.mult_steps).toEqual(["build", "choose", "type"]); // always in this order
  const words = payload.lists.flatMap((l) => l.words);
  expect(words).toHaveLength(3);
  for (const w of words) expect(w.b).toBeLessThanOrEqual(5); // no further than 3 × 5

  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("Pour chaque calcul");
  await page.click("#play-intro-start");
  const stage = (n) => expect(page.locator("#mult-stages .path-dot").nth(n)).toHaveClass(/now/);
  await expect(page.locator("#mult-stages .path-dot")).toHaveCount(3);
  await stage(0);
  // 1. Build: « 3 × 4 » is read here « 4 groupes de 3 » (the mission's setting).
  const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  await expect(page.locator(".build-goal")).toContainText(new RegExp(`Fais ${b} \\S+ de ${a} `));
  for (let k = 0; k < Number(a); k++) await page.locator(".item-pool .drag-item").first().click();
  await page.locator(".group-ready").click();
  for (let g = 1; g < Number(b); g++) await page.locator(".group-copy").click();
  await page.locator(".group-done").click();
  await expect(page.locator(".build-summary")).toContainText(`ça fait ${a * b}`);
  await expect(page.locator("#next-word-btn")).toHaveText("➡ Continuer");
  await page.click("#next-word-btn");
  // 2. The same sum, pick out of 3, with the help picture.
  await stage(1);
  await expect(page.locator("#prompt")).toHaveText(`${a} × ${b} = ?`, { timeout: 8000 });
  await expect(page.locator(".choice-answer")).toHaveCount(3);
  await expect(page.locator(".groups-picture")).toBeVisible();
  await page.locator(".choice-answer", { hasText: new RegExp(`^${a * b}$`) }).click();
  await page.click("#next-word-btn");
  // 3. The same sum, write the result.
  await stage(2);
  await expect(page.locator(".num-pad")).toBeVisible({ timeout: 8000 });
  for (const d of String(a * b)) await page.locator(".num-key", { hasText: new RegExp(`^${d}$`) }).click();
  await page.locator(".num-ok").click();
  await expect(page.locator("#next-word-btn")).toHaveText("➡ Calcul suivant");
  await page.click("#next-word-btn");
  // Then the next sum, which starts again with building.
  await expect(page.locator("#progress-text")).toHaveText("2/3", { timeout: 8000 });
  await stage(0);
  await expect(page.locator(".group-ready")).toBeVisible();
  // Skipping a sum ends it, whatever the way to play.
  await page.click("#skip-btn");
  await page.click("#next-word-btn");
  await expect(page.locator("#progress-text")).toHaveText("3/3", { timeout: 8000 });
  await page.click("#skip-btn");
  await page.click("#next-word-btn");
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 8000 });
  await expect(page.locator("#result-list li")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("the right word out of 3", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "choose", texts: ["le chat", "la girafe"] });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const payload = await (await page.request.get(`/api/sessions/${id}`)).json();
  for (const w of payload.lists[0].words) {
    await expect(page.locator(".choice-answer")).toHaveCount(3);
    await page.locator(".choice-answer", { hasText: new RegExp(`^${cap(w.text)}$`) }).click();
    await page.waitForTimeout(1700);
  }
  await expect(page.locator("#screen-results")).toBeVisible();
  expect(errors).toEqual([]);
});

test("missing letters: some of the letters are already placed", async ({ page }) => {
  const errors = trackErrors(page);
  const { id } = await mission(page, { kind: "missing", level: "help", texts: ["la girafe"] });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const given = await page.locator(".slot.given").count();
  expect(given).toBeGreaterThan(0);
  expect(await page.locator("#tray .tile").count()).toBe(6 - given);
  await solveWithHints(page);
  await expect(page.locator("#feedback")).toHaveClass(/good/);
  expect(errors).toEqual([]);
});

test("the child's sticker album", async ({ page, browser }) => {
  const { child, id } = await mission(page, { texts: ["le chat"] });
  const words = await (await page.request.get("/api/words")).json();
  await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "part-1", words: [{ word_id: words.find((w) => w.text === "le chat").id, success: true, attempts: 1 }] } });
  const { family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: { code: "ALBUM2026" } })).json();
  const kid = await browser.newPage();
  await kid.goto(`/#/enfant/${family_code}/ALBUM2026`);
  await expect(kid.locator("#kid-album")).toContainText("1 autocollant");
  await expect(kid.locator("#kid-album .sticker:not(.next)")).toHaveCount(1);
});

test("creating a tables mission from the form", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  await page.goto("/#/sessions");
  await page.click("#new-session-btn");
  await page.click('.kind-choice:has-text("Tables")');
  await page.click("#session-forward");
  await page.click('.table-choice:has-text("× 7")');
  // The 3 ways to play are ticked; at least one is kept.
  await expect(page.locator("#session-mult-mode input:checked")).toHaveCount(3);
  const box = (n) => page.locator("#session-mult-mode .mode-box").nth(n);
  await box(0).click();
  await box(1).click();
  await expect(page.locator("#session-mult-mode input").nth(2)).toBeDisabled();
  await box(0).click();
  await expect(page.locator("#session-mult-mode input:checked")).toHaveCount(2);
  await page.selectOption("#session-count", "3");
  await page.selectOption("#session-max", "12");
  await expect(page.locator("#session-max-hint")).toContainText("2 × 12");
  await page.click("#session-forward");
  await expect(page.locator("#session-recap")).toContainText("Tables de 2, 7");
  await expect(page.locator("#session-create")).toBeEnabled();
  await page.click("#session-create");
  await expect(page.locator("#sessions-by-child")).toContainText("Tables de 2, 7 · 3 calculs · jusqu'à × 12");
  await expect(page.locator("#sessions-by-child")).toContainText("🧺 → ⌨️ pour chaque calcul");
});

test("end of a mission: no chaining, today's mission is tested from the child's page", async ({ page }) => {
  const { child, id } = await mission(page, { texts: ["le chat"], level: "help" });
  const words = await (await page.request.get("/api/words")).json();
  const other = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [words.find((w) => w.text === "la girafe").id] } })).json();
  await page.request.post(`/api/sessions/${other.id}/results`, { data: { list_id: "part-1", words: [{ word_id: words.find((w) => w.text === "la girafe").id, success: false, attempts: 2 }] } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await solveWithHints(page);
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 5000 });
  await expect(page.locator("#next-btn")).toHaveText("🏁 Terminer");
  await page.click("#next-btn");
  await expect(page.locator("#screen-end")).toBeVisible();

  // Missed or helped words come back tomorrow: « Passer au lendemain » puts it in today's mission.
  await page.goto(`/#/child/${child.id}`);
  await expect(page.locator("#stats-body")).toContainText("Rien à revoir aujourd'hui");
  await openFolds(page);
  await page.click("text=⏩ Passer au lendemain");
  // The giraffe (missed) and the cat (done with the light bulb, so to review too).
  await page.click("text=Jouer la mission du jour (2 mots)");
  await expect(page.locator("#play-intro-text")).toContainText("2 mots");
});

test("Missions page: missions are sorted under Words and Maths", async ({ page }) => {
  const { child } = await mission(page, { kind: "mult", name: "Tables du 3", config: { tables: [3], count: 10 } });
  const words = await (await page.request.get("/api/words")).json();
  await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: [words[0].id], name: "Dictée", kind: "spell", review: false } });
  await page.goto("/#/sessions");
  const groups = page.locator("#sessions-by-child .session-group");
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0).locator(".kind-group-title")).toHaveText("Mots");
  await expect(groups.nth(0)).toContainText("Dictée");
  await expect(groups.nth(1).locator(".kind-group-title")).toHaveText("Maths");
  await expect(groups.nth(1)).toContainText("Tables du 3");
  if (process.env.SHOT) await groups.first().locator("xpath=..").screenshot({ path: process.env.SHOT });
});

test("first demo: the button tapped while it is showing responds well", async ({ page }) => {
  const { id } = await mission(page, { texts: ["le chat"] });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#feedback")).toContainText("Touche une lettre");
  await page.click("#skip-btn");
  await expect(page.locator("#feedback")).toContainText("Voici le mot");
});

test("small phone: the sum and all the answers fit on the screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const inside = async (sel) => {
    const all = await page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    expect(all.length).toBeGreaterThan(0);
    for (const [left, top, right, bottom] of all) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(360);
      expect(bottom).toBeLessThanOrEqual(640);
    }
  };
  const { id, child } = await mission(page, { kind: "mult", level: "help", config: { tables: [6], count: 3, max: 10, mult_steps: ["build", "choose", "type"] } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  const [, a, b] = /(\d+) × (\d+)/.exec(await page.locator("#prompt").textContent());
  for (let k = 0; k < Number(b); k++) await page.locator(".item-pool .drag-item").first().click();
  await page.locator(".group-ready").click();
  for (let g = 2; g <= Number(a); g++) await page.locator(".group-copy").click();
  await page.locator(".group-done").click();
  await page.click("#next-word-btn");
  // After the groups, at the very bottom of the page, the next question is on the screen.
  await expect(page.locator(".choice-answer")).toHaveCount(3);
  await inside("#prompt");
  await inside(".choice-answer");
  await page.locator(".choice-answer", { hasText: new RegExp(`^${a * b}$`) }).click();
  await expect(page.locator("#next-word-btn")).toBeVisible();
  await inside("#next-word-btn");
  await page.click("#next-word-btn");
  await expect(page.locator(".num-key")).toHaveCount(12);
  await inside("#prompt");
  await inside(".num-key");
  for (const d of String(a * b)) await page.locator(".num-key", { hasText: d }).click();
  await page.locator(".num-ok").click();
  await expect(page.locator("#next-word-btn")).toBeVisible();
  await inside("#next-word-btn");

  // Subtraction with help: the drawn numbers and the 3 answers.
  const sub = await (await page.request.post("/api/sessions", { data: { child_id: child.id, name: "Moins", kind: "calc", level: "help", config: { ops: ["sub"], sum_max: 100, count: 3, mult_steps: ["choose"] } } })).json();
  await page.goto(`/#/play/${sub.id}`);
  await page.click("#play-intro-start");
  await inside("#prompt");
  await inside(".nb-picture");
  await inside(".choice-answer");
});

test("phone on its side: for each way to play, the sum is on the screen", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  const { id } = await mission(page, { kind: "mult", level: "help", config: { tables: [9], count: 3, max: 10, mult_steps: ["choose"] } });
  await page.goto(`/#/play/${id}`);
  await page.click("#play-intro-start");
  await expect(page.locator("#prompt")).toBeInViewport({ ratio: 1 });
  // Skipping from the bottom of the page: "Continue" comes onto the screen.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.click("#skip-btn");
  await expect(page.locator("#next-word-btn")).toBeInViewport({ ratio: 1 });
  await page.click("#next-word-btn");
  await expect(page.locator("#progress-text")).toHaveText("2/3");
  await expect(page.locator("#prompt")).toBeInViewport({ ratio: 1 });
});
