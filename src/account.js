/* Compte du guide : mot de passe, export, suppression, jetons d'accès. */
import { voiceSpace } from "./audio.js";
import { checkPassword, cleanPassword, deviceHash, newRecoveryCode, SESSION_COOKIE } from "./auth.js";
import { normCode } from "./children.js";
import { hashPassword, sha256, timingSafeEqual, toHex } from "./crypto.js";
import { body, fail, getCookie, json } from "./http.js";
import { tokensRoute } from "./oauth.js";
import { passkeyRoute } from "./passkeys.js";
import { virtualCatalog } from "./words.js";

// ---------------------------------------------------------------------------
// Compte parent : code de secours, mot de passe, export et suppression (RGPD)
// ---------------------------------------------------------------------------
export async function accountRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg[0] === "passkeys") return passkeyRoute(request, seg.slice(1), m, env, parent);
  if (seg[0] === "tokens") return tokensRoute(request, seg.slice(1), m, env, parent);
  if (seg[0] === "recovery" && seg[1] === "noted" && m === "POST") {
    await db.prepare("UPDATE parents SET recovery_noted = 1 WHERE id = ? AND recovery_hash IS NOT NULL").bind(pid).run();
    return json({ ok: true });
  }
  if (seg[0] === "recovery" && m === "POST") {
    const b = await body(request);
    await checkPassword(env, pid, b.password);
    const recovery = newRecoveryCode();
    await db.prepare("UPDATE parents SET recovery_hash = ?, recovery_noted = 0 WHERE id = ?").bind(await sha256(normCode(recovery)), pid).run();
    return json({ recovery_code: recovery });
  }
  if (seg[0] === "first-password" && m === "POST") {
    // Première connexion avec le mot de passe provisoire : le guide choisit le sien, et reçoit son code de secours.
    if (!parent.must_reset) fail(400, "Ton mot de passe est déjà choisi");
    const b = await body(request);
    const password = cleanPassword(b.new_password);
    const row = await db.prepare("SELECT pass_hash, salt FROM parents WHERE id = ?").bind(pid).first();
    if (timingSafeEqual(await hashPassword(password, row.salt), row.pass_hash)) fail(400, "Choisis un mot de passe différent du mot de passe provisoire");
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const recovery = newRecoveryCode();
    const keep = await sha256(getCookie(request, SESSION_COOKIE) || "");
    await db.batch([
      db.prepare("UPDATE parents SET pass_hash = ?, salt = ?, recovery_hash = ?, recovery_noted = 0, must_reset = 0 WHERE id = ?")
        .bind(await hashPassword(password, salt), salt, await sha256(normCode(recovery)), pid),
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ? AND token_hash <> ?").bind(pid, keep),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ? AND token_hash <> ?").bind(pid, await deviceHash(request)),
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(pid),
    ]);
    return json({ ok: true, recovery_code: recovery });
  }
  if (seg[0] === "password" && m === "POST") {
    const b = await body(request);
    await checkPassword(env, pid, b.password);
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const keep = await sha256(getCookie(request, SESSION_COOKIE) || "");
    // Le mot de passe a pu être connu de quelqu'un d'autre : tout ce qu'il permettait d'obtenir est annulé (code de secours,
    // passkeys, assistants IA). Le guide reçoit un nouveau code de secours.
    const recovery = newRecoveryCode();
    await db.batch([
      db.prepare("UPDATE parents SET pass_hash = ?, salt = ?, recovery_hash = ?, recovery_noted = 0 WHERE id = ?")
        .bind(await hashPassword(cleanPassword(b.new_password), salt), salt, await sha256(normCode(recovery)), pid),
      db.prepare("DELETE FROM passkeys WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM oauth_codes WHERE parent_id = ?").bind(pid),
      // Les autres appareils sont déconnectés et oubliés (celui-ci reste connecté et connu).
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ? AND token_hash <> ?").bind(pid, keep),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ? AND token_hash <> ?").bind(pid, await deviceHash(request)),
      // Les assistants IA aussi (jetons et accès OAuth) : un accès pris par quelqu'un d'autre ne survit pas au changement.
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(pid),
    ]);
    return json({ ok: true, recovery_code: recovery });
  }
  if (seg[0] === "voices" && m === "GET") return json(await exportVoices(db, pid));
  if (seg[0] === "space" && m === "GET") return json(await voiceSpace(db, pid));
  if (seg[0] === "export" && m === "GET") {
    const all = async (sql) => (await db.prepare(sql).bind(pid).all()).results;
    const parse = (text) => { try { return JSON.parse(text || "{}"); } catch (_) { return {}; } };
    const children = await all("SELECT id, name, avatar, settings, created_at FROM children WHERE parent_id = ?");
    const data = {
      exported_at: new Date().toISOString(),
      account: { email: parent.email },
      children: children.map((c) => ({ ...c, settings: JSON.parse(c.settings || "{}") })),
      words: (await all("SELECT id, text, lang, silent, tags, graphemes, (audio IS NOT NULL) AS has_audio FROM words WHERE parent_id = ? ORDER BY text"))
        .map((w) => ({ ...w, silent: JSON.parse(w.silent || "[]"), tags: JSON.parse(w.tags || "[]"), graphemes: w.graphemes ? JSON.parse(w.graphemes) : null, has_audio: !!w.has_audio }))
        .concat(await exportCatalog(db, parent)),
      missions: (await all("SELECT id, child_id, name, kind, mode, level, article, review, word_ids, config, due_on, group_id, created_at FROM sessions WHERE parent_id = ?"))
        .map((s) => ({ ...s, article: !!s.article, word_ids: JSON.parse(s.word_ids || "[]"), config: parse(s.config) })),
      results: await all(`SELECT r.child_id, r.session_id AS mission_id, r.session_name AS mission, r.play_id, r.step, r.mode, r.level, r.word_id, r.item,
          r.success, r.attempts, r.hints, r.skipped, r.answer, r.offline, r.created_at
        FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = ? ORDER BY r.created_at`),
      feelings: await all(`SELECT e.child_id, e.level, e.created_at FROM evals e JOIN children c ON c.id = e.child_id WHERE c.parent_id = ? ORDER BY e.created_at`),
      // word_id : un mot, ou un calcul (« mult:7x8 »).
      review_boxes: await all(`SELECT b.child_id, b.word_id, b.box, b.due_at, b.updated_at FROM word_boxes b JOIN children c ON c.id = b.child_id WHERE c.parent_id = ?`),
      playtime: (await all(`SELECT a.child_id, a.app_id, a.off, a.opens, a.items, a.data, a.updated_at FROM child_apps a JOIN children c ON c.id = a.child_id WHERE c.parent_id = ?`))
        .map((a) => ({ ...a, off: !!a.off, data: parse(a.data) })),
      // Tous les jours joués, y compris avant une remise à zéro des stats (l'album d'autocollants).
      earlier_play_days: await all(`SELECT d.child_id, d.day FROM play_days d JOIN children c ON c.id = d.child_id WHERE c.parent_id = ? ORDER BY d.day`),
      // Les enregistrements eux-mêmes se téléchargent à part (Mon compte), sous ces noms de fichiers.
      voices: (await exportVoices(db, pid)).map(({ url, ...v }) => v),
    };
    return json(data, 200, { "Content-Disposition": `attachment; filename="cartable-malin-${new Date().toISOString().slice(0, 10)}.json"` });
  }
  if (seg.length === 0 && m === "DELETE") {
    const b = await body(request);
    await checkPassword(env, pid, b.password);
    await deleteGuide(db, pid);
    return json({ ok: true }, 200, { "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }
  fail(404, "Route inconnue");
}

/** Les voix enregistrées par le guide (mots et phrases de l'app) : nom de fichier et adresse, sans le son. */
async function exportVoices(db, pid) {
  const ext = (type) => ({ "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav" }[type] || "audio");
  const [words, phrases, pages] = await db.batch([
    db.prepare("SELECT id, text, audio_type, audio_v FROM words WHERE parent_id = ? AND audio IS NOT NULL ORDER BY text").bind(pid),
    db.prepare("SELECT key, audio_type, v FROM phrases WHERE parent_id = ? ORDER BY key").bind(pid),
    db.prepare("SELECT key, audio_type, v FROM read_voices WHERE parent_id = ? ORDER BY key").bind(pid),
  ]);
  return [
    ...words.results.map((w) => ({ word_id: w.id, text: w.text, file: `mots/${w.text.replace(/[^\p{L}\p{N}' -]/gu, "_")}-${w.id.slice(0, 8)}.${ext(w.audio_type)}`, url: `/api/words/${w.id}/audio?v=${w.audio_v}` })),
    ...phrases.results.map((p) => ({ phrase: p.key, file: `phrases/${p.key}.${ext(p.audio_type)}`, url: `/api/phrases/${p.key}/audio?v=${p.v}` })),
    ...pages.results.map((p) => ({ page: p.key, file: `lectures/${p.key}.${ext(p.audio_type)}`, url: `/api/read-voices/${p.key}/audio?v=${p.v}` })),
  ];
}

/** Mots de départ que le guide voit sans les avoir modifiés : exportés comme les autres (identifiant « c-… »). */
async function exportCatalog(db, parent) {
  const { results } = await db.prepare("SELECT text_key FROM words WHERE parent_id = ?").bind(parent.id).all();
  return (await virtualCatalog(db, parent, new Set(results.map((r) => r.text_key))))
    .map((c) => ({ id: c.id, text: c.text, silent: c.silent, tags: c.tags, has_audio: false }));
}

/** Efface un guide et tout ce qui lui appartient (enfants, mots, missions, résultats, passkeys). */
export async function deleteGuide(db, pid) {
    const kids = `SELECT id FROM children WHERE parent_id = ?1`;
    await db.batch([
      db.prepare(`DELETE FROM word_results WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM evals WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM play_days WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM day_stats WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM plays WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM kid_sessions WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM word_boxes WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM child_apps WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM kid_sends WHERE child_id IN (${kids})`).bind(pid),
      db.prepare("DELETE FROM webauthn_challenges WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM sessions WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM words WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM children WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM passkeys WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM oauth_codes WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM phrases WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM read_voices WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM catalog_hidden WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM attempts WHERE key IN (?1, ?2, ?3, ?4, ?5)").bind("advance:" + pid, "pw:" + pid, "kid-family:" + pid, "tts:" + pid, "answers:" + pid),
      db.prepare("DELETE FROM parents WHERE id = ?").bind(pid),
    ]);
}
