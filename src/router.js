/* Routage de l'API : qui a le droit d'appeler quoi, et quel fichier répond. */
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
 * Une requête qui écrit (POST, PUT, PATCH, DELETE) doit venir de l'app elle-même.
 * En plus du cookie SameSite=Lax et du JSON obligatoire : un autre site ne peut rien changer, même par un formulaire.
 */
export function crossSite(request, url) {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return true;
  const site = request.headers.get("Sec-Fetch-Site");
  return site === "cross-site" || site === "same-site";
}

// ---------------------------------------------------------------------------
// Routage
// ---------------------------------------------------------------------------
export async function route(request, url, env, ctx, viaToken = null) {
  const m = request.method;
  const p = url.pathname.replace(/\/+$/, "");
  const seg = p.split("/").slice(2); // après /api

  // Comptes
  if (p === "/api/auth/signup" && m === "POST") return signup(request, env);
  if (p === "/api/auth/login" && m === "POST") return login(request, env);
  if (p === "/api/auth/logout" && m === "POST") return logout(request, env);
  if (p === "/api/auth/recover" && m === "POST") return recover(request, env);
  if (p === "/api/auth/passkey/options" && m === "POST") return passkeyLoginOptions(request, env);
  if (p === "/api/auth/passkey" && m === "POST") return passkeyLogin(request, env);

  // Accès enfant (cookie séparé, droits limités à ses propres sessions)
  if (p === "/api/kid/login" && m === "POST") return kidLogin(request, env);
  if (p === "/api/kid/logout" && m === "POST") return kidLogout(request, env);
  if (seg[0] === "kid") return kidRoute(request, seg.slice(1), m, env);
  // OAuth : inscription d'un client et échange de jetons (appelés par l'assistant, sans cookie).
  if (p === "/api/oauth/register" && m === "POST") return oauthRegister(request, env);
  if (p === "/api/oauth/token" && m === "POST") return oauthToken(request, env);

  // viaToken : appel du serveur MCP, pour le guide du jeton. Il n'atteint ni le compte (mot de passe, passkeys, jetons…)
  // ni les voix enregistrées : un assistant ne peut pas prendre la main sur le compte.
  if (viaToken && (seg[0] === "account" || seg[0] === "oauth" || seg[0] === "phrases" || seg[0] === "read-voices" || seg[0] === "kid" || seg[0] === "auth" || seg[0] === "tts" || seg[2] === "audio")) fail(403, "Réservé à l'app");
  const parent = viaToken || await currentParent(request, env);
  if (!parent) fail(401, "Non connecté");
  const db = env.DB;
  const pid = parent.id;

  // Mot de passe provisoire (compte créé par le superadmin) : rien d'autre tant qu'il n'est pas changé.
  if (parent.must_reset && p !== "/api/me" && p !== "/api/account/first-password") fail(403, "Choisis d'abord ton nouveau mot de passe");
  if (p === "/api/me" && m === "GET") {
    // Les mots intégrés sont mis à disposition de chaque parent (une fois par version du catalogue).
    if (!parent.shared_catalog && (parent.catalog_v || 0) < CATALOG_VERSION) await seedCatalog(db, pid);
    // Dernière visite : une session reste ouverte 90 jours, la connexion seule ne suffit pas.
    // /api/me est appelé à chaque ouverture de l'app ; une écriture par heure au plus.
    if (!parent.last_login_at || Date.now() - parent.last_login_at > 3600000) {
      await db.prepare("UPDATE parents SET last_login_at = ? WHERE id = ?").bind(Date.now(), pid).run();
    }
    // admin_check : aide à vérifier le réglage SUPERADMIN_EMAIL sans jamais révéler sa valeur.
    const adminSet = !!String(env.SUPERADMIN_EMAIL || "").trim();
    return json({ email: parent.email, owner: await ownerKey(pid), has_recovery: !!parent.recovery_hash, recovery_noted: !!parent.recovery_noted, is_admin: isAdmin(env, parent), must_reset: !!parent.must_reset,
      admin_check: !adminSet ? "absent" : isAdmin(env, parent) ? "toi" : "autre" });
  }
  if (seg[0] === "admin") {
    // Jamais pour un assistant IA (jeton ou OAuth) : il lit des textes écrits par d'autres (e-mails, prénoms) et ne doit
    // pas pouvoir toucher aux autres comptes. L'administration ne se fait que dans l'app.
    if (!isAdmin(env, parent) || viaToken) fail(403, "Réservé à l'administrateur");
    return adminRoute(request, seg.slice(1), m, env, parent);
  }
  if (seg[0] === "account") return accountRoute(request, seg.slice(1), m, env, parent);
  // OAuth : écran « Autoriser cet assistant », avec le compte connecté.
  if (p === "/api/oauth/authorize" && (m === "GET" || m === "POST")) return oauthAuthorize(request, url, env, parent);
  if (seg[0] === "phrases") return phrasesRoute(request, seg, m, env, parent);
  if (seg[0] === "read-voices") return voicesRoute(request, seg, m, env, parent);
  if (seg[0] === "children") return childrenRoute(request, seg, m, env, parent);
  if (seg[0] === "words") return wordsRoute(request, seg, m, env, parent);
  if (seg[0] === "sessions") return sessionsRoute(request, seg, m, env, parent);
  // Voix serveur optionnelle (Google Cloud TTS si une clé est configurée)
  if (p === "/api/tts" && m === "GET") return tts(request, url, env, ctx, pid);

  fail(404, "Route inconnue");
}
