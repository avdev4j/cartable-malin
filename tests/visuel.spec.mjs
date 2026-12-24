// Contrôle visuel automatique : chaque page principale est ouverte sur téléphone et sur ordinateur.
// Le test échoue si un bloc ou un bouton en chevauche un autre, sort de l'écran ou coupe son texte.
// Une capture de chaque page est gardée (rapport Playwright et dossier captures/), même quand tout va bien.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { signup, PASSWORD, openFolds } from "./helpers.mjs";

const SCREENS = {
  mobile: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  ordinateur: { viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
};

/**
 * Cherche dans la page affichée les blocs qui se chevauchent, débordent de l'écran ou coupent leur texte.
 * Renvoie une liste de phrases lisibles (vide si tout va bien).
 */
function findLayoutProblems() {
  const vw = document.documentElement.clientWidth;
  const problems = [];
  const name = (e) => {
    const id = e.id ? "#" + e.id : "";
    const cls = typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).join(".") : "";
    const txt = (e.innerText || e.value || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 30);
    return `${e.tagName.toLowerCase()}${id}${cls}${txt ? ` « ${txt} »` : ""}`;
  };
  const shown = (e) => {
    if (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = e.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2;
  };
  // Un élément fixe (bandeau, fenêtre, message) passe volontairement au-dessus du reste.
  const fixed = (e) => {
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      if (["fixed", "sticky"].includes(getComputedStyle(p).position)) return true;
    }
    return false;
  };

  if (document.documentElement.scrollWidth > vw + 1) {
    // On nomme les éléments qui dépassent à droite (le plus haut placé de chaque branche).
    const wide = [...document.body.querySelectorAll("*")].filter((e) => shown(e) && !fixed(e) && e.getBoundingClientRect().right > vw + 1);
    const top = wide.filter((e) => !wide.includes(e.parentElement)).slice(0, 3).map(name).join(", ");
    problems.push(`la page est plus large que l'écran (${document.documentElement.scrollWidth}px pour ${vw}px) à cause de : ${top || "?"}`);
  }

  // Texte qui dépasse de son bloc (un long e-mail, un mot sans coupure…).
  for (const e of document.body.querySelectorAll("*")) {
    if (!e.clientWidth || !shown(e) || fixed(e) || e.closest(".sr-only, [aria-hidden=true]")) continue;
    const s = getComputedStyle(e);
    if (s.overflowX !== "visible" || s.display === "inline") continue;
    const box = e.getBoundingClientRect();
    for (const c of e.childNodes) {
      if (c.nodeType !== 3 || !c.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(c);
      const t = range.getBoundingClientRect();
      if (t.right > box.right + 2 || t.left < box.left - 2) {
        problems.push(`${name(e)} : le texte dépasse de son bloc (${Math.round(t.width)}px pour ${Math.round(box.width)}px)`);
        break;
      }
    }
  }

  // Texte technique affiché par erreur (une valeur vide écrite telle quelle).
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const m = /\b(null|undefined|NaN)\b|\[object Object\]/.exec(n.textContent);
    if (m && n.parentElement && shown(n.parentElement) && !n.parentElement.closest("script, style, .sr-only")) {
      problems.push(`${name(n.parentElement)} affiche « ${m[0]} »`);
    }
  }

  const blocks = [...document.querySelectorAll(
    ".card, button, .btn, .tab, a[href], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, h1, h2, h3, .tile, .field",
  )].filter((e) => shown(e) && !e.closest(".sr-only, .toast, [aria-hidden=true]"));

  for (const e of blocks) {
    const r = e.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) problems.push(`${name(e)} sort de l'écran (de ${Math.round(r.left)} à ${Math.round(r.right)}px, écran ${vw}px)`);
    // Champ de saisie écrasé par ses voisins.
    if (e.matches("input, select, textarea") && r.width < 80) problems.push(`${name(e)} est trop étroit pour écrire dedans (${Math.round(r.width)}px)`);
    // Texte plus large que son bouton : il est coupé ou dépasse.
    if (e.matches("button, .btn, .tab") && getComputedStyle(e).overflowX !== "auto" && e.scrollWidth > e.clientWidth + 2) {
      problems.push(`${name(e)} : le texte dépasse du bouton (${e.scrollWidth}px pour ${e.clientWidth}px)`);
    }
  }

  const flow = blocks.filter((e) => !fixed(e));
  const rects = flow.map((e) => e.getBoundingClientRect());
  for (let i = 0; i < flow.length; i++) {
    for (let j = i + 1; j < flow.length; j++) {
      const a = flow[i], b = flow[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = rects[i], rb = rects[j];
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      // Quelques pixels de contact (bordures, ombres) ne comptent pas.
      if (w > 3 && h > 3) problems.push(`${name(a)} et ${name(b)} se chevauchent (${Math.round(w)}×${Math.round(h)}px)`);
      // Deux cartes l'une sous l'autre doivent garder un espace entre elles (sinon l'ombre de l'une passe sous l'autre).
      else if (w > 3 && a.matches(".card") && b.matches(".card") && h > -6) {
        problems.push(`${name(a)} et ${name(b)} sont collées (${Math.round(-h)}px d'écart)`);
      }
    }
  }
  return [...new Set(problems)];
}

