// Automatic visual check: each main page is opened on a phone and on a computer.
// The test fails if a block or a button overlaps another, goes off the screen or cuts its text.
// A screenshot of each page is kept (Playwright report and screenshots/ folder), even when all is well.
import { expect } from "@playwright/test";
import fs from "node:fs";
import { test, signup, PASSWORD, openFolds } from "./helpers.mjs";

const SCREENS = {
  mobile: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
};

/**
 * Looks in the displayed page for blocks that overlap, spill off the screen or cut their text.
 * Returns a list of readable sentences (empty if all is well).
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
  // A fixed element (banner, window, message) goes over the rest on purpose.
  const fixed = (e) => {
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      if (["fixed", "sticky"].includes(getComputedStyle(p).position)) return true;
    }
    return false;
  };

  if (document.documentElement.scrollWidth > vw + 1) {
    // We name the elements that stick out on the right (the topmost one of each branch).
    const wide = [...document.body.querySelectorAll("*")].filter((e) => shown(e) && !fixed(e) && e.getBoundingClientRect().right > vw + 1);
    const top = wide.filter((e) => !wide.includes(e.parentElement)).slice(0, 3).map(name).join(", ");
    problems.push(`the page is wider than the screen (${document.documentElement.scrollWidth}px for ${vw}px) because of: ${top || "?"}`);
  }

  // Text that spills out of its block (a long email, a word with no break…).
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
        problems.push(`${name(e)}: the text spills out of its block (${Math.round(t.width)}px for ${Math.round(box.width)}px)`);
        break;
      }
    }
  }

  // Technical text displayed by mistake (an empty value written as is).
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const m = /\b(null|undefined|NaN)\b|\[object Object\]/.exec(n.textContent);
    if (m && n.parentElement && shown(n.parentElement) && !n.parentElement.closest("script, style, .sr-only")) {
      problems.push(`${name(n.parentElement)} shows « ${m[0]} »`);
    }
  }

  const blocks = [...document.querySelectorAll(
    ".card, button, .btn, .tab, a[href], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, h1, h2, h3, .tile, .field",
  )].filter((e) => shown(e) && !e.closest(".sr-only, .toast, [aria-hidden=true]"));

  for (const e of blocks) {
    const r = e.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) problems.push(`${name(e)} goes off the screen (from ${Math.round(r.left)} to ${Math.round(r.right)}px, screen ${vw}px)`);
    // Input field crushed by its neighbours.
    if (e.matches("input, select, textarea") && r.width < 80) problems.push(`${name(e)} is too narrow to write in (${Math.round(r.width)}px)`);
    // Text wider than its button: it is cut or sticks out.
    if (e.matches("button, .btn, .tab") && getComputedStyle(e).overflowX !== "auto" && e.scrollWidth > e.clientWidth + 2) {
      problems.push(`${name(e)}: the text sticks out of the button (${e.scrollWidth}px for ${e.clientWidth}px)`);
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
      // A few pixels of contact (borders, shadows) don't count.
      if (w > 3 && h > 3) problems.push(`${name(a)} and ${name(b)} overlap (${Math.round(w)}×${Math.round(h)}px)`);
      // Two cards one under the other must keep a space between them (otherwise the shadow of one goes under the other).
      else if (w > 3 && a.matches(".card") && b.matches(".card") && h > -6) {
        problems.push(`${name(a)} and ${name(b)} are stuck together (${Math.round(-h)}px apart)`);
      }
    }
  }
  return [...new Set(problems)];
}

/** Waits for the page to settle (fonts, loading), takes a screenshot and checks its layout. */
async function check(page, testInfo, label) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".empty", { hasText: "Chargement" })).toHaveCount(0, { timeout: 10000 });
  await page.waitForTimeout(500);
  const file = testInfo.outputPath(`${label}.png`);
  // An image can't be taller than 32,767 pixels (WebKit): a very long page is cut at the bottom. The layout itself is checked in full.
  const { width, height } = await page.evaluate(() => ({ width: innerWidth, height: Math.min(document.documentElement.scrollHeight, Math.floor(32000 / devicePixelRatio)) }));
  await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: 0, width, height }, animations: "disabled" });
  await testInfo.attach(label, { path: file, contentType: "image/png" });
  // Copy in screenshots/: this folder is kept by the CI, whether there is an error or not.
  fs.mkdirSync("screenshots", { recursive: true });
  fs.copyFileSync(file, `screenshots/${testInfo.project.name || "chromium"}-${label}.png`.replace(/^-/, ""));
  expect.soft(await page.evaluate(findLayoutProblems), `layout of « ${label} »`).toEqual([]);
}

