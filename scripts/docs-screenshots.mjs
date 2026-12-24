// Retakes the screenshots of the public documentation (public/docs/images/fr and /en).
// It starts the app on this computer with an empty database, and fills it with made-up children, words and answers:
// the pages are public, so nothing here may come from a real account.
//
//   node scripts/docs-screenshots.mjs                 every screenshot, in both languages
//   node scripts/docs-screenshots.mjs spell stats     only these ones
//
// PW_CHROMIUM=/path/to/chrome picks another browser, as in the tests.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { chromium, devices } from "@playwright/test";

const PORT = 8797, BASE = `http://localhost:${PORT}`, DB = ".wrangler/docs";
const SITE = "https://cartable-malin.anth-viard.workers.dev";
const only = process.argv.slice(2);
const taken = new Set();
// Written at the end only: the local app restarts whenever a file of public/ changes.
const images = [];
const DAY = 86400000;

const DATA = {
  fr: {
    locale: "fr-FR", email: "guide@example.com", code: "MIAFUSEE",
    words: ["le chat", "la girafe", "le lapin", "le cheval", "la tomate", "la maison", "le bras", "le jardin"],
    spell: "la girafe", missing: "le bras", choose: "le lapin", write: "le jardin",
    names: { animals: "Dictée de jeudi", path: "Les mots de la semaine", tables: "Table de 3", read: "Le petit chat" },
    sentence: "Le petit chat dort sur le tapis.", homophones: ["a", "et"],
    text: "Le petit chat dort sur le tapis. Il rêve d'une souris.\n\nQuand il se réveille, il a très faim. Il court vers sa gamelle !",
    heard: "souris", search: "chat",
    // Word, the child's answer, number of tries.
    answers: [["le chat", "Le chat", 1], ["la girafe", "La gifare", 2], ["le lapin", "Le labin", 2], ["le cheval", "Le chefal", 2],
      ["la tomate", "La tomate", 1], ["la maison", "La maison", 1], ["le bras", "Le dras", 2], ["le jardin", "Le jarin", 2]],
  },
  en: {
    locale: "en-GB", email: "guide.en@example.com", code: "MIAROCKET",
    words: ["a rabbit", "a tiger", "a monkey", "a duck", "a lamb", "a frog", "a horse", "a spoon"],
    spell: "a tiger", missing: "a lamb", choose: "a duck", write: "a frog",
    names: { animals: "Thursday spelling test", path: "Words of the week", tables: "3 times table", read: "The little cat" },
    sentence: "The little cat sleeps on the mat.", homophones: ["to", "there"],
    text: "The little cat sleeps on the mat. He dreams of a mouse.\n\nWhen he wakes up, he is very hungry. He runs to his bowl!",
    heard: "mouse", search: "rabbit",
    answers: [["a rabbit", "A rabbit", 1], ["a tiger", "A tigre", 2], ["a monkey", "A nonkey", 2], ["a duck", "A buck", 2],
      ["a lamb", "A lam", 2], ["a frog", "A frog", 1], ["a horse", "A horse", 1], ["a spoon", "A sboon", 2]],
  },
};

const ok = async (res) => { if (!res.ok()) throw new Error(`${res.url()}: ${res.status()} ${await res.text()}`); return res.json(); };

