import { test, expect } from "@playwright/test";
import { signup, trackErrors, acceptDialogs, PASSWORD } from "./helpers.mjs";

/** Appel JSON-RPC au serveur MCP avec un jeton. */
async function rpc(request, token, method, params = {}, id = 1) {
  const res = await request.post("/api/mcp", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    data: { jsonrpc: "2.0", id, method, params },
  });
  return { status: res.status(), body: res.status() === 202 ? null : await res.json() };
}
/** Appel d'un outil : le texte de la réponse, lu comme du JSON quand c'en est. */
async function tool(request, token, name, args = {}) {
  const { body } = await rpc(request, token, "tools/call", { name, arguments: args });
  const text = body.result.content[0].text;
  let data = text;
  try { data = JSON.parse(text); } catch (_) { /* message d'erreur */ }
  return { data, isError: !!body.result.isError };
}
async function newToken(page, name = "Claude") {
  const res = await page.request.post("/api/account/tokens", { data: { name, password: PASSWORD } });
  expect(res.status()).toBe(201);
  return (await res.json()).token;
}

test("mcp : sans jeton valide, rien n'est accessible", async ({ page, request }) => {
  await signup(page);
  expect((await rpc(request, null, "tools/list")).status).toBe(401);
  expect((await rpc(request, "cm_" + "0".repeat(64), "tools/list")).status).toBe(401);
  // Le cookie de session ne suffit pas : le serveur MCP ne lit que le jeton.
  expect((await page.request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "tools/list" } })).status()).toBe(401);
  // Créer un jeton demande le mot de passe.
  expect((await page.request.post("/api/account/tokens", { data: { password: "mauvais" } })).status()).toBe(403);
});

test("mcp : un assistant crée un enfant et une mission, puis suit ses progrès", async ({ page, request }) => {
  await signup(page);
  const token = await newToken(page);

  const init = await rpc(request, token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  expect(init.body.result.protocolVersion).toBe("2025-06-18");
  expect(init.body.result.serverInfo.name).toBe("cartable-malin");
  const note = await request.post("/api/mcp", { headers: { Authorization: `Bearer ${token}` }, data: { jsonrpc: "2.0", method: "notifications/initialized" } });
  expect(note.status()).toBe(202);

  const discover = await rpc(request, token, "server/discover", { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } });
  expect(discover.body.result.resultType).toBe("complete");
  expect(discover.body.result.supportedVersions).toContain("2026-07-28");
  expect((await rpc(request, token, "tools/list", { _meta: { "io.modelcontextprotocol/protocolVersion": "1999-01-01" } })).body.error.code).toBe(-32022);

  const { body } = await rpc(request, token, "tools/list");
  const names = body.result.tools.map((t) => t.name);
  expect(names).toContain("create_mission");
  expect(names).not.toContain("admin_stats"); // aucun outil d'administration par un assistant

  const child = (await tool(request, token, "create_child", { name: "Léo" })).data;
  expect(child.name).toBe("Léo");

  // Mots par texte : « la mangouste » n'existe pas encore, il est ajouté au compte.
  const mission = (await tool(request, token, "create_mission", { child_id: "léo", name: "Dictée", words: ["le chat", "la mangouste"], level: "help" })).data;
  expect(mission.child_id).toBe(child.id);
  expect(mission.word_ids).toHaveLength(2);
  expect((await tool(request, token, "list_words", { query: "mangouste" })).data.total).toBe(1);

  // Une mission ne mélange pas les langues : l'erreur de l'app revient à l'assistant.
  const mixed = await tool(request, token, "create_mission", { child_id: child.id, word_ids: [mission.word_ids[0]], words: ["dog"], lang: "en" });
  expect(mixed.isError).toBe(true);

  const edited = (await tool(request, token, "update_mission", { mission_id: mission.id, mode: "continuous" })).data;
  expect(edited.mode).toBe("continuous");
  expect(edited.name).toBe("Dictée");
  expect(edited.word_ids).toEqual(mission.word_ids);

  const mult = (await tool(request, token, "create_mission", { child_id: child.id, kind: "mult", tables: [3], count: 5 })).data;
  expect(mult.config.tables).toEqual([3]);

  // L'enfant joue la mission (avec le cookie du guide), l'assistant lit l'historique.
  const play = await page.request.get(`/api/sessions/${mission.id}`);
  const words = (await play.json()).lists[0].words;
  const res = await page.request.post(`/api/sessions/${mission.id}/results`, {
    data: { play_id: "p1", list_id: "part-1", list_name: "Dictée", words: words.map((w) => ({ word_id: w.id, success: true, attempts: 1, answer: w.text })) },
  });
  expect(res.ok()).toBeTruthy();
  const history = (await tool(request, token, "get_child_history", { child_id: child.id })).data;
  expect(history[0].mission).toBe("Dictée");
  const progress = (await tool(request, token, "get_child_progress", { child_id: "Léo" })).data;
  expect(progress.words_played).toBe(2);

  const kids = (await tool(request, token, "update_child", { child_id: child.id, settings: { font: "opendyslexic" } })).data;
  expect(kids.settings.font).toBe("opendyslexic");
  expect(kids.settings.syllables).toBe(true); // les autres réglages ne bougent pas
});

