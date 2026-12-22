// Tests d'attaque : un guide ne voit rien d'un autre guide, un enfant ne voit que ses missions,
// les requêtes venues d'un autre site sont refusées, les sessions sont coupées quand le mot de passe change.
import { test, expect, request as pwRequest } from "@playwright/test";
import { uniqueEmail, PASSWORD } from "./helpers.mjs";

const BASE = `http://localhost:${process.env.PW_PORT || 8788}`;

async function guide() {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  const email = uniqueEmail();
  const res = await ctx.post("/api/auth/signup", { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { ctx, email };
}

/** Un guide avec un enfant, un mot enregistré (avec voix) et une mission. */
async function guideWithData() {
  const g = await guide();
  const child = await (await g.ctx.post("/api/children", { data: { name: "Zoé" } })).json();
  const word = await (await g.ctx.post("/api/words", { data: { text: "zébrure" } })).json();
  const put = await g.ctx.put(`/api/words/${word.id}/audio`, { headers: { "Content-Type": "audio/mp4" }, data: Buffer.from("fake-audio") });
  expect(put.ok()).toBeTruthy();
  const mission = await (await g.ctx.post("/api/sessions", { data: { child_id: child.id, word_ids: [word.id], name: "Secrète" } })).json();
  const access = await (await g.ctx.post(`/api/children/${child.id}/access`, { data: {} })).json();
  return { ...g, child, word, mission, code: access.access_code, family: access.family_code };
}

test("un guide ne peut ni lire ni changer les données d'un autre guide", async () => {
  const a = await guideWithData();
  const b = await guide();
  const forbidden = [
    ["get", `/api/children/${a.child.id}/stats`],
    ["get", `/api/children/${a.child.id}/history`],
    ["get", `/api/children/${a.child.id}/daily`],
    ["get", `/api/sessions/${a.mission.id}`],
    ["get", `/api/words/${a.word.id}/audio`],
    ["patch", `/api/children/${a.child.id}`, { name: "Pirate" }],
    ["delete", `/api/children/${a.child.id}`],
    ["post", `/api/children/${a.child.id}/access`, {}],
    ["delete", `/api/children/${a.child.id}/stats`],
    ["patch", `/api/words/${a.word.id}`, { text: "pirate" }],
    ["delete", `/api/words/${a.word.id}`],
    ["patch", `/api/sessions/${a.mission.id}`, { child_id: a.child.id, word_ids: [a.word.id] }],
    ["delete", `/api/sessions/${a.mission.id}`],
    ["post", `/api/sessions/${a.mission.id}/results`, { words: [] }],
  ];
  for (const [method, url, data] of forbidden) {
    const res = await b.ctx[method](url, data ? { data } : {});
    expect(res.status(), `${method} ${url}`).toBe(404);
  }
  // Ses listes ne contiennent rien de l'autre guide.
  expect((await (await b.ctx.get("/api/children")).json()).length).toBe(0);
  expect((await (await b.ctx.get("/api/sessions")).json()).length).toBe(0);
  const words = await (await b.ctx.get("/api/words")).json();
  expect(words.some((w) => w.id === a.word.id)).toBe(false);
  // Une mission ne peut pas viser l'enfant ou les mots d'un autre guide.
  const own = await (await b.ctx.post("/api/children", { data: { name: "Moi" } })).json();
  expect((await b.ctx.post("/api/sessions", { data: { child_id: a.child.id, word_ids: [words[0].id] } })).status()).toBe(400);
  expect((await b.ctx.post("/api/sessions", { data: { child_id: own.id, word_ids: [a.word.id] } })).status()).toBe(400);
  // Le tag en masse ignore les mots des autres.
  const tag = await (await b.ctx.post("/api/words/tags", { data: { ids: [a.word.id], add: "pirate" } })).json();
  expect(tag.count).toBe(0);
  // Et rien n'a bougé chez le premier guide.
  expect((await (await a.ctx.get(`/api/sessions/${a.mission.id}`)).json()).name).toBe("Secrète");
});

test("un enfant connecté ne voit que ses missions, et pas l'espace du guide", async () => {
  const a = await guideWithData();
  const other = await guideWithData();
  const kid = await pwRequest.newContext({ baseURL: BASE });
  expect((await kid.post("/api/kid/login", { data: { family: a.family, code: a.code } })).ok()).toBeTruthy();
  expect((await kid.get(`/api/kid/sessions/${a.mission.id}`)).ok()).toBeTruthy();
  expect((await kid.get(`/api/kid/sessions/${other.mission.id}`)).status()).toBe(404);
  expect((await kid.post(`/api/kid/sessions/${other.mission.id}/results`, { data: { words: [] } })).status()).toBe(404);
  expect((await kid.get(`/api/kid/words/${other.word.id}/audio`)).status()).toBe(404);
  for (const url of ["/api/me", "/api/children", "/api/words", "/api/sessions", "/api/account/export", "/api/admin/guides"]) {
    expect((await kid.get(url)).status(), url).toBe(401);
  }
  // Retirer l'accès coupe l'appareil de l'enfant.
  await a.ctx.delete(`/api/children/${a.child.id}/access`);
  expect((await kid.get("/api/kid/me")).status()).toBe(401);
});

test("une requête envoyée depuis un autre site est refusée", async () => {
  const a = await guideWithData();
  const res = await a.ctx.delete(`/api/children/${a.child.id}`, { headers: { Origin: "https://pirate.example" } });
  expect(res.status()).toBe(403);
  const login = await a.ctx.post("/api/auth/login", { headers: { Origin: "https://pirate.example" }, data: { email: a.email, password: PASSWORD } });
  expect(login.status()).toBe(403);
  // Même origine : accepté.
  expect((await a.ctx.patch(`/api/children/${a.child.id}`, { headers: { Origin: BASE }, data: { name: "Zoé" } })).ok()).toBeTruthy();
});

test("changer le mot de passe déconnecte les autres appareils", async () => {
  const a = await guide();
  const other = await pwRequest.newContext({ baseURL: BASE });
  expect((await other.post("/api/auth/login", { data: { email: a.email, password: PASSWORD } })).ok()).toBeTruthy();
  expect((await other.get("/api/me")).ok()).toBeTruthy();
  const res = await a.ctx.post("/api/account/password", { data: { password: PASSWORD, new_password: "nouveau-mdp-2" } });
  expect(res.ok()).toBeTruthy();
  expect((await other.get("/api/me")).status()).toBe(401);
  expect((await a.ctx.get("/api/me")).ok()).toBeTruthy(); // l'appareil qui a changé le mot de passe reste connecté
});

test("les enregistrements ne peuvent pas servir de page web", async () => {
  const a = await guideWithData();
  const bad = await a.ctx.put(`/api/words/${a.word.id}/audio`, { headers: { "Content-Type": "audio/<script>" }, data: Buffer.from("x") });
  expect(bad.status()).toBe(400);
  const res = await a.ctx.get(`/api/words/${a.word.id}/audio`);
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["content-security-policy"]).toContain("sandbox");
});

test("un enregistrement de plus d'1 Mo est refusé", async () => {
  const a = await guide();
  const res = await a.ctx.put("/api/phrases/bravo/audio", { headers: { "Content-Type": "audio/mp4" }, data: Buffer.alloc(1024 * 1024 + 1) });
  expect(res.status()).toBe(413);
  expect((await a.ctx.get("/api/phrases")).ok()).toBeTruthy();
});

test("choisir un code ne dit rien des codes des autres guides", async () => {
  const a = await guideWithData();
  await a.ctx.post(`/api/children/${a.child.id}/access`, { data: { code: "ZOE2026" } });
  const b = await guide();
  const own = await (await b.ctx.post("/api/children", { data: { name: "Moi" } })).json();
  const other = await (await b.ctx.post("/api/children", { data: { name: "Autre" } })).json();
  // Le même code qu'un enfant d'un autre guide : accepté, sans rien révéler.
  expect((await b.ctx.post(`/api/children/${own.id}/access`, { data: { code: "ZOE2026" } })).ok()).toBeTruthy();
  // Dans la même famille, deux enfants n'ont pas le même code.
  expect((await b.ctx.post(`/api/children/${other.id}/access`, { data: { code: "ZOE2026" } })).status()).toBe(409);
  // La forme des codes en images est réservée aux codes tirés par le serveur.
  expect((await b.ctx.post(`/api/children/${own.id}/access`, { data: { code: "IMGABCDE" } })).status()).toBe(400);
});

test("un code enfant ne vaut que dans sa famille", async () => {
  const a = await guideWithData();
  const b = await guideWithData();
  const ip = (n) => ({ "CF-Connecting-IP": `192.0.2.${n}` });
  const kid = await pwRequest.newContext({ baseURL: BASE });
  // Sans code de famille, ou avec un code de famille inconnu : refusé, même avec le bon code enfant.
  expect((await kid.post("/api/kid/login", { headers: ip(1), data: { code: a.code } })).status()).toBe(404);
  expect((await kid.post("/api/kid/login", { headers: ip(1), data: { family: "AAAAAAAAAA", code: a.code } })).status()).toBe(404);
  // Le code d'un enfant avec le code d'une autre famille : refusé.
  expect((await kid.post("/api/kid/login", { headers: ip(1), data: { family: b.family, code: a.code } })).status()).toBe(401);
  // Les faux codes sont comptés par famille : 20 erreurs bloquent cette famille, pas les autres.
  for (let i = 0; i < 20; i++) {
    expect((await kid.post("/api/kid/login", { headers: ip(10 + i), data: { family: a.family, code: "FAUX" + (1000 + i) } })).status()).toBe(401);
  }
  expect((await kid.post("/api/kid/login", { headers: ip(40), data: { family: a.family, code: a.code } })).status()).toBe(429);
  const fine = await kid.post("/api/kid/login", { headers: ip(41), data: { family: b.family, code: b.code } });
  expect(fine.ok()).toBeTruthy();
  expect((await fine.json()).name).toBe("Zoé");
});

test("le mot de passe redemandé à un guide connecté a une limite d'essais", async () => {
  const a = await guide();
  for (let i = 0; i < 10; i++) {
    expect((await a.ctx.post("/api/account/recovery", { data: { password: "mauvais-mdp-" + i } })).status()).toBe(403);
  }
  // Au-delà : refusé, même avec le bon mot de passe, et sur les autres actions qui le redemandent.
  expect((await a.ctx.post("/api/account/recovery", { data: { password: PASSWORD } })).status()).toBe(429);
  expect((await a.ctx.delete("/api/account", { data: { password: PASSWORD } })).status()).toBe(429);
  // Un autre guide n'est pas gêné, et un bon mot de passe ne compte pas comme un essai.
  const b = await guide();
  for (let i = 0; i < 12; i++) {
    expect((await b.ctx.post("/api/account/recovery", { data: { password: PASSWORD } })).ok()).toBeTruthy();
  }
});

test("de faux codes de secours envoyés par quelqu'un d'autre ne bloquent pas la récupération du compte", async () => {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  const email = uniqueEmail();
  const { recovery_code } = await (await ctx.post("/api/auth/signup", { data: { email, password: PASSWORD } })).json();
  for (let i = 0; i < 8; i++) {
    const res = await ctx.post("/api/auth/recover", { headers: { "CF-Connecting-IP": `203.0.113.${i + 1}` }, data: { email, code: "AAAA-AAAA-AAAA-AAAA", password: "nouveau-mdp-9" } });
    expect(res.status()).toBe(401);
  }
  const ok = await ctx.post("/api/auth/recover", { headers: { "CF-Connecting-IP": "203.0.113.200" }, data: { email, code: recovery_code, password: "nouveau-mdp-9" } });
  expect(ok.ok()).toBeTruthy();
  // Une même adresse reste limitée à 5 essais.
  const st = [];
  for (let i = 0; i < 6; i++) {
    st.push((await ctx.post("/api/auth/recover", { headers: { "CF-Connecting-IP": "203.0.113.250" }, data: { email, code: "AAAA-AAAA-AAAA-AAAA", password: "nouveau-mdp-9" } })).status());
  }
  expect(st).toEqual([401, 401, 401, 401, 401, 429]);
});

test("les demandes de défi passkey sans compte sont limitées par adresse", async () => {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  const headers = { "CF-Connecting-IP": "198.51.100.7" };
  for (let i = 0; i < 30; i++) expect((await ctx.post("/api/auth/passkey/options", { headers, data: {} })).ok()).toBeTruthy();
  expect((await ctx.post("/api/auth/passkey/options", { headers, data: {} })).status()).toBe(429);
});
