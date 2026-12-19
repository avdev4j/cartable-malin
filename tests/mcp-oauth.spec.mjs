import { test, expect } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { signup, trackErrors, PASSWORD } from "./helpers.mjs";

const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const pkce = () => { const verifier = b64url(randomBytes(32)); return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) }; };
const CALLBACK = "http://localhost:9999/callback";

async function register(request, redirect = "http://localhost/callback") {
  const res = await request.post("/api/oauth/register", { data: { client_name: "Claude test", redirect_uris: [redirect] } });
  expect(res.status()).toBe(201);
  return (await res.json()).client_id;
}
const authorizeUrl = (clientId, challenge, extra = {}) => "/oauth/authorize?" + new URLSearchParams({
  response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", state: "etat42", ...extra,
});
const tokenCall = (request, form) => request.post("/api/oauth/token", { form });
const mcpList = (request, token) => request.post("/api/mcp", { headers: { Authorization: `Bearer ${token}` }, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });

/** Le guide accepte (ou refuse) sur l'écran d'autorisation ; renvoie l'adresse de retour reçue par l'assistant. */
async function consent(page, url, button = "Autoriser") {
  let back = null;
  await page.route("http://localhost:9999/**", (r) => { back = new URL(r.request().url()); return r.fulfill({ body: "ok" }); });
  await page.goto(url);
  await expect(page.locator("#oauth-body")).toContainText("Claude test");
  // L'adresse de retour est mise en avant : c'est la seule chose vérifiée sur l'assistant.
  await expect(page.locator("#oauth-body .oauth-host")).toHaveText("localhost:9999");
  if (button === "Autoriser") await page.locator("#oauth-body input[type=password]").fill(PASSWORD);
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect.poll(() => back).not.toBeNull();
  return back;
}

test("oauth : découverte depuis le serveur MCP", async ({ request, baseURL }) => {
  const res = await request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
  expect(res.status()).toBe(401);
  const header = res.headers()["www-authenticate"];
  const meta = header.match(/resource_metadata="([^"]+)"/)[1];
  const pr = await (await request.get(meta)).json();
  expect(pr.resource).toBe(baseURL + "/api/mcp");
  const as = await (await request.get(pr.authorization_servers[0] + "/.well-known/oauth-authorization-server")).json();
  expect(as.code_challenge_methods_supported).toEqual(["S256"]);
  expect(as.registration_endpoint).toBe(baseURL + "/api/oauth/register");
  expect(as.authorization_endpoint).toBe(baseURL + "/oauth/authorize");
  // Une adresse de retour dangereuse est refusée à l'inscription.
  expect((await request.post("/api/oauth/register", { data: { redirect_uris: ["javascript:alert(1)"] } })).status()).toBe(400);
  expect((await request.post("/api/oauth/register", { data: { redirect_uris: ["http://exemple.net/cb"] } })).status()).toBe(400);
});

test("oauth : le guide autorise, l'assistant reçoit ses jetons et les renouvelle", async ({ page, request, baseURL }) => {
  const errors = trackErrors(page);
  await signup(page);
  const clientId = await register(request);
  const { verifier, challenge } = pkce();

  // Adresse locale : un autre port que celui inscrit est accepté (RFC 8252).
  const back = await consent(page, authorizeUrl(clientId, challenge, { resource: baseURL + "/api/mcp" }));
  expect(back.searchParams.get("state")).toBe("etat42");
  expect(back.searchParams.get("iss")).toBe(baseURL);
  const code = back.searchParams.get("code");
  expect(code).toBeTruthy();

  // Mauvais vérificateur PKCE : refusé, et le code est perdu.
  const bad = await tokenCall(request, { grant_type: "authorization_code", code, client_id: clientId, redirect_uri: CALLBACK, code_verifier: pkce().verifier });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error).toBe("invalid_grant");

  const back2 = await consent(page, authorizeUrl(clientId, challenge));
  const code2 = back2.searchParams.get("code");
  const res = await tokenCall(request, { grant_type: "authorization_code", code: code2, client_id: clientId, redirect_uri: CALLBACK, code_verifier: verifier });
  expect(res.status()).toBe(200);
  const tokens = await res.json();
  expect(tokens.token_type).toBe("Bearer");
  expect(tokens.expires_in).toBe(3600);
  expect((await mcpList(request, tokens.access_token)).status()).toBe(200);
  // Un code ne sert qu'une fois.
  expect((await tokenCall(request, { grant_type: "authorization_code", code: code2, client_id: clientId, redirect_uri: CALLBACK, code_verifier: verifier })).status()).toBe(400);

  // Renouvellement : de nouveaux jetons, les anciens ne marchent plus.
  const fresh = await (await tokenCall(request, { grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: clientId })).json();
  expect(fresh.access_token).not.toBe(tokens.access_token);
  expect((await mcpList(request, tokens.access_token)).status()).toBe(401);
  expect((await mcpList(request, fresh.access_token)).status()).toBe(200);

  // L'accès figure dans Mon compte, et se retire.
  const list = await (await page.request.get("/api/account/tokens")).json();
  const grant = list.find((k) => k.kind === "oauth");
  expect(grant.name).toBe("Claude test");
  await page.goto("/#/account");
  await expect(page.locator("#assistant-card .row-title")).toHaveText("Claude test");
  await page.request.delete(`/api/account/tokens/${grant.id}`);
  expect((await mcpList(request, fresh.access_token)).status()).toBe(401);
  expect((await tokenCall(request, { grant_type: "refresh_token", refresh_token: fresh.refresh_token })).status()).toBe(400);
  expect(errors).toEqual([]);
});

