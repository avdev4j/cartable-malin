/* Accounts: sign-up, sign-in, recovery, attempt limits, sessions. */
import { CATALOG_VERSION } from "../public/js/wordlists.js";
import { isAdmin } from "./admin.js";
import { newFamilyCode, normCode } from "./children.js";
import { hashPassword, randomCode, sha256, timingSafeEqual, toHex } from "./crypto.js";
import { body, cleanEmail, fail, getCookie, json } from "./http.js";
import { seedCatalog } from "./words.js";

export const SESSION_COOKIE = "cm_session";
export const SESSION_DAYS = 90;
/** Known device: cookie kept for a year, even after sign-out. */
const DEVICE_COOKIE = "cm_device";
const DEVICE_DAYS = 365;

// ---------------------------------------------------------------------------
// Authentication (PBKDF2 + session cookie)
// ---------------------------------------------------------------------------
export async function signup(request, env) {
  const b = await body(request);
  const ipKey = await limitKey("signup", clientIp(request));
  const email = cleanEmail(b.email);
  const password = cleanPassword(b.password);
  // Counts the creations, not only the failures (SIGNUP_LIMIT: only for local tests).
  await takeAttempt(env, ipKey, Number(env.SIGNUP_LIMIT) || 10, 60);
  // The superadmin's email can't sign up from the app: otherwise, as long as their account does not exist (or after it was
  // deleted), anyone could create it and become superadmin. Same answer as for an email already taken.
  // ALLOW_ADMIN_SIGNUP: only for local tests.
  const adminEmail = isAdmin(env, { email }) && env.ALLOW_ADMIN_SIGNUP !== "1";
  const exists = adminEmail || await env.DB.prepare("SELECT id FROM parents WHERE email = ?").bind(email).first();
  if (exists) {
    await giveBackAttempt(env, ipKey);
    fail(409, "Un compte existe déjà avec cet e-mail");
  }
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  const recovery = newRecoveryCode();
  await env.DB.prepare("INSERT INTO parents (id, email, pass_hash, salt, created_at, recovery_hash, recovery_noted, catalog_v, shared_catalog, family_code) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, ?)")
    .bind(id, email, hash, salt, Date.now(), await sha256(normCode(recovery)), CATALOG_VERSION, newFamilyCode()).run();
  return startSession(env, id, email, request, { recovery_code: recovery });
}

export async function login(request, env) {
  const b = await body(request);
  const email = cleanEmail(b.email);
  const ipKey = await limitKey("login", clientIp(request));
  const mailKey = await limitKey("login-mail", email);
  await takeAttempt(env, ipKey, 20);
  const row = await env.DB.prepare("SELECT id, pass_hash, salt, disabled_at, must_reset FROM parents WHERE email = ?").bind(email).first();
  // On a device where this account has already signed in, only the limit per address counts: someone typing wrong
  // passwords with the guide's email can only block new devices.
  if (!(row && (await isKnownDevice(request, env, row.id)))) await takeAttempt(env, mailKey, 10);
  const hash = await hashPassword(String(b.password || ""), row ? row.salt : "00");
  if (!row || !timingSafeEqual(hash, row.pass_hash)) fail(401, "E-mail ou mot de passe incorrect");
  await giveBackAttempt(env, ipKey);
  await env.DB.prepare("DELETE FROM attempts WHERE key = ?").bind(mailKey).run();
  if (row.disabled_at) fail(403, DISABLED_MESSAGE); // only told to someone who has the right password
  return startSession(env, row.id, email, request, row.must_reset ? { must_reset: true } : {});
}

