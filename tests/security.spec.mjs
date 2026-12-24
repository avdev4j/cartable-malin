import { test, expect } from "@playwright/test";
import { signup, uniqueEmail, PASSWORD, trackErrors, acceptDialogs } from "./helpers.mjs";

const BASE = `http://localhost:${process.env.PW_PORT || 8788}`;

test("security headers on the app and the API", async ({ request }) => {
  const page = await request.get("/");
  expect(page.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(page.headers()["x-content-type-options"]).toBe("nosniff");
  const api = await request.get("/api/me");
  expect(api.status()).toBe(401);
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
});

test("the API refuses what is not JSON", async ({ request }) => {
  const res = await request.post("/api/auth/login", { headers: { "Content-Type": "text/plain" }, data: "{}" });
  expect(res.status()).toBe(415);
});

test("too many password attempts: a new device is blocked, not a device already known", async ({ page, playwright }) => {
  const { email } = await signup(page); // signing up makes this device known
  await page.request.post("/api/auth/logout", { data: {} });
  // Someone else, on another device, tries passwords with this email.
  const other = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "CF-Connecting-IP": "192.0.2.10" } });
  for (let i = 0; i < 10; i++) {
    const r = await other.post("/api/auth/login", { data: { email, password: "mauvais-mdp" } });
    expect(r.status()).toBe(401);
  }
  const blocked = await other.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(blocked.status()).toBe(429);
  expect((await blocked.json()).error).toContain("Trop d'essais");
  // The known device still gets in (the device cookie stays after sign-out).
  const ok = await page.request.post("/api/auth/login", { headers: { "CF-Connecting-IP": "192.0.2.11" }, data: { email, password: PASSWORD } });
  expect(ok.status()).toBe(200);
  await other.dispose();
});

test("a known device keeps the limit per address", async ({ page }) => {
  const { email } = await signup(page);
  const headers = { "CF-Connecting-IP": "192.0.2.20" };
  const st = [];
  for (let i = 0; i < 21; i++) st.push((await page.request.post("/api/auth/login", { headers, data: { email, password: "mauvais-mdp" } })).status());
  expect(st.slice(0, 20).every((s) => s === 401)).toBeTruthy();
  expect(st[20]).toBe(429);
});

test("changing the password forgets the other known devices", async ({ playwright }) => {
  const email = uniqueEmail();
  const a = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "CF-Connecting-IP": "192.0.2.30" } });
  const b = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "CF-Connecting-IP": "192.0.2.31" } });
  expect((await a.post("/api/auth/signup", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  expect((await b.post("/api/auth/login", { data: { email, password: PASSWORD } })).ok()).toBeTruthy();
  expect((await a.post("/api/account/password", { data: { password: PASSWORD, new_password: "nouveau-mdp-2" } })).ok()).toBeTruthy();
  // b is no longer known: 10 mistakes are enough to block it; a stays known.
  for (let i = 0; i < 10; i++) expect((await b.post("/api/auth/login", { data: { email, password: "mauvais" + i } })).status()).toBe(401);
  expect((await b.post("/api/auth/login", { data: { email, password: "nouveau-mdp-2" } })).status()).toBe(429);
  expect((await a.post("/api/auth/login", { data: { email, password: "nouveau-mdp-2" } })).status()).toBe(200);
  await a.dispose(); await b.dispose();
});

test("too many wrong child codes: access blocked", async ({ request }) => {
  const g = await request.post("/api/auth/signup", { data: { email: uniqueEmail(), password: PASSWORD } });
  expect(g.ok()).toBeTruthy();
  const child = await (await request.post("/api/children", { data: { name: "Lou" } })).json();
  const { family_code } = await (await request.post(`/api/children/${child.id}/access`, { data: {} })).json();
  // The other tests may already have counted a few mistakes for this address: at most 10 wrong attempts, then blocked.
  // The attempts all go at the same time: none must get through before being counted.
  const statuses = await Promise.all(Array.from({ length: 25 }, (_, i) =>
    request.post("/api/kid/login", { data: { family: family_code, code: "FAUX" + i + "CODE" } }).then((r) => r.status())));
  expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(10);
  expect(statuses).toContain(429);
  expect((await request.post("/api/kid/login", { data: { family: family_code, code: "ENCOREFAUX" } })).status()).toBe(429);
});

test("forgotten password with the recovery code", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await page.click(".auth-tab[data-mode=signup]");
  const email = uniqueEmail();
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", PASSWORD);
  await page.click("#auth-submit");
  const code = (await page.locator(".recovery-code").textContent()).trim();
  expect(code).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
  await page.click("text=J'ai noté mon code");
  await page.click("#logout-btn");

  await page.click("#auth-forgot");
  await page.fill("#auth-email", email);
  await page.fill("#auth-code", "AAAA-BBBB-CCCC-DDDD");
  await page.fill("#auth-password", "nouveau-mdp-1");
  await page.click("#auth-submit");
  await expect(page.locator("#auth-error")).toContainText("incorrect");

  await page.fill("#auth-code", code.toLowerCase().replace(/-/g, " "));
  await page.click("#auth-submit");
  const code2 = (await page.locator(".recovery-code").textContent()).trim();
  expect(code2).not.toBe(code); // the code only works once
  await page.click("text=J'ai noté mon code");
  await expect(page.locator("#screen-dashboard")).toBeVisible();

  await page.click("#logout-btn");
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", "nouveau-mdp-1");
  await page.click("#auth-submit");
  await expect(page.locator("#screen-dashboard")).toBeVisible();
  expect(errors).toEqual([]);
});

