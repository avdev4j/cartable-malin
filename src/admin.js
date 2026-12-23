/* Administration : comptes des guides. */
import { CATALOG_VERSION } from "../public/js/wordlists.js";
import { deleteGuide } from "./account.js";
import { dbSpace, voiceSpace } from "./audio.js";
import { cleanPassword, newRecoveryCode } from "./auth.js";
import { newFamilyCode, normCode } from "./children.js";
import { hashPassword, sha256, toHex } from "./crypto.js";
import { body, cleanEmail, fail, json, log } from "./http.js";

// ---------------------------------------------------------------------------
// Superadmin : un seul compte, celui dont l'e-mail est dans le secret Cloudflare SUPERADMIN_EMAIL.
// Personne ne peut le devenir depuis l'app.
// ---------------------------------------------------------------------------
export function isAdmin(env, parent) {
  const admin = String(env.SUPERADMIN_EMAIL || "").trim().toLowerCase();
  return !!admin && String(parent.email || "").trim().toLowerCase() === admin;
}

const ADMIN_PAGE = 50;
const WEEK_MS = 7 * 86400000;
export async function adminRoute(request, seg, m, env, admin) {
  const db = env.DB;
  if (seg[0] === "stats" && seg.length === 1 && m === "GET") return json(await adminStats(db, null));
  if (seg[0] === "space" && seg.length === 1 && m === "GET") return json(await dbSpace(db));
  if (seg[0] === "guides" && seg.length === 1 && m === "POST") {
    // Compte créé pour quelqu'un : mot de passe provisoire, à changer à la première connexion.
    const b = await body(request);
    const email = cleanEmail(b.email);
    const password = cleanPassword(b.password);
    if (await db.prepare("SELECT id FROM parents WHERE email = ?").bind(email).first()) fail(409, "Un compte existe déjà avec cet e-mail");
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO parents (id, email, pass_hash, salt, created_at, catalog_v, shared_catalog, must_reset, family_code) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)")
      .bind(id, email, await hashPassword(password, salt), salt, Date.now(), CATALOG_VERSION, newFamilyCode()).run();
    log("admin_create_guide", { guide: id });
    return json({ id, email }, 201);
  }
  if (seg[0] === "guides" && seg.length === 1 && m === "GET") {
    // Par pages de 50, avec une recherche par e-mail ; les totaux portent sur tous les guides.
    const url = new URL(request.url);
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
    const like = "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const total = (await db.prepare("SELECT COUNT(*) AS n FROM parents WHERE email LIKE ? ESCAPE '\\'").bind(like).first()).n;
    const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE));
    const page = Math.min(pages, Math.max(1, Number(url.searchParams.get("page")) | 0 || 1));
    const totals = await db.prepare(
      `SELECT (SELECT COUNT(*) FROM parents) AS guides, (SELECT COUNT(*) FROM children) AS children,
         (SELECT COUNT(*) FROM sessions) AS missions, (SELECT COUNT(*) FROM word_results) AS words_played`).first();
    const { results } = await db.prepare(
      `SELECT p.id, p.email, p.created_at, p.last_login_at, p.disabled_at, p.must_reset, (p.recovery_hash IS NOT NULL) AS has_recovery,
         (SELECT COUNT(*) FROM children c WHERE c.parent_id = p.id) AS children,
         (SELECT COUNT(*) FROM sessions s WHERE s.parent_id = p.id) AS missions,
         (SELECT COUNT(*) FROM passkeys k WHERE k.parent_id = p.id) AS passkeys,
         (SELECT COUNT(*) FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = p.id) AS words_played,
         (SELECT MAX(r.created_at) FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = p.id) AS last_played
       FROM parents p WHERE p.email LIKE ? ESCAPE '\\' ORDER BY p.created_at DESC LIMIT ? OFFSET ?`)
      .bind(like, ADMIN_PAGE, (page - 1) * ADMIN_PAGE).all();
    return json({ guides: results.map((g) => adminGuideOut(env, g)), total, page, pages, totals });
  }
  const guide = seg[0] === "guides" && seg[1] ? await db.prepare("SELECT id, email FROM parents WHERE id = ?").bind(seg[1]).first() : null;
  if (seg[0] === "guides" && !guide) fail(404, "Guide introuvable");
  if (guide && seg.length === 2 && m === "GET") {
    // Fiche d'un guide : son compte, ses enfants et ses stats.
    const g = await db.prepare(
      `SELECT p.id, p.email, p.created_at, p.last_login_at, p.disabled_at, p.must_reset, (p.recovery_hash IS NOT NULL) AS has_recovery,
         (SELECT COUNT(*) FROM passkeys k WHERE k.parent_id = p.id) AS passkeys,
         (SELECT COUNT(*) FROM words w WHERE w.parent_id = p.id) AS words,
         (SELECT COUNT(*) FROM words w WHERE w.parent_id = p.id AND w.audio IS NOT NULL) AS recordings,
         (SELECT COUNT(*) FROM phrases f WHERE f.parent_id = p.id) AS phrases
       FROM parents p WHERE p.id = ?`).bind(guide.id).first();
    const { results: children } = await db.prepare(
      `SELECT c.id, c.name, c.avatar, c.settings, c.created_at, (c.access_code IS NOT NULL) AS has_access,
         (SELECT COUNT(*) FROM sessions s WHERE s.child_id = c.id) AS missions,
         (SELECT COUNT(*) FROM word_results r WHERE r.child_id = c.id) AS words_played,
         (SELECT COALESCE(SUM(r.success), 0) FROM word_results r WHERE r.child_id = c.id) AS words_ok,
         (SELECT MAX(r.created_at) FROM word_results r WHERE r.child_id = c.id) AS last_played,
         (SELECT COUNT(*) FROM evals e WHERE e.child_id = c.id) AS feelings,
         (SELECT AVG(e.level) FROM evals e WHERE e.child_id = c.id) AS feeling_avg
       FROM children c WHERE c.parent_id = ? ORDER BY c.created_at`).bind(guide.id).all();
    return json({
      guide: { ...adminGuideOut(env, g), words: g.words, recordings: g.recordings, phrases: g.phrases, voices: await voiceSpace(db, guide.id) },
      children: children.map((c) => ({
        id: c.id, name: c.name, avatar: c.avatar, created_at: c.created_at,
        has_access: !!c.has_access, missions: c.missions, words_played: c.words_played,
        success_rate: c.words_played ? c.words_ok / c.words_played : null, last_played: c.last_played,
        feelings: c.feelings, feeling_avg: c.feeling_avg,
      })),
      stats: await adminStats(db, guide.id),
    });
  }
  if (guide && seg[2] === "recovery" && m === "POST") {
    // Guide bloqué : un nouveau code de secours, à lui transmettre ; ses appareils sont déconnectés.
    const recovery = newRecoveryCode();
    await db.batch([
      db.prepare("UPDATE parents SET recovery_hash = ?, recovery_noted = 0 WHERE id = ?").bind(await sha256(normCode(recovery)), guide.id),
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(guide.id),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ?").bind(guide.id),
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(guide.id),
    ]);
    log("admin_recovery", { guide: guide.id });
    return json({ recovery_code: recovery });
  }
  if (guide && (seg[2] === "disable" || seg[2] === "enable") && seg.length === 3 && m === "POST") {
    // Désactiver garde tout (enfants, mots, résultats) mais coupe l'accès du guide et de ses enfants.
    if (guide.id === admin.id) fail(400, "Tu ne peux pas désactiver ton propre compte");
    const off = seg[2] === "disable";
    const kids = "SELECT id FROM children WHERE parent_id = ?";
    await db.batch([
      db.prepare("UPDATE parents SET disabled_at = ? WHERE id = ?").bind(off ? Date.now() : null, guide.id),
      ...(off ? [
        db.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(guide.id),
        db.prepare(`DELETE FROM kid_sessions WHERE child_id IN (${kids})`).bind(guide.id),
      ] : []),
    ]);
    log(off ? "admin_disable_guide" : "admin_enable_guide", { guide: guide.id });
    return json({ ok: true, disabled: off });
  }
  if (guide && seg.length === 2 && m === "DELETE") {
    if (guide.id === admin.id) fail(400, "Pour supprimer ton propre compte, passe par Mon compte");
    await deleteGuide(db, guide.id);
    log("admin_delete_guide", { guide: guide.id });
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

function adminGuideOut(env, g) {
  const { disabled_at, must_reset, has_recovery, ...rest } = g;
  return { ...rest, has_recovery: !!has_recovery, disabled: !!disabled_at, disabled_at: disabled_at || null, must_reset: !!must_reset, is_admin: isAdmin(env, g) };
}

/**
 * Stats du superadmin : de toute l'app (pid null) ou d'un seul guide. Uniquement des comptes, jamais de mot ni de réponse.
 * Réussite = mot réussi ; du premier coup = réussi au premier essai, sans ampoule.
 */
async function adminStats(db, pid) {
  const now = Date.now();
  const kids = pid ? " AND child_id IN (SELECT id FROM children WHERE parent_id = ?2)" : "";
  const bind = (stmt) => (pid ? stmt.bind(now, pid) : stmt.bind(now));
  const q = (sql) => bind(db.prepare(sql));
  const [results, weeks, active, kinds, feelings, missions, guides] = await db.batch([
    q(`SELECT COUNT(*) AS n, COALESCE(SUM(success), 0) AS ok,
         COALESCE(SUM(CASE WHEN success = 1 AND attempts = 1 AND hints = 0 AND skipped = 0 THEN 1 ELSE 0 END), 0) AS first_try,
         COALESCE(SUM(CASE WHEN hints > 0 THEN 1 ELSE 0 END), 0) AS with_hints, COALESCE(SUM(skipped), 0) AS skipped,
         COUNT(DISTINCT play_id) AS plays
       FROM word_results WHERE ?1 > 0${kids}`),
    q(`SELECT CAST((?1 - created_at) / ${WEEK_MS} AS INTEGER) AS w, COUNT(*) AS n, COALESCE(SUM(success), 0) AS ok,
         COUNT(DISTINCT child_id) AS children
       FROM word_results WHERE created_at > ?1 - ${8 * WEEK_MS}${kids} GROUP BY w`),
    q(`SELECT COUNT(DISTINCT CASE WHEN created_at > ?1 - ${WEEK_MS} THEN child_id END) AS children_7,
         COUNT(DISTINCT child_id) AS children_30
       FROM word_results WHERE created_at > ?1 - ${30 * 86400000}${kids}`),
    q(`SELECT kind, COUNT(*) AS n FROM sessions WHERE ?1 > 0${pid ? " AND parent_id = ?2" : ""} GROUP BY kind`),
    q(`SELECT level, COUNT(*) AS n FROM evals WHERE ?1 > 0${kids} GROUP BY level`),
    q(`SELECT (SELECT COUNT(*) FROM children WHERE ?1 > 0${pid ? " AND parent_id = ?2" : ""}) AS children,
         (SELECT COUNT(*) FROM sessions WHERE ?1 > 0${pid ? " AND parent_id = ?2" : ""}) AS missions`),
    pid ? db.prepare("SELECT 0 AS none") : bind(db.prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(disabled_at IS NOT NULL), 0) AS disabled, COALESCE(SUM(must_reset), 0) AS waiting,
         COALESCE(SUM(created_at > ?1 - ${30 * 86400000}), 0) AS new_30,
         COALESCE(SUM(last_login_at > ?1 - ${WEEK_MS}), 0) AS login_7, COALESCE(SUM(last_login_at > ?1 - ${30 * 86400000}), 0) AS login_30
       FROM parents`)),
  ]);
  const r = results.results[0];
  const a = active.results[0];
  const byWeek = Object.fromEntries(weeks.results.map((w) => [w.w, w]));
  const feel = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const f of feelings.results) if (feel[f.level] !== undefined) feel[f.level] = f.n;
  return {
    children: missions.results[0].children,
    missions: missions.results[0].missions,
    words_played: r.n,
    plays: r.plays,
    success_rate: r.n ? r.ok / r.n : null,
    first_try_rate: r.n ? r.first_try / r.n : null,
    hints_rate: r.n ? r.with_hints / r.n : null,
    skipped: r.skipped,
    children_active_7: a.children_7,
    children_active_30: a.children_30,
    kinds: Object.fromEntries(kinds.results.map((k) => [k.kind, k.n])),
    feelings: feel,
    // Semaines glissantes de 7 jours, la plus ancienne d'abord (la dernière finit maintenant).
    weeks: Array.from({ length: 8 }, (_, i) => {
      const w = byWeek[7 - i] || { n: 0, ok: 0, children: 0 };
      return { start: now - (8 - i) * WEEK_MS, words: w.n, success_rate: w.n ? w.ok / w.n : null, children: w.children };
    }),
    ...(pid ? {} : { guides: guides.results[0] }),
  };
}