/** Forgotten password: the recovery code (given at sign-up) makes it possible to pick a new one. */
export async function recover(request, env) {
  const b = await body(request);
  const email = cleanEmail(b.email);
  const ipKey = await limitKey("recover", clientIp(request));
  const password = cleanPassword(b.password);
  // Limit per address only. A limit per email would let anyone block the recovery of an account
  // with a few wrong codes, and the recovery code (16 random characters) can't be guessed.
  await takeAttempt(env, ipKey, 5);
  const row = await env.DB.prepare("SELECT id, recovery_hash, disabled_at FROM parents WHERE email = ?").bind(email).first();
  const given = await sha256(normCode(b.code));
  if (!row || !row.recovery_hash || !timingSafeEqual(given, row.recovery_hash)) fail(401, "E-mail ou code de secours incorrect");
  await giveBackAttempt(env, ipKey);
  if (row.disabled_at) fail(403, DISABLED_MESSAGE);
  // The code only works once: we give a new one, and sign out all the devices.
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const recovery = newRecoveryCode();
  await env.DB.batch([
    env.DB.prepare("UPDATE parents SET pass_hash = ?, salt = ?, recovery_hash = ?, recovery_noted = 0, must_reset = 0 WHERE id = ?")
      .bind(await hashPassword(password, salt), salt, await sha256(normCode(recovery)), row.id),
    env.DB.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(row.id),
    env.DB.prepare("DELETE FROM known_devices WHERE parent_id = ?").bind(row.id),
    // Passkeys too: a passkey added by someone else must not survive the recovery of the account.
    env.DB.prepare("DELETE FROM passkeys WHERE parent_id = ?").bind(row.id),
    // AI assistant tokens too, for the same reason.
    env.DB.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(row.id),
    env.DB.prepare("DELETE FROM oauth_codes WHERE parent_id = ?").bind(row.id),
  ]);
  return startSession(env, row.id, email, request, { recovery_code: recovery });
}

export const DISABLED_MESSAGE = "Ce compte est désactivé. Contacte l'administrateur de Cartable Malin.";

/** Recovery code: 16 characters that are easy to copy, in blocks of 4. */
export function newRecoveryCode() {
  return randomCode(16).match(/.{4}/g).join("-");
}

export function cleanPassword(v) {
  const password = String(v || "");
  if (password.length < 8) fail(400, "Le mot de passe doit faire au moins 8 caractères");
  if (password.length > 200) fail(400, "Le mot de passe est trop long");
  return password;
}

/**
 * Password asked again to a guide who is already signed in (recovery code, password, passkey, account deletion).
 * Attempts are counted per account: on a device left signed in, nobody can try passwords in a loop.
 */
export async function checkPassword(env, parentId, password) {
  const key = "pw:" + parentId;
  await takeAttempt(env, key, 10);
  const row = await env.DB.prepare("SELECT pass_hash, salt FROM parents WHERE id = ?").bind(parentId).first();
  const hash = await hashPassword(String(password || ""), row.salt);
  if (!timingSafeEqual(hash, row.pass_hash)) fail(403, "Mot de passe incorrect");
  await giveBackAttempt(env, key);
}

