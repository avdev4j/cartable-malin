import { test, expect } from "@playwright/test";
import { signup, trackErrors } from "./helpers.mjs";

const STEPS = [{ kind: "choose", level: "help" }, { kind: "missing", level: "help" }, { kind: "spell", level: "normal" }];

async function setup(page, texts = ["le chat"]) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = texts.map((t) => words.find((w) => w.text === t).id);
  return { child, ids };
}

async function createPath(page, child, ids, steps = STEPS) {
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Dictée", kind: "path", config: { steps } } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).id;
}

/** Passe le mot en cours, puis termine la série. */
async function skipAndFinish(page) {
  await page.click("#skip-btn");
  await expect(page.locator("#screen-results")).toBeVisible({ timeout: 8000 });
  await page.click("#next-btn");
}

test("parcours : un seul formulaire, 2 à 4 étapes", async ({ page }) => {
  const { child, ids } = await setup(page);
  const bad = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, kind: "path", config: { steps: [{ kind: "spell" }] } } });
  expect(bad.status()).toBe(400);
  const mult = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, kind: "path", config: { steps: [{ kind: "mult" }, { kind: "spell" }, { kind: "spell" }] } } });
  expect(mult.status()).toBe(400); // pas de calcul dans un parcours de mots

  await page.goto("/#/sessions");
  await page.click("#getting-started >> text=Masquer");
  await page.click("#new-session-btn");
  await page.click(".kind-choice:has-text('Parcours')");
  await expect(page.locator("#session-steps li")).toHaveCount(3);
  await expect(page.locator("#session-level-field")).toBeHidden();
  await expect(page.locator("[aria-label='Niveau de l\\'étape 1'] option:checked")).toHaveText("💡 Avec aide (2 mots)");
  await page.click("#session-step-add");
  await expect(page.locator("#session-steps li")).toHaveCount(4);
  await expect(page.locator("#session-step-add")).toBeDisabled();
  await page.click("[aria-label='Retirer l\\'étape 4']");
  await page.click("#session-forward");
  await page.fill("#session-search", "le chat");
  await page.press("#session-search", "Enter");
  await page.click("#session-forward");
  await page.click("#session-create");
  await expect(page.locator(".session-card")).toContainText("👀 → 🧩 → 🔤");
});

test("parcours : les étapes s'enchaînent, pause possible, ressenti à la fin", async ({ page }) => {
  const errors = trackErrors(page);
  const { child, ids } = await setup(page);
  const id = await createPath(page, child, ids);

  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("Étape 1 sur 3");
  await expect(page.locator("#play-intro-path li")).toHaveCount(3);
  await page.click("#play-intro-start");
  await expect(page.locator(".choice-answer")).toHaveCount(2); // « Avec aide » : 2 mots proposés
  await skipAndFinish(page);
  await expect(page.locator("#end-title")).toHaveText("Étape 1 finie !");
  await expect(page.locator("#path-next-text")).toContainText("Lettres manquantes");
  await expect(page.locator("#eval-box")).toBeHidden();
  // Pause : la prochaine fois, on reprend à l'étape 2.
  await page.click("#path-pause");
  await expect(page).toHaveURL(/#\/sessions/);
  const step2 = await (await page.request.get(`/api/sessions/${id}`)).json();
  expect(step2.path.step).toBe(2);
  expect(step2.kind).toBe("missing");
  expect(step2.path.play_id).toBeTruthy();

  await page.goto(`/#/play/${id}`);
  await expect(page.locator("#play-intro-text")).toContainText("Étape 2 sur 3");
  await page.click("#play-intro-start");
  await expect(page.locator(".slot.given").first()).toBeVisible();
  await skipAndFinish(page);
  await page.click("#path-continue");
  await expect(page.locator("#play-intro-text")).toContainText("Étape 3 sur 3");
  await page.click("#play-intro-start");
  await skipAndFinish(page);
  await expect(page.locator("#end-sub")).toContainText("Parcours fini");
  await expect(page.locator("#eval-box")).toBeVisible();

  // Une seule partie pour les 3 étapes, et le parcours compte comme joué une fois.
  const history = await (await page.request.get(`/api/children/${child.id}/history`)).json();
  const plays = history.filter((p) => p.session_id === id);
  expect(plays).toHaveLength(1);
  expect(plays[0].groups.map((g) => g.name)).toEqual(["Dictée · étape 1/3", "Dictée · étape 2/3", "Dictée · étape 3/3"]);
  const sessions = await (await page.request.get("/api/sessions")).json();
  expect(sessions.find((s) => s.id === id).plays).toBe(1);
  expect(errors).toEqual([]);
});

test("parcours : seule la dernière étape fait changer les boîtes de révision", async ({ page }) => {
  const { child, ids } = await setup(page);
  const id = await createPath(page, child, ids);
  const play = "p1";
  const post = (step, success) => page.request.post(`/api/sessions/${id}/results`, {
    data: { list_id: `e${step}-part-1`, play_id: play, step, words: [{ word_id: ids[0], success, attempts: 1 }] },
  });
  await post(1, false);
  await post(2, false);
  let st = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(st.boxes.reduce((n, b) => n + b.n, 0)).toBe(0);
  await post(3, true);
  st = await (await page.request.get(`/api/children/${child.id}/stats`)).json();
  expect(st.boxes.find((b) => b.box === 2).n).toBe(1);
});

test("mission du jour : les mots fragiles passent par les 3 étapes", async ({ page }) => {
  const { child, ids } = await setup(page, ["le chat", "la girafe"]);
  const simple = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Simple" } })).json();
  await page.request.post(`/api/sessions/${simple.id}/results`, {
    data: { list_id: "part-1", play_id: "x", words: [{ word_id: ids[0], success: false, attempts: 2 }, { word_id: ids[1], success: false, attempts: 2 }] },
  });
  await page.request.post(`/api/children/${child.id}/advance`, { data: { days: 1 } });
  const d1 = await (await page.request.get(`/api/children/${child.id}/daily`)).json();
  expect(d1.path).toMatchObject({ step: 1, total: 3 });
  expect(d1.kind).toBe("choose");
  const d3 = await (await page.request.get(`/api/children/${child.id}/daily?step=3`)).json();
  expect(d3.kind).toBe("spell");
  expect(d3.lists[0].words).toHaveLength(2);
});

test("parcours : une étape ajoutée après coup remet la mission à faire", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léo" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const steps = [{ kind: "choose", level: "help" }, { kind: "spell", level: "normal" }];
  const mission = { child_id: child.id, name: "Parcours", kind: "path", word_ids: [words[0].id], config: { steps } };
  const { id } = await (await page.request.post("/api/sessions", { data: mission })).json();
  const plays = async () => (await (await page.request.get("/api/sessions")).json())[0].plays;
  for (const step of [1, 2]) {
    expect(await plays()).toBe(0);
    await page.request.post(`/api/sessions/${id}/results`, { data: { list_id: `e${step}-part-1`, play_id: "p1", step, words: [{ word_id: words[0].id, success: true, attempts: 1 }] } });
  }
  expect(await plays()).toBe(1);
  await page.request.patch(`/api/sessions/${id}`, { data: { ...mission, config: { steps: [...steps, { kind: "write", level: "normal" }] } } });
  expect(await plays()).toBe(0);
});
