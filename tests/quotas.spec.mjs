// Cibles chiffrées : ce que chaque appel de l'API lit et écrit dans D1 (offre gratuite : 5 millions de lignes lues
// et 100 000 écrites par jour, 50 appels à la base par requête). Le banc bench/ sert l'app en comptant les lignes.
// Une cible dépassée : chercher d'abord l'index ou la requête en cause. Ne monter la cible que si la hausse est voulue,
// en disant pourquoi dans la pull request.
import { test, expect } from "@playwright/test";
import { runScenario } from "../bench/scenario.mjs";

const BENCH = `http://localhost:${(Number(process.env.PW_PORT) || 8788) + 2000}`;

/** Appel : [lignes lues, lignes écrites] au plus. Environ une fois et demie la mesure du 24 décembre 2026. */
const BUDGET = {
  "signup (seed catalogue)": [100, 25],
  "GET /api/me": [10, 1],
  "POST /api/children": [10, 10],
  "GET /api/children": [15, 0],
  "GET /api/words": [15, 0],
  "POST /api/sessions": [180, 50],
  "GET /api/sessions": [240, 0],
  "GET /api/sessions/:id": [50, 0],
  "POST results (10 mots)": [270, 130],
  "POST eval": [15, 10],
  "GET stats": [150, 0],
  "GET history": [80, 0],
  "POST words (nouveau)": [90, 10],
  "PATCH word tags": [25, 5],
  "DELETE word": [25, 10],
  "POST access": [10, 10],
  "kid login": [25, 20],
  "kid me": [25, 0],
  "kid sessions": [260, 0],
  "kid session": [50, 0],
  "kid daily": [25, 0],
  "kid offline": [750, 5],
  login: [15, 10],
};
const MAX_QUERIES = 45;

test("quotas D1 : chaque appel tient dans sa cible, quel que soit le nombre de guides", async () => {
  const few = await runScenario(BENCH, 2);
  const many = await runScenario(BENCH, 20);

  expect([...new Set(few.map((r) => r.label))].sort()).toEqual(Object.keys(BUDGET).sort());
  for (const r of [...few, ...many]) {
    const [read, written] = BUDGET[r.label];
    // La connexion se mesure avec un compte inconnu : 401 est la réponse attendue. Partout ailleurs, l'appel doit réussir.
    if (r.label === "login") expect(r.status).toBe(401);
    else expect([200, 201], `${r.label} : statut`).toContain(r.status);
    expect.soft(r.read, `${r.label} : lignes lues`).toBeLessThanOrEqual(read);
    expect.soft(r.written, `${r.label} : lignes écrites`).toBeLessThanOrEqual(written);
    expect.soft(r.queries, `${r.label} : requêtes D1`).toBeLessThanOrEqual(MAX_QUERIES);
  }

  // 20 guides de plus dans la base ne doivent presque rien changer (15 lignes de marge).
  // Exception connue : ouvrir une session de guide parcourt known_devices, qui n'a pas d'index sur expires_at.
  few.forEach((r, i) => {
    if (r.label === "signup (seed catalogue)") return;
    expect.soft(many[i].read - r.read, `${r.label} : lignes lues en plus avec 20 guides de plus`).toBeLessThanOrEqual(15);
  });
});
