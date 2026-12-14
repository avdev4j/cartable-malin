/* Passkeys (WebAuthn) côté navigateur : création et connexion, sans bibliothèque. */
import { api } from "./api.js";
import { t } from "./i18n.js";

export const passkeySupported = () => !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);

const toBuf = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)).buffer;
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Message clair quand l'utilisateur annule ou que l'appareil refuse. */
function friendly(err) {
  if (err && (err.name === "NotAllowedError" || err.name === "AbortError")) return new Error(t("Opération annulée."));
  if (err && err.name === "InvalidStateError") return new Error(t("Cet appareil a déjà une passkey pour ce compte."));
  return err instanceof Error ? err : new Error(t("La passkey n'a pas fonctionné."));
}

/** Crée une passkey pour le compte connecté (le mot de passe est redemandé). */
export async function addPasskey(name, password) {
  const { options: o, challenge_id } = await api.post("/api/account/passkeys/options", { password });
  let cred;
  try {
    cred = await navigator.credentials.create({
      publicKey: {
        ...o,
        challenge: toBuf(o.challenge),
        user: { ...o.user, id: toBuf(o.user.id) },
        excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: toBuf(c.id) })),
      },
    });
  } catch (err) { throw friendly(err); }
  const r = cred.response;
  return api.post("/api/account/passkeys", {
    challenge_id, name,
    response: {
      id: cred.id, rawId: toB64(cred.rawId), type: cred.type,
      authenticatorAttachment: cred.authenticatorAttachment || undefined,
      clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      response: {
        clientDataJSON: toB64(r.clientDataJSON), attestationObject: toB64(r.attestationObject),
        transports: r.getTransports ? r.getTransports() : [],
      },
    },
  });
}

/** Se connecte avec une passkey de l'appareil (sans e-mail ni mot de passe). */
export async function loginWithPasskey() {
  const { options: o, challenge_id } = await api.post("/api/auth/passkey/options", {});
  let cred;
  try {
    cred = await navigator.credentials.get({
      publicKey: { ...o, challenge: toBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: toBuf(c.id) })) },
    });
  } catch (err) { throw friendly(err); }
  const r = cred.response;
  return api.post("/api/auth/passkey", {
    challenge_id,
    response: {
      id: cred.id, rawId: toB64(cred.rawId), type: cred.type,
      clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      response: {
        clientDataJSON: toB64(r.clientDataJSON), authenticatorData: toB64(r.authenticatorData),
        signature: toB64(r.signature), userHandle: r.userHandle ? toB64(r.userHandle) : undefined,
      },
    },
  });
}