// ---------------------------------------------------------------------------
// Attempt limit (against brute force attacks)
// ---------------------------------------------------------------------------
const LIMIT_WINDOW_MIN = 15;
/** The client's address. In IPv6, a home router gets a whole block (/64): we count attempts per block, otherwise changing address would be enough. */
export function clientIp(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const parts = head ? head.split(":") : [];
  const after = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const full = tail !== undefined ? [...parts, ...Array(Math.max(0, 8 - parts.length - after.length)).fill("0"), ...after] : parts;
  return full.slice(0, 4).map((x) => (x || "0").toLowerCase().replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
/** We don't keep the IP or the email in clear: only a fingerprint. */
export const limitKey = async (kind, value) => kind + ":" + (await sha256(kind + "|" + value)).slice(0, 32);

export async function checkLimit(env, key, max) {
  const row = await env.DB.prepare("SELECT count, reset_at FROM attempts WHERE key = ?").bind(key).first();
  const now = Date.now();
  if (row && row.reset_at > now && row.count >= max) {
    const min = Math.max(1, Math.ceil((row.reset_at - now) / 60000));
    fail(429, `Trop d'essais. Réessaie dans ${min} minute${min > 1 ? "s" : ""}.`);
  }
}

/**
 * Counts an attempt BEFORE checking the password or the code, in a single query: attempts sent all at the same
 * time don't get through before being counted. Above max in the window: refused. A successful attempt is given back
 * (giveBackAttempt), so that only mistakes count.
 */
export async function takeAttempt(env, key, max, windowMin = LIMIT_WINDOW_MIN) {
  const now = Date.now();
  const [, res] = await env.DB.batch([
    env.DB.prepare("DELETE FROM attempts WHERE reset_at < ?").bind(now - 86400000),
    env.DB.prepare(
      `INSERT INTO attempts (key, count, reset_at) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN reset_at < ?3 THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END
       RETURNING count, reset_at`).bind(key, now + windowMin * 60000, now),
  ]);
  const row = res.results[0];
  if (row && row.count > max) {
    const min = Math.max(1, Math.ceil((row.reset_at - now) / 60000));
    fail(429, `Trop d'essais. Réessaie dans ${min} minute${min > 1 ? "s" : ""}.`);
  }
}

/** Gives back an attempt counted by takeAttempt (it succeeded). */
export async function giveBackAttempt(env, ...keys) {
  await env.DB.batch(keys.map((k) => env.DB.prepare("UPDATE attempts SET count = MAX(0, count - 1) WHERE key = ?").bind(k)));
}

export async function logout(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

export async function startSession(env, parentId, email, request, extra = {}) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  const expires = now + SESSION_DAYS * 86400000;
  // Known device: we keep the device's token if it has one (several accounts can share a device).
  const device = validToken(getCookie(request, DEVICE_COOKIE)) || toHex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM known_devices WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO auth_sessions (token_hash, parent_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), parentId, expires),
    env.DB.prepare(`INSERT INTO known_devices (token_hash, parent_id, expires_at) VALUES (?, ?, ?)
      ON CONFLICT(token_hash, parent_id) DO UPDATE SET expires_at = excluded.expires_at`).bind(await sha256(device), parentId, now + DEVICE_DAYS * 86400000),
    env.DB.prepare("UPDATE parents SET last_login_at = ? WHERE id = ?").bind(now, parentId),
  ]);
  await seedCatalog(env.DB, parentId); // built-in words ready from sign-in
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json({ email, ...extra }, 200, [
    ["Set-Cookie", `${SESSION_COOKIE}=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`],
    ["Set-Cookie", `${DEVICE_COOKIE}=${device}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${DEVICE_DAYS * 86400}`],
  ]);
}

/** Well-formed device token (64 hexadecimal characters), otherwise null. */
const validToken = (t) => (t && /^[0-9a-f]{64}$/.test(t) ? t : null);

/** Fingerprint of the device token sent (empty string if there is none). */
export async function deviceHash(request) {
  const t = validToken(getCookie(request, DEVICE_COOKIE));
  return t ? sha256(t) : "";
}

/** Has this device already signed in to this account (within the year, and since the last password change)? */
async function isKnownDevice(request, env, parentId) {
  const hash = await deviceHash(request);
  if (!hash) return false;
  return !!(await env.DB.prepare("SELECT 1 FROM known_devices WHERE token_hash = ? AND parent_id = ? AND expires_at > ?")
    .bind(hash, parentId, Date.now()).first());
}

// ---------------------------------------------------------------------------
// MCP server: an AI assistant manages a guide's account with a token (Authorization: Bearer cm_…)
// ---------------------------------------------------------------------------
export const PARENT_COLUMNS = "p.id, p.email, p.catalog_v, p.recovery_hash, p.recovery_noted, p.shared_catalog, p.must_reset, p.last_login_at, p.family_code";

export async function currentParent(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT p.id, p.email, p.catalog_v, p.recovery_hash, p.recovery_noted, p.shared_catalog, p.must_reset, p.last_login_at, p.family_code FROM auth_sessions s JOIN parents p ON p.id = s.parent_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND p.disabled_at IS NULL`).bind(await sha256(token), Date.now()).first();
}
