// Measured targets: what each API call reads and writes in D1 (free plan: 5 million rows read
// and 100,000 written per day, 50 calls to the database per request). The bench/ folder serves the app while counting the rows.
// A target is exceeded: first look for the index or the query responsible. Only raise the target if the increase is wanted,
// and say why in the pull request.
import { test, expect } from "@playwright/test";
import { runScenario } from "../bench/scenario.mjs";

const BENCH = `http://localhost:${(Number(process.env.PW_PORT) || 8788) + 2000}`;

/** Call: [rows read, rows written] at most. About one and a half times the measurement of 24 December 2026. */
const BUDGET = {
  "signup (seed catalog)": [15, 25],
  "GET /api/me": [10, 1],
  "POST /api/children": [10, 10],
  "GET /api/children": [15, 0],
  "GET /api/words": [15, 0],
  "POST /api/sessions": [180, 50],
  "GET /api/sessions": [240, 0],
  "GET /api/sessions/:id": [50, 0],
  "POST results (10 words)": [270, 130],
  "POST eval": [15, 10],
  "GET stats": [150, 0],
  "GET history": [80, 0],
  "POST words (new)": [90, 10],
  "PATCH word tags": [25, 5],
  "DELETE word": [25, 10],
  "POST access": [10, 10],
  "kid login": [25, 20],
  "kid me": [25, 0],
  "kid sessions": [310, 0],
  "kid session": [50, 0],
  "kid daily": [110, 0],
  "kid offline": [880, 5],
  login: [20, 25],
  "login (unknown account)": [15, 10],
};
const MAX_CALLS = 30; // the greediest one, "kid offline", makes 19

test("D1 quotas: each call stays within its target, whatever the number of guides", async () => {
  const { rows: few, daily } = await runScenario(BENCH, 2);
  const { rows: many } = await runScenario(BENCH, 20);
  expect(daily.lists.flatMap((l) => l.words).length, "the measured mission of the day has words in it").toBeGreaterThan(0);

  expect([...new Set(few.map((r) => r.label))].sort()).toEqual(Object.keys(BUDGET).sort());
  for (const r of [...few, ...many]) {
    const [read, written] = BUDGET[r.label];
    if (r.label === "login (unknown account)") expect(r.status).toBe(401);
    else expect([200, 201], `${r.label}: status`).toContain(r.status);
    expect.soft(r.read, `${r.label}: rows read`).toBeLessThanOrEqual(read);
    expect.soft(r.written, `${r.label}: rows written`).toBeLessThanOrEqual(written);
    expect.soft(r.queries, `${r.label}: calls to D1`).toBeLessThanOrEqual(MAX_CALLS);
  }

  // 20 more guides in the database must change almost nothing (a margin of 15 rows).
  few.forEach((r, i) => {
    expect.soft(many[i].read - r.read, `${r.label}: extra rows read with 20 more guides`).toBeLessThanOrEqual(15);
  });
});