test("account: data export then deletion", async ({ page }) => {
  await signup(page);
  await page.request.post("/api/children", { data: { name: "Léo" } });
  const exp = await page.request.get("/api/account/export");
  const data = await exp.json();
  expect(data.children[0].name).toBe("Léo");
  expect(data.words.length).toBeGreaterThan(300); // built-in word set

  acceptDialogs(page);
  await page.goto("/#/account");
  await page.fill("#acc-del-pwd", PASSWORD);
  await page.click("text=Supprimer mon compte >> nth=-1");
  await expect(page.locator("#screen-login")).toBeVisible();
  expect((await page.request.get("/api/me")).status()).toBe(401);
});

test("word limit per account, even with a burst of requests", async ({ page }) => {
  await signup(page);
  // The test server has a limit of 40 words (WORD_LIMIT); online, the limit is 5,000.
  const send = (i) => page.request.post("/api/words", { data: { text: `zorglub${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}` } });
  const res = await Promise.all(Array.from({ length: 60 }, (_, i) => send(i)));
  const created = res.filter((r) => r.status() === 201).length;
  expect(created).toBe(40);
  const refused = res.find((r) => r.status() === 409);
  expect((await refused.json()).error).toContain("limite de 40 mots");
  // A word already in the account is still accepted (it does not create a new one).
  expect((await send(0)).status()).toBe(200);
});