/** An account with a child, a child access and a word mission. */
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
  test.describe(`visual ${screen}`, () => {
    test.use(options);

    test(`HQ pages on ${screen}`, async ({ page }, testInfo) => {
      await page.goto("/");
      await check(page, testInfo, `${screen}-sign-in`);
      await page.goto("/docs/fr");
      await page.locator(".docs img").evaluateAll((all) => Promise.all(all.map((img) => { img.loading = "eager"; return img.decode(); })));
      await check(page, testInfo, `${screen}-documentation`);

      const { child, session } = await fixture(page);
      for (const [tab, label] of [["sessions", "missions"], ["children", "enfants"], ["words", "mots-et-familles"], ["tags", "familles"], ["account", "mon-compte"]]) {
        await page.goto("/#/" + tab);
        await check(page, testInfo, `${screen}-${label}`);
      }
      await page.goto(`/#/child/${child.id}`);
      await check(page, testInfo, `${screen}-child-stats`);
      await openFolds(page);
      await check(page, testInfo, `${screen}-stats-detail`);
      await page.locator(".recre-info > summary").click();
      await check(page, testInfo, `${screen}-child-playtime`);
      await page.goto(`/#/play/${session.id}`);
      await check(page, testInfo, `${screen}-mission-start`);
      await page.click("#play-intro-start");
      await check(page, testInfo, `${screen}-mission-game`);
    });

    test(`child's area on ${screen}`, async ({ page, browser }, testInfo) => {
      const { session, access_code, family_code } = await fixture(page);
      // A separate address: security.spec.mjs blocks the child codes of the usual address for 15 min on purpose.
      const kid = await browser.newPage({ ...options, baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: { "CF-Connecting-IP": "10.0.0." + (screen === "mobile" ? 1 : 2) } });
      await kid.goto("/#/enfant");
      await check(kid, testInfo, `${screen}-child-code`);
      await kid.goto(`/#/enfant/${family_code}/${access_code}`);
      await expect(kid.locator(".kid-session").first()).toBeVisible();
      await check(kid, testInfo, `${screen}-child-home`);
      await kid.goto(`/#/kid/play/${session.id}`);
      await kid.click("#play-intro-start");
      await check(kid, testInfo, `${screen}-child-game`);
      await kid.goto("/#/kid/recre");
      await expect(kid.locator(".recre-app").first()).toBeVisible();
      await check(kid, testInfo, `${screen}-playtime`);
      await kid.goto("/#/kid/recre/jardin");
      await expect(kid.locator(".jardin-furrow")).toBeVisible();
      await check(kid, testInfo, `${screen}-playtime-garden`);
      // The action games: the road (words, playing), the rocket (sums: choice, then playing).
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/course-mots");
      await kid.click(".action-start");
      await expect(kid.locator(".arcade-hole.current")).toBeVisible();
      await kid.waitForTimeout(2500);
      await check(kid, testInfo, `${screen}-playtime-letter-road`);
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/fusee-calcul");
      await expect(kid.locator(".arcade-picker")).toBeVisible();
      await check(kid, testInfo, `${screen}-playtime-rocket-choice`);
      await kid.locator(".arcade-ops .btn").first().click();
      await expect(kid.locator(".arcade-calc")).toBeVisible();
      await kid.waitForTimeout(2500);
      await check(kid, testInfo, `${screen}-playtime-sum-rocket`);
      // The puzzles: words (one row per word), sums (one space per sum).
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/puzzle-mots");
      await kid.click(".puzzle-start");
      await expect(kid.locator(".puzzle-slot-btn").first()).toBeAttached();
      await check(kid, testInfo, `${screen}-playtime-word-puzzle`);
      await kid.goto("/#/kid/recre");
      await kid.goto("/#/kid/recre/puzzle-calcul");
      await kid.locator(".arcade-ops .btn").first().click();
      await expect(kid.locator(".puzzle-slot-btn").first()).toBeAttached();
      await check(kid, testInfo, `${screen}-playtime-sum-puzzle`);
      await kid.close();
    });

    test(`admin on ${screen}`, async ({ page }, testInfo) => {
      await signup(page); // at least one guide with a long email in the list
      let res = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
      if (!res.ok()) res = await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
      expect(res.ok()).toBeTruthy();
      await page.goto("/#/admin");
      await expect(page.locator("#tab-admin")).toBeVisible();
      await check(page, testInfo, `${screen}-admin`);
    });
  });
}