async function run(browser, lang) {
  const d = DATA[lang];
  const wanted = (name) => !only.length || only.includes(name);
  const open = async (options) => {
    const context = await browser.newContext({ baseURL: BASE, locale: d.locale, reducedMotion: "reduce", ...options });
    // The access link and its QR code show the address of the real site, not this computer's.
    await context.route("**/js/dashboard/children.js", async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()).replaceAll("${location.origin}", SITE) });
    });
    return context;
  };
  const guideContext = await open({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1.5 });
  const kidContext = await open({ ...devices["Pixel 7"], viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
  const page = await guideContext.newPage(), kid = await kidContext.newPage(), encoder = await browser.newPage();

  /** Keeps a WebP copy of what the page shows (or of one block), encoded by the browser. */
  async function shot(p, name, target = null, { height, margin = 12 } = {}) {
    if (!wanted(name)) return;
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(500);
    await p.evaluate(() => { document.getElementById("toast")?.classList.remove("show"); document.activeElement?.blur(); });
    let png;
    if (target) {
      const block = p.locator(target).first();
      await block.scrollIntoViewIfNeeded();
      const box = await block.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; });
      const m = margin, clip = { x: Math.max(0, box.x - m), y: Math.max(0, box.y - m), width: box.width + 2 * m, height: Math.min(box.height + 2 * m, height || 1e5) };
      png = await p.screenshot({ clip, fullPage: true, animations: "disabled" });
    } else png = await p.screenshot({ animations: "disabled" });
    const webp = await encoder.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
      const canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      canvas.getContext("2d").drawImage(img, 0, 0);
      return canvas.toDataURL("image/webp", 0.82).split(",")[1];
    }, png.toString("base64"));
    images.push([`public/docs/images/${lang}`, `${name}.webp`, Buffer.from(webp, "base64")]);
    taken.add(name);
    console.log(`${lang}/${name}.webp`);
  }

  // --- Made-up data -------------------------------------------------------------------------------
  await page.goto("/");
  await shot(page, "sign-in", "#auth-form");
  const post = async (url, data) => ok(await page.request.post(url, { data }));
  await post("/api/auth/signup", { email: d.email, password: "example-password" });
  await page.goto("/#/children");
  await page.evaluate((l) => localStorage.setItem("cm-lang", l), lang);
  const settings = { lang, pace: "manual", syllables: false };
  const mia = await post("/api/children", { name: "Mia", avatar: "🦊", settings });
  const tom = await post("/api/children", { name: "Tom", avatar: "🐼", settings });
  const words = await ok(await page.request.get("/api/words"));
  const id = (text) => { const w = words.find((x) => x.text === text); if (!w) throw new Error(`no word « ${text} »`); return w.id; };
  const due = new Date(Date.now() + DAY).toISOString().slice(0, 10);
  const mission = async (name, data, child = mia) => (await post("/api/sessions", { child_id: child.id, name, ...data })).id;
  // Played missions, over the last 4 weeks: more and more words are right the first time.
  const dictation = await mission(d.names.animals, { word_ids: d.words.map(id), due_on: due });
  const spellings = await ok(await page.request.get(`/api/sessions/${dictation}`));
  const ids = Object.fromEntries(spellings.lists.flatMap((l) => l.words).map((w) => [w.text, w.id]));
  for (const [k, ago] of [26, 21, 17, 12, 8, 4, 1].entries()) {
    const list = d.answers.map(([text, answer, attempts], i) => {
      const right = attempts === 1 || i < k + 1;
      return { word_id: ids[text], success: right, attempts: right ? 1 : attempts, hints: 0, answer: right ? d.answers[i][0][0].toUpperCase() + text.slice(1) : answer };
    });
    await post(`/api/sessions/${dictation}/results`, { list_id: "part-1", play_id: `play-${k}`, send_id: `docs-send-${k}`, played_ago: ago * DAY, words: list });
  }
  const tables = await mission(d.names.tables, { kind: "mult", level: "help", config: { tables: [3], count: 5, mult_steps: ["build", "choose", "type"] } });
  const reading = await mission(d.names.read, { kind: "read", config: { text: d.text, lang, format: { font: "andika", syllables: true, alt_lines: true, chunk: "para" } } });
  await mission(d.names.path, { kind: "path", word_ids: d.words.slice(0, 4).map(id), config: { steps: [{ kind: "choose", level: "help" }, { kind: "missing", level: "help" }, { kind: "spell", level: "normal" }] } });
  await mission(d.names.tables, { kind: "mult", config: { tables: [3], count: 5 } }, tom);
  const { family_code } = await post(`/api/children/${mia.id}/access`, { code: d.code });

  // --- The guide's screens ------------------------------------------------------------------------
  await page.reload();
  const tab = async (name) => { await page.goto("/#/news"); await page.goto("/#/" + name); await page.waitForTimeout(600); };
  await tab("sessions");
  // The reminder about the recovery code would hide the topic of each screenshot.
  await page.addStyleTag({ content: "#recovery-nudge, #getting-started { display: none !important }" });
  await shot(page, "missions", "#panel-sessions", { height: 900 });
  await page.click("#new-session-btn");
  await page.click(".child-card:has-text('Mia')");
  await page.click("#session-forward");
  await shot(page, "mission-activity", "#session-form", { margin: 0 });
  await page.locator(".kind-choice").first().click();
  await page.click("#session-forward");
  for (const w of d.words.slice(0, 5)) {
    await page.fill("#session-search", w);
    await page.press("#session-search", "Enter");
  }
  await page.fill("#session-search", d.search);
  await shot(page, "mission-words", "#session-form", { margin: 0 });
  await page.click("#session-forward");
  await page.fill("#session-name", d.names.animals);
  await shot(page, "mission-settings", "#session-form", { margin: 0 });
  await page.click("#session-cancel");
  await page.locator(".confirm-ok").click({ timeout: 1500 }).catch(() => {});

  await tab("children");
  await page.locator("#children-list .btn-secondary").first().click();
  await page.locator(".access-qr").waitFor();
  await shot(page, "child-access", ".access-box");
  await page.locator("#children-list .btn-secondary").first().click();
  await page.locator("#children-list .btn-secondary").nth(1).click();
  await shot(page, "child-settings", "#children-list .row-edit", { margin: 0 });

  await tab("words");
  await page.fill("#bank-filter", lang === "fr" ? "gi" : "sh");
  await shot(page, "words", "#panel-words > .card:not(.tags-card), #panel-words .card:has(#bank-form)", { height: 1000 });

  await page.goto(`/#/child/${mia.id}`);
  await page.locator("#summary-card").waitFor();
  await shot(page, "stats", "#summary-card");
  await page.locator("#stats-body > .fold:not([open]) > summary").evaluateAll((all) => all.forEach((x) => x.click()));
  await shot(page, "stats-mistakes", "#stats-body .card:has(.error-types), #stats-body > .fold >> nth=2");

  // The look of a text to read, in the mission form.
  await tab("sessions");
  await page.locator(".session-card", { hasText: d.names.read }).locator("[aria-label*='" + d.names.read + "']").first().click();
  await page.locator("#session-stepper li").nth(3).locator("button").click();
  await shot(page, "text-settings", "#session-read-format");

  // --- The child's screens ------------------------------------------------------------------------
  await kid.addInitScript((l) => localStorage.setItem("cm-lang", l), lang);
  await kid.goto(`/#/enfant/${family_code}/${d.code}`);
  await kid.locator(".kid-session").first().waitFor();
  await shot(kid, "child-home");

  /** Opens a new mission on the first exercise, in the child's session. */
  const play = async (data) => {
    const s = typeof data === "string" ? data : await mission("Mission", data);
    await kid.goto("/#/kid");
    await kid.goto(`/#/kid/play/${s}`);
    await kid.locator("#play-intro-start").waitFor();
    return { start: async () => { await kid.click("#play-intro-start"); await kid.locator("#screen-game.active").waitFor(); await kid.waitForTimeout(900); }, id: s };
  };
  const tiles = async (n) => { for (let i = 0; i < n; i++) await kid.click("#hint-btn").catch(() => {}); };
  const one = (text, data = {}) => ({ word_ids: [id(text)], level: "help", ...data });

  let m = await play(one(d.spell));
  await shot(kid, "mission-start");
  await m.start();
  await tiles(1);
  await shot(kid, "spell");
  await kid.click("#font-btn");
  await shot(kid, "comfort");
  await kid.click("#font-close");
  for (const kind of ["missing", "choose", "write"]) { m = await play(one(d[kind], { kind })); await m.start(); if (kind === "write") await tiles(1); await shot(kid, kind === "missing" ? "missing-letters" : kind === "choose" ? "right-word" : "write"); }
  m = await play({ kind: "syllables", level: "help", word_ids: (lang === "fr" ? ["la girafe", "la tomate"] : ["a rabbit", "a tiger"]).map(id), config: { syl_max: 2 } });
  await m.start(); await shot(kid, "syllables");
  m = await play({ kind: "order", level: "help", config: { sentences: [d.sentence], lang } });
  await m.start(); await tiles(1); await shot(kid, "sentence");
  m = await play({ kind: "homophones", level: "help", config: { sets: d.homophones.slice(0, 1), count: 5, lang } });
  await m.start(); await shot(kid, "homophones");
  // The sums are drawn at random: 3 × 1 would not show much.
  do { m = await play(tables); await m.start(); } while (!/[345] ×|× [345]/.test(await kid.locator("#screen-game").innerText()) || /× 1 |1 ×/.test(await kid.locator("#screen-game").innerText()));
  for (let i = 0; i < 3; i++) await kid.locator(".item-pool .drag-item").first().click();
  await shot(kid, "tables");
  m = await play({ kind: "calc", level: "help", config: { ops: ["add"], sum_max: 20, count: 3, mult_steps: ["choose"] } });
  await m.start(); await shot(kid, "sums");
  m = await play(reading);
  await m.start(); await kid.locator(`.rw[data-word="${d.heard}"]`).click(); await shot(kid, "read");
  await kid.click("#read-next"); await kid.click("#read-next");
  await kid.locator("#screen-end.active").waitFor();
  await shot(kid, "feeling");

  // --- Playtime -----------------------------------------------------------------------------------
  const app = async (name) => { await kid.goto("/#/kid/recre"); await kid.waitForTimeout(400); if (name) await kid.goto("/#/kid/recre/" + name); await kid.waitForTimeout(700); };
  await app(null); await shot(kid, "playtime");
  if (wanted("garden")) {
    await app("jardin");
    for (let f = 0; f < 4; f++) {
      for (let i = 0; i < 20 && (await kid.locator(".jardin-plant").isDisabled()); i++) await kid.click(".jardin-hint");
      await kid.click(".jardin-plant");
      await kid.waitForTimeout(600);
      if (f < 3) await kid.locator(".jardin-next, .app-root .btn-go").last().click();
      await kid.waitForTimeout(600);
    }
    await shot(kid, "garden");
  }
  if (wanted("road")) { await app("course-mots"); await kid.click(".action-start"); await kid.waitForTimeout(4000); await shot(kid, "road"); }
  if (wanted("rocket")) { await app("fusee-calcul"); await kid.locator(".arcade-ops .btn").first().click(); await kid.waitForTimeout(4000); await shot(kid, "rocket"); }
  if (wanted("puzzle")) {
    await app("puzzle-mots"); await kid.click(".puzzle-start"); await kid.locator(".puzzle-slot-btn").first().waitFor({ state: "attached" });
    for (let i = 0; i < 4; i++) { await kid.locator("button", { hasText: "💡" }).first().click().catch(() => {}); await kid.waitForTimeout(700); }
    await shot(kid, "puzzle");
  }
  await guideContext.close(); await kidContext.close(); await encoder.close();
}

