/* Appels à l'API du Worker. Les erreurs portent le message renvoyé par le serveur, traduit si l'interface est en anglais. */
import { t } from "./i18n.js";

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function request(method, url, body, headers = {}, { timeout = 0 } = {}) {
  const init = { method, headers: { ...headers }, credentials: "same-origin" };
  // Réseau qui ne répond pas (tablette loin de la box) : on n'attend pas sans fin, l'app passe hors connexion.
  let timer = null;
  if (timeout && typeof AbortController === "function") {
    const ctrl = new AbortController();
    init.signal = ctrl.signal;
    timer = setTimeout(() => ctrl.abort(), timeout);
  }
  if (body instanceof Blob) {
    init.body = body;
    init.headers["Content-Type"] = body.type || "audio/mp4";
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers["Content-Type"] = "application/json";
  }
  let res;
  try {
    res = await fetch(url, init);
  } catch (_) {
    throw new ApiError(0, t("Pas de connexion internet"));
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => {
    if (res.ok) throw new ApiError(0, t("Pas de connexion internet")); // réponse coupée en route : pas une réponse vide
    return {};
  });
  if (!res.ok) {
    if (res.status === 401 && api.onUnauthorized && !url.startsWith("/api/auth/")) api.onUnauthorized();
    throw new ApiError(res.status, data.error ? t(data.error) : t("Erreur {n}", { n: res.status }));
  }
  return data;
}

export const api = {
  onUnauthorized: null,
  get: (u, opts) => request("GET", u, undefined, {}, opts),
  post: (u, b, opts) => request("POST", u, b ?? {}, {}, opts),
  patch: (u, b, opts) => request("PATCH", u, b, {}, opts),
  put: (u, b, opts) => request("PUT", u, b, {}, opts),
  del: (u, b) => request("DELETE", u, b),
};
