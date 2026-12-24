import { test as base, expect } from "@playwright/test";

/** The usual test, which also closes the pages opened with browser.newPage() or newContext(). Left open, they
 *  keep running in the background and can slow down the next tests, up to their time limit in WebKit. */
export const test = base.extend({
  closeOtherPages: [async ({ browser }, use) => {
    await use();
    await Promise.all(browser.contexts().map((c) => c.close()));
  }, { auto: true }],
});

let n = 0;
export const uniqueEmail = () => `test${Date.now()}${n++}@example.com`;
export const PASSWORD = "motdepasse1";

/** Creates an account through the API (the cookie is shared with the page). Returns { email, recovery_code }. */
export async function signup(page) {
  const email = uniqueEmail();
  const res = await page.request.post("/api/auth/signup", { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { email, ...(await res.json()) };
}

/** Accepts the app's confirmation windows (askConfirm) and the browser's. */
export function acceptDialogs(page) {
  page.on("dialog", (d) => d.accept());
  page.addLocatorHandler(page.locator(".confirm-overlay"), async (overlay) => { await overlay.locator(".confirm-ok").click(); }, { noWaitAfter: false });
}

/** A child's page: opens all the parts folded under the report. */
export async function openFolds(page) {
  await page.locator("#summary-card").waitFor();
  await page.locator("#stats-body > .fold:not([open]) > summary").evaluateAll((all) => all.forEach((x) => x.click()));
}

/** The page's JavaScript errors: the test fails if there are any. */
export function trackErrors(page) {
  const errors = [];
  // This is how Safari reports each request cut by the network, even when the app has planned for it: it is not an error in the code.
  page.on("pageerror", (e) => { if (!/\/api\/\S* due to access control checks\.$/.test(e.message)) errors.push(e.message); });
  return errors;
}

/**
 * "With help" level: the child places the letters, checks, and the light bulb (one letter placed by the child between two hints)
 * places a right letter; we start again until the word is right.
 */
export async function solveWithHints(page) {
  for (let i = 0; i < 20; i++) {
    for (let k = 0; k < 20 && (await page.locator("#validate-btn").isDisabled()) && (await page.locator("#tray .tile").count()); k++) {
      await page.locator("#tray .tile").first().click();
    }
    await page.click("#validate-btn");
    if (await page.locator("#feedback.good").count()) return;
    // A wrong letter is removed then placed again by the child, which turns the light bulb back on.
    const wrong = page.locator(".slot.wrong .tile").first();
    if (await wrong.count()) { await wrong.click(); await page.locator("#tray .tile").first().click(); }
    await page.click("#hint-btn");
  }
  throw new Error("word not found with the light bulb");
}
