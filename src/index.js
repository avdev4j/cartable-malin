/**
 * Worker Cartable Malin.
 * - Sert l'app (dossier public/).
 * - API JSON sous /api : comptes parents, enfants, mots tagués, sessions, enregistrements.
 * - Base Cloudflare D1 (binding DB), schéma créé automatiquement au premier appel.
 */
import { fail, HttpError, json, log } from "./http.js";
import { mcp, oauthMetadata } from "./oauth.js";
import { crossSite, route } from "./router.js";
import { ensureSchema } from "./schema.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Découverte OAuth (RFC 9728 et RFC 8414) : où s'autoriser pour utiliser le serveur MCP.
    if (url.pathname.startsWith("/.well-known/oauth-")) return oauthMetadata(url, env);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      if (crossSite(request, url)) fail(403, "Requête refusée");
      await ensureSchema(env);
      if (url.pathname === "/api/mcp") return await mcp(request, url, env, ctx);
      return await route(request, url, env, ctx);
    } catch (err) {
      const path = url.pathname.replace(/[0-9a-f-]{36}/g, ":id"); // pas d'identifiant dans les journaux
      if (err instanceof HttpError) {
        if (err.status === 429) log("rate_limited", { path });
        return json({ error: err.message }, err.status);
      }
      log("error", { method: request.method, path, message: String(err && err.message), stack: String(err && err.stack).slice(0, 800) });
      return json({ error: "Erreur serveur" }, 500);
    }
  },
};