test("mcp : le jeton n'atteint pas les réglages du compte, et se retire", async ({ page, request }) => {
  await signup(page);
  const token = await newToken(page);
  // Les routes de l'app ne lisent pas le jeton : il ne remplace pas une connexion.
  expect((await request.get("/api/account/export", { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(401);
  expect((await request.get("/api/account/tokens", { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(401);
  // Un autre site ne peut pas l'appeler depuis un navigateur.
  const cross = await request.post("/api/mcp", { headers: { Authorization: `Bearer ${token}`, Origin: "https://exemple.net" }, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
  expect(cross.status()).toBe(403);

  const list = await (await page.request.get("/api/account/tokens")).json();
  expect(list).toHaveLength(1);
  expect(list[0].token).toBeUndefined(); // jamais renvoyé après sa création
  await tool(request, token, "get_account");
  expect((await (await page.request.get("/api/account/tokens")).json())[0].last_used_at).toBeTruthy();
  await page.request.delete(`/api/account/tokens/${list[0].id}`);
  expect((await rpc(request, token, "tools/list")).status).toBe(401);
});

test("mcp : pas d'outils d'administration, même pour le superadmin", async ({ page, request }) => {
  const res = await page.request.post("/api/auth/signup", { data: { email: "admin-test@example.com", password: PASSWORD } });
  if (res.status() === 409) await page.request.post("/api/auth/login", { data: { email: "admin-test@example.com", password: PASSWORD } });
  const token = await newToken(page);
  const names = (await rpc(request, token, "tools/list")).body.result.tools.map((t) => t.name);
  expect(names).toContain("list_children");
  expect(names.filter((n) => n.startsWith("admin_"))).toEqual([]);
  expect((await rpc(request, token, "tools/call", { name: "admin_list_guides", arguments: {} })).body.error).toBeTruthy();
  // Dans l'app, le superadmin garde son onglet Admin.
  expect((await page.request.get("/api/admin/stats")).status()).toBe(200);
});

test("mcp : la carte Assistant IA de Mon compte crée et retire un accès", async ({ page }) => {
  const errors = trackErrors(page);
  acceptDialogs(page);
  await signup(page);
  await page.goto("/#/account");
  const card = page.locator("#assistant-card");
  await expect(card.getByText("/api/mcp")).toBeVisible();
  await card.getByPlaceholder("Nom (ex. Claude sur l'ordinateur)").fill("Claude");
  await card.getByPlaceholder("Mot de passe actuel").fill(PASSWORD);
  await card.getByRole("button", { name: "Créer un accès" }).click();
  await expect(page.locator(".token-code")).toHaveText(/^cm_[0-9a-f]{64}$/);
  await expect(page.locator(".token-command")).toContainText("claude mcp add");
  await page.getByRole("button", { name: "C'est noté", exact: true }).click();
  await expect(card.locator(".row-title")).toHaveText("Claude");
  await card.getByRole("button", { name: "Retirer" }).click();
  await expect(card.locator(".row-title")).toHaveCount(0);
  expect(errors).toEqual([]);
});