test("limit of answers per account and per day: the child's device keeps the rest", async ({ page, browser }) => {
  await signup(page);
  const kids = [];
  for (const name of ["Léo", "Mia"]) kids.push(await (await page.request.post("/api/children", { data: { name } })).json());
  const [word] = await (await page.request.get("/api/words")).json();
  const mission = async (kid) => (await (await page.request.post("/api/sessions", { data: { child_id: kid.id, name: "Test", word_ids: [word.id], review: false } })).json()).id;
  const [first, second] = [await mission(kids[0]), await mission(kids[1])];
  const send = (id, n) => page.request.post(`/api/sessions/${id}/results`, { data: { list_id: "l", play_id: "p", words: Array.from({ length: n }, () => ({ word_id: word.id, success: true, attempts: 1 })) } });
  // 39 items of 200, then two of 150 at the same time: only one fits in the day's 8,000.
  for (let i = 0; i < 39; i += 13) for (const r of await Promise.all(Array.from({ length: 13 }, () => send(first, 200)))) expect(r.status()).toBe(201);
  const last = await Promise.all([send(first, 150), send(second, 150)]);
  expect(last.map((r) => r.status()).sort()).toEqual([201, 429]);
  expect((await last.find((r) => r.status() === 429).json()).error).toContain("8 000 réponses aujourd'hui");
  expect((await send(second, 50)).status()).toBe(201); // the 50 left still go through
  expect((await send(second, 1)).status()).toBe(429);
  const stats = await Promise.all(kids.map(async (k) => (await (await page.request.get(`/api/children/${k.id}/stats`)).json()).words_played));
  expect(stats[0] + stats[1]).toBe(8000);

  // The child still plays to the end, and their game waits on the device.
  const access = await (await page.request.post(`/api/children/${kids[1].id}/access`, { data: {} })).json();
  const context = await browser.newContext({ extraHTTPHeaders: { "CF-Connecting-IP": "10.0.11.1" } });
  const kidPage = await context.newPage();
  expect((await kidPage.request.post("/api/kid/login", { data: { family: access.family_code, code: access.access_code } })).ok()).toBeTruthy();
  await kidPage.goto("/#/kid");
  await expect(kidPage.locator("#kid-sessions")).toBeVisible();
  const left = await kidPage.evaluate(async (id) => {
    const { kidSend, pending } = await import("/js/offline.js");
    const res = await kidSend("POST", `/api/kid/sessions/${id}/eval`, { level: 4 });
    // The settings still go through.
    const settings = await kidSend("PATCH", "/api/kid/settings", { size: "l" }, null);
    return { res, settings: !!settings, pending: await pending() };
  }, second);
  expect(left).toEqual({ res: { queued: true }, settings: true, pending: 1 });
  await context.close();
});

test("changing the password: the old recovery code and the passkeys no longer work", async ({ page }) => {
  await page.goto("/");
  await page.click(".auth-tab[data-mode=signup]");
  const email = uniqueEmail();
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", PASSWORD);
  await page.click("#auth-submit");
  const before = await page.locator(".recovery-code").textContent();
  await page.click("text=J'ai noté mon code");
  await page.goto("/#/account");
  await page.fill("#acc-pwd-pwd", PASSWORD);
  await page.locator("form", { has: page.locator("#acc-pwd-pwd") }).locator("input[autocomplete=new-password]").fill("nouveau-mdp-1");
  await page.click("text=Changer le mot de passe >> nth=-1");
  const after = await page.locator(".recovery-code").textContent();
  expect(after).not.toBe(before);
  await page.click("text=J'ai noté mon code");
  const recover = (code) => page.request.post("/api/auth/recover", { data: { email, code, password: "nouveau-mdp-2" }, headers: { "CF-Connecting-IP": "192.0.2.77" } });
  expect((await recover(before)).status()).toBe(401);
  expect((await recover(after)).status()).toBe(200);
});

test("recorded voice: kept to play without internet, deleted when another account arrives", async ({ page, context }) => {
  await signup(page);
  const sound = Buffer.from("0123456789");
  await page.request.put("/api/phrases/bravo/audio", { headers: { "Content-Type": "audio/mp4" }, data: sound });
  const url = "/api/phrases/bravo/audio?v=1";
  expect((await page.request.get(url)).headers()["cache-control"]).toBe("private, no-store");
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const read = (range) => page.evaluate(async ([u, r]) => {
    const res = await fetch(u, r ? { headers: { Range: r } } : {}).catch(() => null);
    return res ? [res.status, await res.text(), res.headers.get("Content-Range")] : null;
  }, [url, range]);
  expect((await read())[1]).toBe("0123456789");
  // Cache emptied: the voice comes back from the server, then stays.
  await page.evaluate(() => caches.delete("cm-voices"));
  expect((await read())[1]).toBe("0123456789");
  await context.setOffline(true);
  // Safari asks for pieces: they come from the copy.
  expect(await read("bytes=0-1")).toEqual([206, "01", "bytes 0-1/10"]);
  expect(await read("bytes=4-")).toEqual([206, "456789", "bytes 4-9/10"]);
  await context.setOffline(false);
  // The account closes without « Se déconnecter », then another one signs in on the same device.
  await context.clearCookies();
  await signup(page);
  await page.reload();
  await expect.poll(() => page.evaluate(async () => (await (await caches.open("cm-voices")).keys()).length)).toBe(0);
  expect((await read())[0]).not.toBe(200);
});
