/* OAuth 2.1 et jetons pour le serveur MCP. */
import { checkPassword, clientIp, limitKey, PARENT_COLUMNS, takeAttempt } from "./auth.js";
import { sha256, toHex } from "./crypto.js";
import { body, cleanName, fail, json, log, underQuota } from "./http.js";
import { route } from "./router.js";
import { handleMcp } from "./mcp.js";

/** Jetons d'accès pour un assistant IA (serveur MCP) : 10 par guide au plus. */
const MAX_API_TOKENS = 10;
const API_TOKEN_PREFIX = "cm_";
/** OAuth (connecteur claude.ai…) : jeton d'accès d'une heure, renouvelé avec un jeton de renouvellement de 60 jours. */
const OAUTH_ACCESS_PREFIX = "cmo_";
const OAUTH_REFRESH_PREFIX = "cmr_";
const OAUTH_ACCESS_SECONDS = 3600;
const OAUTH_REFRESH_DAYS = 60;
const OAUTH_CODE_MINUTES = 10;
/** Assistants autorisés par OAuth : au-delà, le plus ancien est retiré (chaque nouvelle connexion en crée un). */
const MAX_OAUTH_GRANTS = 10;

/** Le guide du jeton envoyé, s'il est valide et que le compte n'est pas désactivé. */
async function tokenParent(request, env) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
  if (!m || !(m[1].startsWith(API_TOKEN_PREFIX) || m[1].startsWith(OAUTH_ACCESS_PREFIX)) || m[1].length > 100) return null;
  const row = await env.DB.prepare(
    `SELECT ${PARENT_COLUMNS}, t.id AS token_id, t.last_used_at AS token_used FROM api_tokens t JOIN parents p ON p.id = t.parent_id
     WHERE t.token_hash = ? AND (t.expires_at IS NULL OR t.expires_at > ?) AND p.disabled_at IS NULL`).bind(await sha256(m[1]), Date.now()).first();
  if (!row) return null;
  // Dernière utilisation : une écriture par heure au plus.
  if (!row.token_used || Date.now() - row.token_used > 3600000) {
    await env.DB.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").bind(Date.now(), row.token_id).run();
  }
  const { token_id, token_used, ...parent } = row;
  return parent;
}

export async function mcp(request, url, env, ctx) {
  const parent = await tokenParent(request, env);
  if (!parent) {
    // Le pointeur resource_metadata lance la connexion OAuth chez les clients qui la gèrent (connecteurs claude.ai).
    return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Jeton manquant ou invalide : crée-en un dans Mon compte" } }, 401,
      { "WWW-Authenticate": `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/api/mcp"` });
  }
  // Chaque outil passe par les routes de l'app, avec les mêmes vérifications qu'à l'écran.
  const api = async (method, path, data) => {
    const init = { method, headers: {} };
    if (data !== undefined) { init.body = JSON.stringify(data); init.headers["Content-Type"] = "application/json"; }
    const req = new Request(new URL(path, url.origin), init);
    const res = await route(req, new URL(req.url), env, ctx, parent);
    return res.json();
  };
  return handleMcp(request, { api }, json);
}

