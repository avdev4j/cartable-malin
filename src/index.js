/**
 * Cartable Malin's Worker.
 * - Serves the app (public/ folder).
 * - JSON API under /api: guide accounts, children, tagged words, sessions, recordings.
 * - Cloudflare D1 database (DB binding), schema created automatically on the first call.
 */
import { fail, HttpError, json, log } from "./http.js";
import { mcp, oauthMetadata } from "./oauth.js";
import { crossSite, route } from "./router.js";
import { ensureSchema } from "./schema.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // OAuth discovery (RFC 9728 and RFC 8414): where to get authorised to use the MCP server.
    if (url.pathname.startsWith("/.well-known/oauth-")) return oauthMetadata(url, env);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      if (crossSite(request, url)) fail(403, "Requête refusée");
      await ensureSchema(env);
      if (url.pathname === "/api/mcp") return await mcp(request, url, env, ctx);
      return await route(request, url, env, ctx);
    } catch (err) {
      const path = url.pathname.replace(/[0-9a-f-]{36}/g, ":id"); // no ids in the logs
      if (err instanceof HttpError) {
        if (err.status === 429) log("rate_limited", { path });
        return json({ error: err.message }, err.status);
      }
      log("error", { method: request.method, path, message: String(err && err.message), stack: String(err && err.stack).slice(0, 800) });
      return json({ error: "Erreur serveur" }, 500);
    }
  },
};