/** Attend que la page soit posée (polices, chargements), la capture et vérifie sa mise en page. */
async function check(page, testInfo, label) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".empty", { hasText: "Chargement" })).toHaveCount(0, { timeout: 10000 });
  await page.waitForTimeout(500);
  const file = testInfo.outputPath(`${label}.png`);
  // Une image ne dépasse pas 32 767 pixels de haut (WebKit) : une page très longue est coupée en bas. La mise en page, elle, est vérifiée en entier.
  const { width, height } = await page.evaluate(() => ({ width: innerWidth, height: Math.min(document.documentElement.scrollHeight, Math.floor(32000 / devicePixelRatio)) }));
  await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: 0, width, height }, animations: "disabled" });
  await testInfo.attach(label, { path: file, contentType: "image/png" });
  // Copie dans captures/ : ce dossier est gardé par la CI, qu'il y ait une erreur ou non.
  fs.mkdirSync("captures", { recursive: true });
  fs.copyFileSync(file, `captures/${testInfo.project.name || "chromium"}-${label}.png`.replace(/^-/, ""));
  expect.soft(await page.evaluate(findLayoutProblems), `mise en page de « ${label} »`).toEqual([]);
}

/** Un compte avec un enfant, un accès enfant et une mission de mots. */
async function fixture(page) {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Léonard-Alexandre" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const ids = ["le chat", "la girafe", "un éléphant"].map((t) => words.find((w) => w.text === t)?.id).filter(Boolean);
  const session = await (await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: ids, name: "Les animaux de la ferme" } })).json();
  const { access_code, family_code } = await (await page.request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  return { child, session, access_code, family_code };
}

for (const [screen, options] of Object.entries(SCREENS)) {
  test.describe(`visuel ${screen}`, () => {
    test.use(options);

    test(`pages du QG sur ${screen}`, async ({ page }, testInfo) => {
      await page.goto("/");
      await check(page, testInfo, `${screen}-connexion`);
      await page.goto("/docs/fr");
      await page.locator(".docs img").evaluateAll((all) => Promise.all(all.map((img) => { img.loading = "eager"; return img.decode(); })));
      await check(page, testInfo, `${screen}-documentation`);

      const { child, session } = await fixture(page);
      for (const [tab, label] of [["sessions", "missions"], ["children", "enfants"], ["words", "mots-et-familles"], ["tags", "familles"], ["account", "mon-compte"]]) {
        await page.goto("/#/" + tab);
        await check(page, testInfo, `${screen}-${label}`);
      }
      await page.goto(`/#/child/${child.id}`);
      await check(page, testInfo, `${screen}-stats-enfant`);
      await openFolds(page);
      await check(page, testInfo, `${screen}-stats-detail`);
      await page.locator(".recre-info > summary").click();
      await check(page, testInfo, `${screen}-fiche-recre`);
      await page.goto(`/#/play/${session.id}`);
      await check(page, testInfo, `${screen}-mission-debut`);
      await page.click("#play-intro-start");
      await check(page, testInfo, `${screen}-mission-jeu`);
    });

    test(`espace enfant sur ${screen}`, async ({ page, browser }, testInfo) => {
      const { session, access_code, family_code } = await fixture(page);
      // Une adresse à part : securite.spec.mjs bloque volontairement les codes enfant de l'adresse habituelle pendant 15 min.
      const kid = await browser.newPage({ ...options, baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": "10.0.0." + (screen === "mobile" ? 1 : 2) } });
      await kid.goto("/#/enfant");
      await check(kid, testInfo, `${screen}-enfant-code`);
      await kid.goto(`/#/enfant/${family_code}/${access_code}`);
      await expect(kid.locator(".kid-session").first()).toBeVisible();
      await check(kid, testInfo, `${screen}-enfant-accueil`);
      await kid.goto(`/#/kid/play/${session.id}`);
      await kid.click("#play-intro-start");
      await check(kid, testInfo, `${screen}-enfant-jeu`);
      await kid.goto("/#/kid/recre");
      await expect(kid.locator(".recre-app").first()).toBeVisible();
      await check(kid, testInfo, `${screen}-recre`);
      await kid.goto("/#/kid/recre/jardin");
      await expect(kid.locator(".jardin-furrow")).toBeVisible();
      await check(kid, testInfo, `${screen}-recre-jardin`);
      // Les jeux d'action : la route (mots, en jeu), la fusée (calculs : choix, puis en jeu).
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/course-mots");
      await kid.click(".action-start");
      await expect(kid.locator(".arcade-hole.current")).toBeVisible();
      await kid.waitForTimeout(2500);
      await check(kid, testInfo, `${screen}-recre-route-lettres`);
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/fusee-calcul");
      await expect(kid.locator(".arcade-picker")).toBeVisible();
      await check(kid, testInfo, `${screen}-recre-fusee-choix`);
      await kid.locator(".arcade-ops .btn").first().click();
      await expect(kid.locator(".arcade-calc")).toBeVisible();
      await kid.waitForTimeout(2500);
      await check(kid, testInfo, `${screen}-recre-fusee-calculs`);
      // Les puzzles : les mots (une rangée par mot), les calculs (une case par calcul).
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/puzzle-mots");
      await kid.click(".puzzle-start");
      await expect(kid.locator(".puzzle-slot-btn").first()).toBeAttached();
      await check(kid, testInfo, `${screen}-recre-puzzle-mots`);
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/puzzle-calcul");
      await kid.locator(".arcade-ops .btn").first().click();
      await expect(kid.locator(".puzzle-slot-btn").first()).toBeAttached();
      await check(kid, testInfo, `${screen}-recre-puzzle-calculs`);
      await kid.close();
    });

    test(`admin sur ${screen}`, async ({ page }, testInfo) => {
      await signup(page); // au moins un guide avec un long e-mail dans la liste
      let res = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
      if (!res.ok()) res = await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
      expect(res.ok()).toBeTruthy();
      await page.goto("/#/admin");
      await expect(page.locator("#tab-admin")).toBeVisible();
      await check(page, testInfo, `${screen}-admin`);
    });
  });
}