/** Jetons d'accès du guide pour un assistant IA. Le jeton n'est montré qu'une fois, à sa création. */
export async function tokensRoute(request, seg, m, env, parent) {
  const db = env.DB;
  if (seg.length === 0 && m === "GET") {
    const { results } = await db.prepare("SELECT id, name, kind, created_at, last_used_at FROM api_tokens WHERE parent_id = ? ORDER BY created_at DESC").bind(parent.id).all();
    return json(results);
  }
  if (seg.length === 0 && m === "POST") {
    const b = await body(request);
    await checkPassword(env, parent.id, b.password);
    await underQuota(db, "SELECT COUNT(*) AS n FROM api_tokens WHERE parent_id = ? AND kind = 'token'", parent.id, MAX_API_TOKENS, "Tu as déjà 10 accès : retires-en un pour en créer un autre");
    const name = typeof b.name === "string" && b.name.trim() ? cleanName(b.name, "Le nom").slice(0, 40) : "Assistant IA";
    const token = API_TOKEN_PREFIX + toHex(crypto.getRandomValues(new Uint8Array(32)));
    const id = crypto.randomUUID();
    const now = Date.now();
    await db.prepare("INSERT INTO api_tokens (id, token_hash, parent_id, name, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, await sha256(token), parent.id, name, now).run();
    log("api_token_created", { guide: parent.id });
    return json({ id, name, kind: "token", created_at: now, last_used_at: null, token }, 201);
  }
  if (seg.length === 1 && m === "DELETE") {
    await db.prepare("DELETE FROM api_tokens WHERE id = ? AND parent_id = ?").bind(seg[0], parent.id).run();
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

// ---------------------------------------------------------------------------
// OAuth 2.1 pour le serveur MCP (connecteurs claude.ai, Claude Desktop…) : code d'autorisation avec PKCE (S256),
// clients publics inscrits tout seuls (RFC 7591). Le guide se connecte dans l'app et accepte, avec son mot de passe,
// sur l'écran « Autoriser un assistant IA » (page /oauth/authorize).
// ---------------------------------------------------------------------------
const MCP_PATH = "/api/mcp";

export function oauthMetadata(url, env) {
  const o = url.origin;
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (url.pathname === "/.well-known/oauth-protected-resource" || url.pathname === "/.well-known/oauth-protected-resource" + MCP_PATH) {
    return json({ resource: o + MCP_PATH, authorization_servers: [o], scopes_supported: ["mcp"], bearer_methods_supported: ["header"], resource_name: "Cartable Malin" }, 200, cors);
  }
  if (url.pathname === "/.well-known/oauth-authorization-server") {
    return json({
      issuer: o,
      authorization_endpoint: o + "/oauth/authorize",
      token_endpoint: o + "/api/oauth/token",
      registration_endpoint: o + "/api/oauth/register",
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["mcp"],
      // Pas de client_id_metadata_document_supported : les clients passent par l'inscription (registration_endpoint),
      // qui ne dépend d'aucun site extérieur.
      authorization_response_iss_parameter_supported: true,
    }, 200, cors);
  }
  return json({ error: "Introuvable" }, 404);
}

/** Erreur OAuth (RFC 6749) : { error, error_description }. */
const oauthError = (error, description, status = 400) => json({ error, error_description: description }, status);

const isLoopback = (u) => u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]");

/** Adresse de retour acceptable pour un client : https, une adresse locale (http://localhost), ou un schéma d'appli. */
function cleanRedirectUri(v) {
  let u;
  try { u = new URL(String(v || "")); } catch (_) { return null; }
  if (String(v).length > 500 || u.hash) return null;
  if (u.protocol === "https:" || isLoopback(u)) return u.href;
  if (["http:", "javascript:", "data:", "file:", "blob:", "about:", "vbscript:"].includes(u.protocol)) return null;
  return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol) ? u.href : null;
}

/** L'adresse demandée est-elle une de celles du client ? Une adresse locale vaut pour tous les ports (RFC 8252). */
function redirectAllowed(uris, asked) {
  const a = cleanRedirectUri(asked);
  if (!a) return false;
  const au = new URL(a);
  return uris.some((r) => {
    if (r === a) return true;
    let ru;
    try { ru = new URL(r); } catch (_) { return false; }
    return isLoopback(ru) && isLoopback(au) && ru.hostname === au.hostname && ru.pathname === au.pathname && ru.search === au.search;
  });
}

/**
 * Nom d'un client, tel que l'écran d'autorisation le montre. N'importe qui peut inscrire un client : le nom ne garde que
 * des lettres, des chiffres, des espaces et des tirets, pour ne pas imiter un domaine (« Claude (claude.ai) »).
 */
const OAUTH_CLIENT_DAYS = 30;
function cleanClientName(v) {
  return String(v || "").normalize("NFC").replace(/[^\p{L}\p{N} '-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "Assistant IA";
}

/** Le client et ses adresses de retour, s'il est inscrit chez nous. */
async function oauthClient(env, clientId) {
  const id = String(clientId || "");
  if (!id || id.length > 100) return null;
  const row = await env.DB.prepare("SELECT client_id, name, redirect_uris FROM oauth_clients WHERE client_id = ?").bind(id).first();
  return row ? { client_id: row.client_id, name: cleanClientName(row.name), redirect_uris: JSON.parse(row.redirect_uris) } : null;
}

/** Inscription d'un client (RFC 7591) : clients publics seulement, avec PKCE. */
export async function oauthRegister(request, env) {
  await takeAttempt(env, await limitKey("oauth-register", clientIp(request)), 30, 60);
  const b = await body(request);
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.slice(0, 5).map(cleanRedirectUri) : [];
  if (!uris.length || uris.some((u) => !u)) return oauthError("invalid_redirect_uri", "Adresse de retour invalide");
  if (b.token_endpoint_auth_method && b.token_endpoint_auth_method !== "none") return oauthError("invalid_client_metadata", "Seuls les clients publics (PKCE) sont acceptés");
  const name = cleanClientName(b.client_name);
  const id = "cmc_" + toHex(crypto.getRandomValues(new Uint8Array(16)));
  const now = Date.now();
  await env.DB.batch([
    // Les clients inscrits depuis plus de 30 jours et qu'aucun guide n'a autorisés sont effacés : la table ne grossit pas sans fin.
    env.DB.prepare("DELETE FROM oauth_clients WHERE created_at < ? AND client_id NOT IN (SELECT client_id FROM api_tokens WHERE client_id IS NOT NULL)")
      .bind(now - OAUTH_CLIENT_DAYS * 86400000),
    env.DB.prepare("INSERT INTO oauth_clients (client_id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)").bind(id, name, JSON.stringify(uris), now),
  ]);
  return json({
    client_id: id, client_id_issued_at: Math.floor(now / 1000), client_name: name, redirect_uris: uris,
    token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
  }, 201);
}

/** Vérifie une demande d'autorisation (paramètres de /oauth/authorize). */
async function oauthRequest(env, origin, q) {
  const client = await oauthClient(env, q.client_id);
  if (!client) fail(400, "Assistant inconnu : relance la connexion depuis ton assistant");
  if (!redirectAllowed(client.redirect_uris, q.redirect_uri)) fail(400, "Adresse de retour refusée pour cet assistant");
  if (q.response_type !== "code") fail(400, "Demande d'autorisation invalide");
  if (q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(String(q.code_challenge || ""))) fail(400, "Demande d'autorisation invalide");
  // resource (RFC 8707) : ce serveur MCP, avec ou sans barre finale.
  if (q.resource && ![origin + MCP_PATH, origin + MCP_PATH + "/", origin, origin + "/"].includes(String(q.resource))) fail(400, "Demande d'autorisation invalide");
  return client;
}

/** Écran d'autorisation : GET dit qui demande, POST donne la réponse du guide (l'adresse où renvoyer le navigateur). Accepter demande le mot de passe. */
export async function oauthAuthorize(request, url, env, parent) {
  const q = request.method === "GET" ? Object.fromEntries(url.searchParams) : await body(request);
  const client = await oauthRequest(env, url.origin, q);
  const back = new URL(q.redirect_uri);
  if (request.method === "GET") {
    // redirect_host : là où part le navigateur après la réponse. C'est la seule chose vérifiée sur l'assistant.
    return json({ client_name: client.name, redirect_host: back.host || back.protocol, redirect_local: isLoopback(back), email: parent.email });
  }
  if (q.state !== undefined) back.searchParams.set("state", String(q.state));
  back.searchParams.set("iss", url.origin);
  if (q.approve !== true) {
    back.searchParams.set("error", "access_denied");
    return json({ redirect: back.href });
  }
  // Le mot de passe est redemandé, comme pour créer un jeton : une session restée ouverte ne suffit pas à donner l'accès.
  await checkPassword(env, parent.id, q.password);
  const code = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_codes WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO oauth_codes (code_hash, client_id, client_name, parent_id, redirect_uri, challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(await sha256(code), client.client_id, client.name, parent.id, String(q.redirect_uri), String(q.code_challenge), now + OAUTH_CODE_MINUTES * 60000),
  ]);
  log("oauth_authorized", { guide: parent.id });
  back.searchParams.set("code", code);
  return json({ redirect: back.href });
}

/** SHA-256 en base64url (PKCE S256). */
async function pkceHash(verifier) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Nouveaux jetons pour un assistant autorisé. */
function oauthTokens() {
  return {
    access: OAUTH_ACCESS_PREFIX + toHex(crypto.getRandomValues(new Uint8Array(32))),
    refresh: OAUTH_REFRESH_PREFIX + toHex(crypto.getRandomValues(new Uint8Array(32))),
  };
}
const tokenReply = (t) => json({ access_token: t.access, token_type: "Bearer", expires_in: OAUTH_ACCESS_SECONDS, refresh_token: t.refresh, scope: "mcp" });

/** Échange d'un code contre des jetons, ou renouvellement (le jeton de renouvellement change à chaque fois ; un ancien qui revient coupe l'accès). */
export async function oauthToken(request, env) {
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  let b;
  if (type === "application/x-www-form-urlencoded") b = Object.fromEntries(new URLSearchParams(await request.text()));
  else if (type === "application/json") b = await body(request);
  else return oauthError("invalid_request", "Format de requête non pris en charge");
  const db = env.DB;
  const now = Date.now();
  if (b.grant_type === "authorization_code") {
    // Le code ne sert qu'une fois : il est effacé en même temps qu'il est lu.
    const code = await db.prepare("DELETE FROM oauth_codes WHERE code_hash = ? RETURNING *").bind(await sha256(String(b.code || ""))).first();
    if (!code || code.expires_at < now) return oauthError("invalid_grant", "Code invalide ou expiré");
    if (code.client_id !== String(b.client_id || "") || code.redirect_uri !== String(b.redirect_uri || "")) return oauthError("invalid_grant", "Code invalide");
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(String(b.code_verifier || "")) || (await pkceHash(b.code_verifier)) !== code.challenge) return oauthError("invalid_grant", "Vérification PKCE échouée");
    const guide = await db.prepare("SELECT id FROM parents WHERE id = ? AND disabled_at IS NULL").bind(code.parent_id).first();
    if (!guide) return oauthError("invalid_grant", "Compte indisponible");
    const t = oauthTokens();
    const { results: grants } = await db.prepare("SELECT id FROM api_tokens WHERE parent_id = ? AND kind = 'oauth' ORDER BY created_at DESC").bind(guide.id).all();
    await db.batch([
      // Au-delà de 10 assistants autorisés, les plus anciens sont retirés.
      ...grants.slice(MAX_OAUTH_GRANTS - 1).map((g) => db.prepare("DELETE FROM api_tokens WHERE id = ?").bind(g.id)),
      db.prepare(`INSERT INTO api_tokens (id, token_hash, parent_id, name, created_at, kind, client_id, expires_at, refresh_hash, refresh_expires_at)
        VALUES (?, ?, ?, ?, ?, 'oauth', ?, ?, ?, ?)`).bind(crypto.randomUUID(), await sha256(t.access), guide.id, code.client_name, now, code.client_id,
        now + OAUTH_ACCESS_SECONDS * 1000, await sha256(t.refresh), now + OAUTH_REFRESH_DAYS * 86400000),
    ]);
    return tokenReply(t);
  }
  if (b.grant_type === "refresh_token") {
    const given = await sha256(String(b.refresh_token || ""));
    const row = await db.prepare(
      `SELECT t.id, t.client_id, t.refresh_expires_at FROM api_tokens t JOIN parents p ON p.id = t.parent_id
       WHERE t.refresh_hash = ? AND t.kind = 'oauth' AND p.disabled_at IS NULL`).bind(given).first();
    if (!row) {
      // Un jeton déjà remplacé qui revient : il a été copié (par quelqu'un d'autre, ou c'est l'assistant qui s'est fait
      // doubler). On ne sait pas lequel des deux est le bon : l'accès est retiré, le guide autorisera de nouveau.
      const reused = await db.prepare("DELETE FROM api_tokens WHERE prev_refresh_hash = ? AND kind = 'oauth' RETURNING parent_id").bind(given).first();
      if (reused) log("oauth_refresh_reused", { guide: reused.parent_id });
      return oauthError("invalid_grant", "Jeton de renouvellement invalide ou expiré");
    }
    if (row.refresh_expires_at < now || String(b.client_id || "") !== row.client_id) return oauthError("invalid_grant", "Jeton de renouvellement invalide ou expiré");
    const t = oauthTokens();
    // « AND refresh_hash = ? » : deux renouvellements envoyés en même temps avec le même jeton ne passent pas tous les deux.
    const done = await db.prepare("UPDATE api_tokens SET token_hash = ?, expires_at = ?, refresh_hash = ?, refresh_expires_at = ?, prev_refresh_hash = ? WHERE id = ? AND refresh_hash = ?")
      .bind(await sha256(t.access), now + OAUTH_ACCESS_SECONDS * 1000, await sha256(t.refresh), now + OAUTH_REFRESH_DAYS * 86400000, given, row.id, given).run();
    if (!done.meta.changes) return oauthError("invalid_grant", "Jeton de renouvellement invalide ou expiré");
    return tokenReply(t);
  }
  return oauthError("unsupported_grant_type", "Type de demande non pris en charge");
}
