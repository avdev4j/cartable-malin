/* JSON answers, errors, log and cleaning of what is sent to the server. */

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

/** Structured log (visible in Workers Logs). Never any personal data. */
export function log(event, data = {}) {
  console.log(JSON.stringify({ event, ...data }));
}

/** Limits per account: the free database is shared, a single account must not be able to fill it. */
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
  // Only JSON is accepted (prevents a form on another site from writing here).
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") fail(415, "Format de requête non pris en charge");
  try { return await request.json(); } catch (_) { fail(400, "Requête invalide"); }
}
export function cleanEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  // Length checked first, then "name@domain.end" without a regular expression that would be slow on a rigged text.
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
  // extra: simple object, or list of pairs when several Set-Cookie are needed.
  for (const [k, v] of Array.isArray(extra) ? extra : Object.entries(extra)) headers.append(k, v);
  return new Response(JSON.stringify(data), { status, headers });
}
