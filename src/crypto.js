/* Fingerprints, hashed passwords, safe comparisons and randomly drawn codes. */

const CODE_ALPHABET = "ABCDEFGHJKMNPRSTUVWXYZ23456789"; // without letters or digits that get mixed up

/** n characters of CODE_ALPHABET, all equally likely: bytes above a multiple of 30 are dropped. */
export function randomCode(n) {
  const size = CODE_ALPHABET.length, limit = 256 - (256 % size);
  let out = "";
  while (out.length < n) {
    for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) {
      if (b < limit && out.length < n) out += CODE_ALPHABET[b % size];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Passkeys (WebAuthn): signing in without a password, with a fingerprint, face or the device's code
// ---------------------------------------------------------------------------
export const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromB64url = (str) => Uint8Array.from(atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4)), (c) => c.charCodeAt(0));

export async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations: 100000 }, key, 256);
  return toHex(new Uint8Array(bits));
}

export async function sha256(text) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

/** An account's marker for the device (whose voices are kept), without giving its id. */
export const ownerKey = async (parentId) => (await sha256("owner|" + parentId)).slice(0, 16);

export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const toHex = (arr) => [...arr].map((x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => new Uint8Array((hex.match(/../g) || []).map((h) => parseInt(h, 16)));