if (await fetch(BASE).then(() => true, () => false)) { console.error(`Port ${PORT} is already in use: stop what runs there first.`); process.exit(1); }
fs.rmSync(DB, { recursive: true, force: true });
const server = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--persist-to", DB, "--inspector-port", String(PORT + 1000)], { detached: true, stdio: "ignore" });
const stop = () => { try { process.kill(-server.pid); } catch (_) { /* already stopped */ } };
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { stop(); process.exit(1); });
let failed = null;
try {
  for (let i = 0; ; i++) {
    if (await fetch(BASE).then((r) => r.ok, () => false)) break;
    if (i > 120) throw new Error("the local app did not start");
    await new Promise((r) => setTimeout(r, 500));
  }
  // One browser per language: the format of the date fields comes from the browser, not from the page.
  await Promise.all(["fr", "en"].map(async (lang) => {
    const browser = await chromium.launch({ args: [`--lang=${DATA[lang].locale}`], env: { ...process.env, LANGUAGE: lang === "fr" ? "fr" : "en_GB" }, ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
    await run(browser, lang).finally(() => browser.close());
  }));
  const unknown = only.filter((name) => !taken.has(name));
  if (unknown.length) throw new Error(`no such screenshot: ${unknown.join(", ")}`);
} catch (e) { failed = e; }
stop();
if (!failed) for (const [dir, file, data] of images) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${dir}/${file}`, data); }
if (failed) { console.error(failed); process.exit(1); }