test("oauth : refuser renvoie access_denied, et une adresse de retour inconnue est bloquée", async ({ page, request }) => {
  await signup(page);
  const clientId = await register(request);
  const { challenge } = pkce();
  const back = await consent(page, authorizeUrl(clientId, challenge), "Refuser");
  expect(back.searchParams.get("error")).toBe("access_denied");
  expect(back.searchParams.get("code")).toBeNull();

  await page.goto(authorizeUrl(clientId, challenge, { redirect_uri: "https://exemple.net/vol" }));
  await expect(page.locator("#oauth-body .form-error")).toHaveText("Adresse de retour refusée pour cet assistant");
  await expect(page.getByRole("button", { name: "Autoriser", exact: true })).toHaveCount(0);
});

test("oauth : sans connexion, l'écran de connexion vient d'abord", async ({ page, request }) => {
  const clientId = await register(request);
  await page.goto(authorizeUrl(clientId, pkce().challenge));
  await expect(page.locator("#screen-login")).toBeVisible();
});

test("oauth : accepter demande le mot de passe, et le nom du client ne peut pas imiter un domaine", async ({ page, request }) => {
  await signup(page);
  const res = await request.post("/api/oauth/register", { data: { client_name: "Claude (claude.ai) <b>", redirect_uris: [CALLBACK] } });
  const client = await res.json();
  expect(client.client_name).toBe("Claude claude ai b");
  // Un client_id en https:// (document à aller chercher ailleurs) n'est pas accepté.
  const q = { response_type: "code", client_id: client.client_id, redirect_uri: CALLBACK, code_challenge: pkce().challenge, code_challenge_method: "S256" };
  expect((await page.request.get("/api/oauth/authorize?" + new URLSearchParams({ ...q, client_id: "https://exemple.net/client.json" }))).status()).toBe(400);
  // Sans mot de passe, ou avec un faux : pas de code.
  expect((await page.request.post("/api/oauth/authorize", { data: { ...q, approve: true } })).status()).toBe(403);
  expect((await page.request.post("/api/oauth/authorize", { data: { ...q, approve: true, password: "pas-le-bon" } })).status()).toBe(403);
  const ok = await page.request.post("/api/oauth/authorize", { data: { ...q, approve: true, password: PASSWORD } });
  expect(new URL((await ok.json()).redirect).searchParams.get("code")).toBeTruthy();
});

test("oauth : changer le mot de passe retire les assistants, et le superadmin n'a pas d'outils d'administration", async ({ page, request }) => {
  const signupRes = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
  if (signupRes.status() === 409) await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
  const clientId = await register(request, CALLBACK);
  const { verifier, challenge } = pkce();
  const q = { response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256" };
  const back = new URL((await (await page.request.post("/api/oauth/authorize", { data: { ...q, approve: true, password: PASSWORD } })).json()).redirect);
  const tokens = await (await tokenCall(request, { grant_type: "authorization_code", code: back.searchParams.get("code"), client_id: clientId, redirect_uri: CALLBACK, code_verifier: verifier })).json();
  const list = await (await mcpList(request, tokens.access_token)).json();
  const names = list.result.tools.map((t) => t.name);
  expect(names).toContain("list_children");
  expect(names).not.toContain("admin_list_guides");
  const call = await request.post("/api/mcp", { headers: { Authorization: `Bearer ${tokens.access_token}` },
    data: { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "admin_stats", arguments: {} } } });
  expect((await call.json()).error).toBeTruthy();

  // Changement de mot de passe (remis ensuite, pour les autres tests du superadmin) : l'accès de l'assistant est retiré.
  expect((await page.request.post("/api/account/password", { data: { password: PASSWORD, new_password: PASSWORD + "2" } })).status()).toBe(200);
  expect((await mcpList(request, tokens.access_token)).status()).toBe(401);
  expect((await tokenCall(request, { grant_type: "refresh_token", refresh_token: tokens.refresh_token })).status()).toBe(400);
  expect((await page.request.post("/api/account/password", { data: { password: PASSWORD + "2", new_password: PASSWORD } })).status()).toBe(200);
});

test("oauth : un jeton de renouvellement déjà remplacé qui revient coupe l'accès", async ({ page, request }) => {
  await signup(page);
  const clientId = await register(request, CALLBACK);
  const { verifier, challenge } = pkce();
  const q = { response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256" };
  const back = new URL((await (await page.request.post("/api/oauth/authorize", { data: { ...q, approve: true, password: PASSWORD } })).json()).redirect);
  const first = await (await tokenCall(request, { grant_type: "authorization_code", code: back.searchParams.get("code"), client_id: clientId, redirect_uri: CALLBACK, code_verifier: verifier })).json();
  // Sans client_id, ou avec celui d'un autre client : refusé, et l'accès reste.
  expect((await tokenCall(request, { grant_type: "refresh_token", refresh_token: first.refresh_token })).status()).toBe(400);
  expect((await tokenCall(request, { grant_type: "refresh_token", refresh_token: first.refresh_token, client_id: await register(request) })).status()).toBe(400);
  const second = await (await tokenCall(request, { grant_type: "refresh_token", refresh_token: first.refresh_token, client_id: clientId })).json();
  expect((await mcpList(request, second.access_token)).status()).toBe(200);
  // L'ancien jeton revient (il a été copié) : tout l'accès est retiré, les nouveaux jetons aussi.
  expect((await tokenCall(request, { grant_type: "refresh_token", refresh_token: first.refresh_token, client_id: clientId })).status()).toBe(400);
  expect((await mcpList(request, second.access_token)).status()).toBe(401);
  expect((await tokenCall(request, { grant_type: "refresh_token", refresh_token: second.refresh_token, client_id: clientId })).status()).toBe(400);
  expect((await (await page.request.get("/api/account/tokens")).json()).filter((k) => k.kind === "oauth")).toEqual([]);
});
