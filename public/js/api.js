/* Appels à l'API du Worker. Les erreurs portent le message renvoyé par le serveur, traduit si l'interface est en anglais. */
import { t } from "./i18n.js";

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function request(method, url, body, headers = {}) {
  const init = { method, headers: { ...headers }, credentials: "same-origin" };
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
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && api.onUnauthorized && !url.startsWith("/api/auth/")) api.onUnauthorized();
    throw new ApiError(res.status, data.error ? t(data.error) : t("Erreur {n}", { n: res.status }));
  }
  return data;
}

export const api = {
  onUnauthorized: null,
  get: (u) => request("GET", u),
  post: (u, b) => request("POST", u, b ?? {}),
  patch: (u, b) => request("PATCH", u, b),
  put: (u, b) => request("PUT", u, b),
  del: (u, b) => request("DELETE", u, b),
};
