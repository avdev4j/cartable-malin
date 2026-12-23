import { expect } from "@playwright/test";

let n = 0;
export const uniqueEmail = () => `test${Date.now()}${n++}@example.com`;
export const PASSWORD = "motdepasse1";

/** Crée un compte par l'API (le cookie est partagé avec la page). Renvoie { email, recovery_code }. */
export async function signup(page) {
  const email = uniqueEmail();
  const res = await page.request.post("/api/auth/signup", { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { email, ...(await res.json()) };
}

/** Accepte les fenêtres de confirmation de l'app (askConfirm) et celles du navigateur. */
export function acceptDialogs(page) {
  page.on("dialog", (d) => d.accept());
  page.addLocatorHandler(page.locator(".confirm-overlay"), async (overlay) => { await overlay.locator(".confirm-ok").click(); }, { noWaitAfter: false });
}

/** Fiche d'un enfant : ouvre toutes les parties repliées sous le bilan. */
export async function openFolds(page) {
  await page.locator("#summary-card").waitFor();
  await page.locator("#stats-body > .fold:not([open]) > summary").evaluateAll((all) => all.forEach((x) => x.click()));
}

/** Erreurs JavaScript de la page : le test échoue s'il y en a. */
export function trackErrors(page) {
  const errors = [];
  // Safari annonce ainsi chaque requête coupée par le réseau, même quand l'app a prévu la coupure : ce n'est pas une erreur du code.
  page.on("pageerror", (e) => { if (!/\/api\/\S* due to access control checks\.$/.test(e.message)) errors.push(e.message); });
  return errors;
}

/**
 * Niveau « avec aide » : l'enfant pose les lettres, valide, et l'ampoule (une lettre posée par l'enfant entre deux indices)
 * place une bonne lettre ; on recommence jusqu'à ce que le mot soit juste.
 */
export async function solveWithHints(page) {
  for (let i = 0; i < 20; i++) {
    for (let k = 0; k < 20 && (await page.locator("#validate-btn").isDisabled()) && (await page.locator("#tray .tile").count()); k++) {
      await page.locator("#tray .tile").first().click();
    }
    await page.click("#validate-btn");
    if (await page.locator("#feedback.good").count()) return;
    // Une lettre fausse est retirée puis reposée par l'enfant, ce qui rallume l'ampoule.
    const wrong = page.locator(".slot.wrong .tile").first();
    if (await wrong.count()) { await wrong.click(); await page.locator("#tray .tile").first().click(); }
    await page.click("#hint-btn");
  }
  throw new Error("mot non trouvé avec l'ampoule");
}
