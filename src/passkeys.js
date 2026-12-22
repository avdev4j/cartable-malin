/* Passkeys (WebAuthn). */
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { checkLimit, checkPassword, clientIp, DISABLED_MESSAGE, giveBackAttempt, limitKey, startSession, takeAttempt } from "./auth.js";
import { b64url, fromB64url } from "./crypto.js";
import { body, fail, json, log } from "./http.js";

const rp = (request) => { const u = new URL(request.url); return { id: u.hostname, origin: u.origin }; };

async function saveChallenge(env, challenge, parentId) {
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM webauthn_challenges WHERE expires_at < ?").bind(Date.now()),
    env.DB.prepare("INSERT INTO webauthn_challenges (id, challenge, parent_id, expires_at) VALUES (?, ?, ?, ?)").bind(id, challenge, parentId, Date.now() + 5 * 60000),
  ]);
  return id;
}
/** Un défi ne sert qu'une fois. */
async function takeChallenge(env, id, parentId) {
  // Lu et effacé en une seule requête : deux requêtes en même temps ne peuvent pas utiliser le même défi.
  const row = await env.DB.prepare("DELETE FROM webauthn_challenges WHERE id = ? RETURNING challenge, parent_id, expires_at").bind(String(id || "")).first();
  if (!row || row.expires_at < Date.now() || (row.parent_id || null) !== (parentId || null)) fail(400, "La demande a expiré, réessaie");
  return row.challenge;
}

export async function passkeyRoute(request, seg, m, env, parent) {
  const db = env.DB;
  if (seg.length === 0 && m === "GET") {
    const { results } = await db.prepare("SELECT id, name, created_at, last_used_at FROM passkeys WHERE parent_id = ? ORDER BY created_at").bind(parent.id).all();
    return json(results);
  }
  if (seg[0] === "options" && m === "POST") {
    // Le mot de passe est redemandé : avec une session volée (appareil resté ouvert), on ne peut pas ajouter sa passkey
    // pour garder l'accès après un changement de mot de passe.
    await checkPassword(env, parent.id, (await body(request)).password);
    const { results } = await db.prepare("SELECT id, transports FROM passkeys WHERE parent_id = ?").bind(parent.id).all();
    const { id: rpID } = rp(request);
    const options = await generateRegistrationOptions({
      rpName: "Cartable Malin", rpID, userName: parent.email, userDisplayName: parent.email,
      userID: new TextEncoder().encode(parent.id), attestationType: "none",
      excludeCredentials: results.map((k) => ({ id: k.id, transports: JSON.parse(k.transports || "[]") })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    return json({ options, challenge_id: await saveChallenge(env, options.challenge, parent.id) });
  }
  if (seg.length === 0 && m === "POST") {
    const b = await body(request);
    const expectedChallenge = await takeChallenge(env, b.challenge_id, parent.id);
    const { id: rpID, origin } = rp(request);
    let v;
    try {
      v = await verifyRegistrationResponse({ response: b.response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    } catch (err) {
      log("passkey_register_failed", { message: String(err && err.message) });
      fail(400, "La passkey n'a pas pu être vérifiée");
    }
    if (!v.verified) fail(400, "La passkey n'a pas pu être vérifiée");
    const c = v.registrationInfo.credential;
    const name = String(b.name || "").trim().slice(0, 40) || "Passkey du " + new Date().toLocaleDateString("fr-FR");
    const owner = await db.prepare("SELECT parent_id FROM passkeys WHERE id = ?").bind(c.id).first();
    if (owner && owner.parent_id !== parent.id) fail(409, "Cette passkey est déjà liée à un autre compte");
    await db.prepare("INSERT OR REPLACE INTO passkeys (id, parent_id, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(c.id, parent.id, b64url(c.publicKey), c.counter || 0, JSON.stringify(c.transports || []), name, Date.now()).run();
    return json({ id: c.id, name }, 201);
  }
  if (seg[0] && seg.length === 1 && m === "DELETE") {
    await db.prepare("DELETE FROM passkeys WHERE id = ? AND parent_id = ?").bind(seg[0], parent.id).run();
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

export async function passkeyLoginOptions(request, env) {
  const ipKey = await limitKey("login", clientIp(request));
  await checkLimit(env, ipKey, 20);
  // Chaque demande garde un défi 5 minutes : comptées à part, pour qu'on ne puisse pas en créer sans fin.
  await takeAttempt(env, await limitKey("passkey-options", clientIp(request)), 30);
  const { id: rpID } = rp(request);
  // Passkeys « découvrables » : l'appareil propose lui-même les comptes, pas besoin de taper l'e-mail.
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  return json({ options, challenge_id: await saveChallenge(env, options.challenge, null) });
}

export async function passkeyLogin(request, env) {
  const b = await body(request);
  const ipKey = await limitKey("login", clientIp(request));
  await takeAttempt(env, ipKey, 20);
  const expectedChallenge = await takeChallenge(env, b.challenge_id, null);
  const credId = String(b.response && b.response.id || "");
  const key = await env.DB.prepare(
    "SELECT k.id, k.public_key, k.counter, k.transports, k.parent_id, p.email, p.disabled_at, p.must_reset FROM passkeys k JOIN parents p ON p.id = k.parent_id WHERE k.id = ?").bind(credId).first();
  if (!key) fail(401, "Cette passkey n'est pas (ou plus) liée à un compte");
  const { id: rpID, origin } = rp(request);
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: b.response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: key.id, publicKey: fromB64url(key.public_key), counter: key.counter, transports: JSON.parse(key.transports || "[]") },
    });
  } catch (err) {
    log("passkey_login_failed", { message: String(err && err.message) });
    v = { verified: false };
  }
  if (!v.verified) fail(401, "La passkey n'a pas pu être vérifiée");
  await giveBackAttempt(env, ipKey);
  if (key.disabled_at) fail(403, DISABLED_MESSAGE);
  await env.DB.prepare("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?").bind(v.authenticationInfo.newCounter || 0, Date.now(), key.id).run();
  return startSession(env, key.parent_id, key.email, request, key.must_reset ? { must_reset: true } : {});
}
