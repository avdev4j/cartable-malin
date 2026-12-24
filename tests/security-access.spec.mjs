// Attack tests: a guide sees nothing of another guide, a child only sees their own missions,
// requests from another site are refused, sessions are cut when the password changes.
import { expect, request as pwRequest } from "@playwright/test";
import { test, uniqueEmail, PASSWORD } from "./helpers.mjs";

const BASE = `http://localhost:${process.env.PW_PORT || 8788}`;

async function guide() {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  const email = uniqueEmail();
  const res = await ctx.post("/api/auth/signup", { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { ctx, email };
}

/** A guide with a child, a recorded word (with a voice) and a mission. */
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

test("a guide can neither read nor change another guide's data", async () => {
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
  // Their lists contain nothing from the other guide.
  expect((await (await b.ctx.get("/api/children")).json()).length).toBe(0);
  expect((await (await b.ctx.get("/api/sessions")).json()).length).toBe(0);
  const words = await (await b.ctx.get("/api/words")).json();
  expect(words.some((w) => w.id === a.word.id)).toBe(false);
  // A mission can't target another guide's child or words.
  const own = await (await b.ctx.post("/api/children", { data: { name: "Moi" } })).json();
  expect((await b.ctx.post("/api/sessions", { data: { child_id: a.child.id, word_ids: [words[0].id] } })).status()).toBe(400);
  expect((await b.ctx.post("/api/sessions", { data: { child_id: own.id, word_ids: [a.word.id] } })).status()).toBe(400);
  // Bulk tagging ignores other people's words.
  const tag = await (await b.ctx.post("/api/words/tags", { data: { ids: [a.word.id], add: "pirate" } })).json();
  expect(tag.count).toBe(0);
  // And nothing has moved for the first guide.
  expect((await (await a.ctx.get(`/api/sessions/${a.mission.id}`)).json()).name).toBe("Secrète");
});

test("a signed-in child only sees their missions, and not the guide's area", async () => {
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
  // Removing the access cuts off the child's device.
  await a.ctx.delete(`/api/children/${a.child.id}/access`);
  expect((await kid.get("/api/kid/me")).status()).toBe(401);
});

test("a request sent from another site is refused", async () => {
  const a = await guideWithData();
  const res = await a.ctx.delete(`/api/children/${a.child.id}`, { headers: { Origin: "https://pirate.example" } });
  expect(res.status()).toBe(403);
  const login = await a.ctx.post("/api/auth/login", { headers: { Origin: "https://pirate.example" }, data: { email: a.email, password: PASSWORD } });
  expect(login.status()).toBe(403);
  // Same origin: accepted.
  expect((await a.ctx.patch(`/api/children/${a.child.id}`, { headers: { Origin: BASE }, data: { name: "Zoé" } })).ok()).toBeTruthy();
});

test("changing the password signs out the other devices", async () => {
  const a = await guide();
  const other = await pwRequest.newContext({ baseURL: BASE });
  expect((await other.post("/api/auth/login", { data: { email: a.email, password: PASSWORD } })).ok()).toBeTruthy();
  expect((await other.get("/api/me")).ok()).toBeTruthy();
  const res = await a.ctx.post("/api/account/password", { data: { password: PASSWORD, new_password: "nouveau-mdp-2" } });
  expect(res.ok()).toBeTruthy();
  expect((await other.get("/api/me")).status()).toBe(401);
  expect((await a.ctx.get("/api/me")).ok()).toBeTruthy(); // the device that changed the password stays signed in
});

test("recordings can't be used as a web page", async () => {
  const a = await guideWithData();
  const bad = await a.ctx.put(`/api/words/${a.word.id}/audio`, { headers: { "Content-Type": "audio/<script>" }, data: Buffer.from("x") });
  expect(bad.status()).toBe(400);
  const res = await a.ctx.get(`/api/words/${a.word.id}/audio`);
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["content-security-policy"]).toContain("sandbox");
});

test("a recording of more than 1 MB is refused", async () => {
  const a = await guide();
  const res = await a.ctx.put("/api/phrases/bravo/audio", { headers: { "Content-Type": "audio/mp4" }, data: Buffer.alloc(1024 * 1024 + 1) });
  expect(res.status()).toBe(413);
  expect((await a.ctx.get("/api/phrases")).ok()).toBeTruthy();
});

test("choosing a code says nothing about other guides' codes", async () => {
  const a = await guideWithData();
  await a.ctx.post(`/api/children/${a.child.id}/access`, { data: { code: "ZOE2026" } });
  const b = await guide();
  const own = await (await b.ctx.post("/api/children", { data: { name: "Moi" } })).json();
  const other = await (await b.ctx.post("/api/children", { data: { name: "Autre" } })).json();
  // The same code as a child of another guide: accepted, without revealing anything.
  expect((await b.ctx.post(`/api/children/${own.id}/access`, { data: { code: "ZOE2026" } })).ok()).toBeTruthy();
  // Within a family, two children don't have the same code.
  expect((await b.ctx.post(`/api/children/${other.id}/access`, { data: { code: "ZOE2026" } })).status()).toBe(409);
  // The form of the picture codes is reserved for codes drawn by the server.
  expect((await b.ctx.post(`/api/children/${own.id}/access`, { data: { code: "IMGABCDE" } })).status()).toBe(400);
});

test("a child's code is only valid within their family", async () => {
  const a = await guideWithData();
  const b = await guideWithData();
  const ip = (n) => ({ "CF-Connecting-IP": `192.0.2.${n}` });
  const kid = await pwRequest.newContext({ baseURL: BASE });
  // Without a family code, or with an unknown family code: refused, even with the right child's code.
  expect((await kid.post("/api/kid/login", { headers: ip(1), data: { code: a.code } })).status()).toBe(404);
  expect((await kid.post("/api/kid/login", { headers: ip(1), data: { family: "AAAAAAAAAA", code: a.code } })).status()).toBe(404);
  // A child's code with another family's code: refused.
  expect((await kid.post("/api/kid/login", { headers: ip(1), data: { family: b.family, code: a.code } })).status()).toBe(401);
  // Wrong codes are counted per family: 20 mistakes block this family, not the others.
  for (let i = 0; i < 20; i++) {
    expect((await kid.post("/api/kid/login", { headers: ip(10 + i), data: { family: a.family, code: "FAUX" + (1000 + i) } })).status()).toBe(401);
  }
  expect((await kid.post("/api/kid/login", { headers: ip(40), data: { family: a.family, code: a.code } })).status()).toBe(429);
  const fine = await kid.post("/api/kid/login", { headers: ip(41), data: { family: b.family, code: b.code } });
  expect(fine.ok()).toBeTruthy();
  expect((await fine.json()).name).toBe("Zoé");
});

test("the password asked again to a signed-in guide has an attempt limit", async () => {
  const a = await guide();
  for (let i = 0; i < 10; i++) {
    expect((await a.ctx.post("/api/account/recovery", { data: { password: "mauvais-mdp-" + i } })).status()).toBe(403);
  }
  // Beyond that: refused, even with the right password, and on the other actions that ask for it again.
  expect((await a.ctx.post("/api/account/recovery", { data: { password: PASSWORD } })).status()).toBe(429);
  expect((await a.ctx.delete("/api/account", { data: { password: PASSWORD } })).status()).toBe(429);
  // Another guide is not affected, and a right password does not count as an attempt.
  const b = await guide();
  for (let i = 0; i < 12; i++) {
    expect((await b.ctx.post("/api/account/recovery", { data: { password: PASSWORD } })).ok()).toBeTruthy();
  }
});

test("wrong recovery codes sent by someone else don't block the recovery of the account", async () => {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  const email = uniqueEmail();
  const { recovery_code } = await (await ctx.post("/api/auth/signup", { data: { email, password: PASSWORD } })).json();
  for (let i = 0; i < 8; i++) {
    const res = await ctx.post("/api/auth/recover", { headers: { "CF-Connecting-IP": `203.0.113.${i + 1}` }, data: { email, code: "AAAA-AAAA-AAAA-AAAA", password: "nouveau-mdp-9" } });
    expect(res.status()).toBe(401);
  }
  const ok = await ctx.post("/api/auth/recover", { headers: { "CF-Connecting-IP": "203.0.113.200" }, data: { email, code: recovery_code, password: "nouveau-mdp-9" } });
  expect(ok.ok()).toBeTruthy();
  // A single address stays limited to 5 attempts.
  const st = [];
  for (let i = 0; i < 6; i++) {
    st.push((await ctx.post("/api/auth/recover", { headers: { "CF-Connecting-IP": "203.0.113.250" }, data: { email, code: "AAAA-AAAA-AAAA-AAAA", password: "nouveau-mdp-9" } })).status());
  }
  expect(st).toEqual([401, 401, 401, 401, 401, 429]);
});

test("passkey challenge requests without an account are limited per address", async () => {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  const headers = { "CF-Connecting-IP": "198.51.100.7" };
  for (let i = 0; i < 30; i++) expect((await ctx.post("/api/auth/passkey/options", { headers, data: {} })).ok()).toBeTruthy();
  expect((await ctx.post("/api/auth/passkey/options", { headers, data: {} })).status()).toBe(429);
});
