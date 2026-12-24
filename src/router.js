/* API routing: who may call what, and which file answers. */
import { voicesRoute } from "./voices.js";
import { CATALOG_VERSION } from "../public/js/wordlists.js";
import { accountRoute } from "./account.js";
import { adminRoute, isAdmin } from "./admin.js";
import { phrasesRoute, tts } from "./audio.js";
import { currentParent, login, logout, recover, signup } from "./auth.js";
import { childrenRoute } from "./children.js";
import { ownerKey } from "./crypto.js";
import { fail, json } from "./http.js";
import { kidLogin, kidLogout, kidRoute } from "./kid.js";
import { sessionsRoute } from "./missions.js";
import { oauthAuthorize, oauthRegister, oauthToken } from "./oauth.js";
import { passkeyLogin, passkeyLoginOptions } from "./passkeys.js";
import { seedCatalog, wordsRoute } from "./words.js";

/**
 * A request that writes (POST, PUT, PATCH, DELETE) must come from the app itself.
 * On top of the SameSite=Lax cookie and the required JSON: another site can't change anything, even with a form.
 */
export function crossSite(request, url) {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return true;
  const site = request.headers.get("Sec-Fetch-Site");
  return site === "cross-site" || site === "same-site";
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------
export async function route(request, url, env, ctx, viaToken = null) {
  const m = request.method;
  const p = url.pathname.replace(/\/+$/, "");
  const seg = p.split("/").slice(2); // after /api

  // Accounts
  if (p === "/api/auth/signup" && m === "POST") return signup(request, env);
  if (p === "/api/auth/login" && m === "POST") return login(request, env);
  if (p === "/api/auth/logout" && m === "POST") return logout(request, env);
  if (p === "/api/auth/recover" && m === "POST") return recover(request, env);
  if (p === "/api/auth/passkey/options" && m === "POST") return passkeyLoginOptions(request, env);
  if (p === "/api/auth/passkey" && m === "POST") return passkeyLogin(request, env);

  // Child access (separate cookie, rights limited to their own sessions)
  if (p === "/api/kid/login" && m === "POST") return kidLogin(request, env);
  if (p === "/api/kid/logout" && m === "POST") return kidLogout(request, env);
  if (seg[0] === "kid") return kidRoute(request, seg.slice(1), m, env);
  // OAuth: registration of a client and exchange of tokens (called by the assistant, without a cookie).
  if (p === "/api/oauth/register" && m === "POST") return oauthRegister(request, env);
  if (p === "/api/oauth/token" && m === "POST") return oauthToken(request, env);

  // viaToken: call from the MCP server, for the token's guide. It reaches neither the account (password, passkeys, tokens…)
  // nor the recorded voices: an assistant can't take over the account.
  if (viaToken && (seg[0] === "account" || seg[0] === "oauth" || seg[0] === "phrases" || seg[0] === "read-voices" || seg[0] === "kid" || seg[0] === "auth" || seg[0] === "tts" || seg[2] === "audio")) fail(403, "Réservé à l'app");
  const parent = viaToken || await currentParent(request, env);
  if (!parent) fail(401, "Non connecté");
  const db = env.DB;
  const pid = parent.id;

  // Temporary password (account created by the superadmin): nothing else until it is changed.
  if (parent.must_reset && p !== "/api/me" && p !== "/api/account/first-password") fail(403, "Choisis d'abord ton nouveau mot de passe");
  if (p === "/api/me" && m === "GET") {
    // The built-in words are made available to each guide (once per version of the catalog).
    if (!parent.shared_catalog && (parent.catalog_v || 0) < CATALOG_VERSION) await seedCatalog(db, pid);
    // Last visit: a session stays open for 90 days, sign-in alone is not enough.
    // /api/me is called each time the app opens; one write per hour at most.
    if (!parent.last_login_at || Date.now() - parent.last_login_at > 3600000) {
      await db.prepare("UPDATE parents SET last_login_at = ? WHERE id = ?").bind(Date.now(), pid).run();
    }
    // admin_check: helps to check the SUPERADMIN_EMAIL setting without ever revealing its value.
    const adminSet = !!String(env.SUPERADMIN_EMAIL || "").trim();
    return json({ email: parent.email, owner: await ownerKey(pid), has_recovery: !!parent.recovery_hash, recovery_noted: !!parent.recovery_noted, is_admin: isAdmin(env, parent), must_reset: !!parent.must_reset,
      admin_check: !adminSet ? "absent" : isAdmin(env, parent) ? "toi" : "autre" });
  }
  if (seg[0] === "admin") {
    // Never for an AI assistant (token or OAuth): it reads texts written by others (emails, first names) and must not
    // be able to touch other accounts. Administration is only done in the app.
    if (!isAdmin(env, parent) || viaToken) fail(403, "Réservé à l'administrateur");
    return adminRoute(request, seg.slice(1), m, env, parent);
  }
  if (seg[0] === "account") return accountRoute(request, seg.slice(1), m, env, parent);
  // OAuth: "Allow this assistant" screen, with the signed-in account.
  if (p === "/api/oauth/authorize" && (m === "GET" || m === "POST")) return oauthAuthorize(request, url, env, parent);
  if (seg[0] === "phrases") return phrasesRoute(request, seg, m, env, parent);
  if (seg[0] === "read-voices") return voicesRoute(request, seg, m, env, parent);
  if (seg[0] === "children") return childrenRoute(request, seg, m, env, parent);
  if (seg[0] === "words") return wordsRoute(request, seg, m, env, parent);
  if (seg[0] === "sessions") return sessionsRoute(request, seg, m, env, parent);
  // Optional server voice (Google Cloud TTS if a key is set up)
  if (p === "/api/tts" && m === "GET") return tts(request, url, env, ctx, pid);

  fail(404, "Route inconnue");
}
