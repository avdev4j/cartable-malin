/* Réponses JSON, erreurs, journal et nettoyage de ce qui est envoyé au serveur. */

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

/** Journal structuré (visible dans Workers Logs). Jamais de donnée personnelle. */
export function log(event, data = {}) {
  console.log(JSON.stringify({ event, ...data }));
}

/** Limites par compte : la base gratuite est partagée, un seul compte ne doit pas pouvoir la remplir. */
export async function underQuota(db, sql, pid, max, message) {
  const row = await db.prepare(sql).bind(pid).first();
  if (row && row.n >= max) fail(409, message);
}

export function getCookie(request, name) {
  const c = request.headers.get("Cookie") || "";
  const m = c.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
export async function body(request) {
  // Seul du JSON est accepté (empêche un formulaire d'un autre site d'écrire ici).
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") fail(415, "Format de requête non pris en charge");
  try { return await request.json(); } catch (_) { fail(400, "Requête invalide"); }
}
export function cleanEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  // Longueur vérifiée d'abord, puis « nom@domaine.fin » sans expression régulière lente sur un texte piégé.
  const [name, domain, ...more] = e.length > 200 || /\s/.test(e) ? [] : e.split("@");
  if (!name || !domain || more.length || !domain.slice(1, -1).includes(".")) fail(400, "Adresse e-mail invalide");
  return e;
}
export function cleanName(v, label) {
  const s = String(v || "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!s) fail(400, `${label} est obligatoire`);
  return s.slice(0, 60);
}

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
};

export function json(data, status = 200, extra = {}) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS });
  // extra : objet simple, ou liste de paires quand il faut plusieurs Set-Cookie.
  for (const [k, v] of Array.isArray(extra) ? extra : Object.entries(extra)) headers.append(k, v);
  return new Response(JSON.stringify(data), { status, headers });
}
