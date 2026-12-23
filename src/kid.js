/* Accès enfant : connexion par code, ses missions, le jeu hors connexion, La Récré. */
import { audioHeaders, PHRASE_KEYS, phraseAudio, phraseVersions, withRange } from "./audio.js";
import { clientIp, giveBackAttempt, limitKey, takeAttempt } from "./auth.js";
import { childOut, cleanSettings, FAMILY_LEN, normCode } from "./children.js";
import { batched } from "./batched.js";
import { ownerKey, sha256, toHex } from "./crypto.js";
import { body, fail, getCookie, json, underQuota } from "./http.js";
import { pageAudio } from "./voices.js";
import { homoCount } from "./homophones.js";
import { orderCount } from "./order.js";
import { isSums } from "./sums.js";
import { FINISHED, pathInfo, pathSteps, sessionPayload, stepParam } from "./missions.js";
import { DAILY, dailyMultSession, dailySession, knownWords, MULT_BOXES, saveEval, saveResults, stickers } from "./results.js";
import { catalog, cleanLang, liveWordIds, wordKey, wordOut } from "./words.js";

// ---------------------------------------------------------------------------
// Accès enfant
// ---------------------------------------------------------------------------
const KID_COOKIE = "cm_kid";
const KID_DAYS = 365;

/**
 * Connexion enfant : le code de famille (dans le lien ou le QR code du guide, gardé ensuite par l'appareil) puis le code
 * de l'enfant. Les faux codes sont comptés par adresse et par famille : deviner un code en images sans connaître la
 * famille ne mène à rien, et personne ne peut bloquer les enfants des autres familles.
 */
export async function kidLogin(request, env) {
  const b = await body(request);
  const ipKey = await limitKey("kid", clientIp(request));
  await takeAttempt(env, ipKey, 10);
  const familyCode = normCode(b.family);
  const family = familyCode.length === FAMILY_LEN
    ? await env.DB.prepare("SELECT id, disabled_at FROM parents WHERE family_code = ?").bind(familyCode).first() : null;
  if (!family) fail(404, "Ce code de famille n'existe pas");
  const familyKey = "kid-family:" + family.id;
  await takeAttempt(env, familyKey, 20);
  const code = normCode(b.code);
  const child = code.length >= 6 && code.length <= 20
    ? await env.DB.prepare("SELECT id, name, avatar, settings FROM children WHERE parent_id = ? AND access_code = ?").bind(family.id, code).first() : null;
  if (!child) fail(401, "Code incorrect");
  // Bon code : l'essai n'est pas compté comme une erreur.
  await giveBackAttempt(env, ipKey, familyKey);
  if (family.disabled_at) fail(403, "Ce code ne marche plus pour l'instant. Demande à ton guide.");
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM kid_sessions WHERE expires_at < ?").bind(Date.now()),
    env.DB.prepare("INSERT INTO kid_sessions (token_hash, child_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), child.id, Date.now() + KID_DAYS * 86400000),
  ]);
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json(childOut(child), 200, {
    "Set-Cookie": `${KID_COOKIE}=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${KID_DAYS * 86400}`,
  });
}

export async function kidLogout(request, env) {
  const token = getCookie(request, KID_COOKIE);
  if (token) await env.DB.prepare("DELETE FROM kid_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": `${KID_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

async function currentKid(request, env) {
  const token = getCookie(request, KID_COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT c.id, c.parent_id, c.name, c.avatar, c.settings FROM kid_sessions k JOIN children c ON c.id = k.child_id
     JOIN parents p ON p.id = c.parent_id
     WHERE k.token_hash = ? AND k.expires_at > ? AND p.disabled_at IS NULL`).bind(await sha256(token), Date.now()).first();
}

/** Missions de l'enfant, pour son accueil : les missions du jour d'abord s'il a des mots ou des calculs à revoir. */
async function kidSessions(db, kid) {
  const { results } = await db.prepare(
    `SELECT s.id, s.name, s.mode, s.level, s.kind, s.config, s.word_ids, s.due_on, s.created_at,
       (SELECT COUNT(DISTINCT r.play_id) FROM word_results r WHERE r.session_id = s.id AND ${FINISHED}) AS plays
     FROM sessions s WHERE s.child_id = ? ORDER BY s.created_at DESC`).bind(kid.id).all();
  const live = await liveWordIds(db, kid.parent_id, results);
  const ds = await dailySession(db, kid);
  const due = JSON.parse(ds.word_ids).length;
  const daily = due ? [{ id: "daily", daily: true, name: "Mission du jour", mode: "immediate", word_count: due, plays: 0, path: await pathInfo(db, ds) }] : [];
  const mults = JSON.parse((await dailyMultSession(db, kid)).config).items.length;
  if (mults) daily.push({ id: "daily-mult", daily: true, kind: "mult", name: "Calculs du jour", mode: "immediate", word_count: mults, plays: 0, path: null });
  const out = await Promise.all(results.map(async (s) => {
    const n = isSums(s.kind) ? JSON.parse(s.config || "{}").count || 10 : s.kind === "read" ? 1 : s.kind === "order" ? orderCount(JSON.parse(s.config || "{}")) : s.kind === "homophones" ? homoCount(JSON.parse(s.config || "{}")) : JSON.parse(s.word_ids || "[]").filter((id) => live.has(id)).length;
    if (!n) return null;
    return { id: s.id, name: s.name, mode: s.mode, level: s.level, kind: s.kind, created_at: s.created_at, due_on: s.due_on || null, plays: s.plays, word_count: n,
      path: await pathInfo(db, { ...s, child_id: kid.id, parent_id: kid.parent_id }) };
  }));
  return daily.concat(out.filter(Boolean));
}

/** Profil de l'enfant tel que son accueil le montre. */
async function kidMe(db, kid) {
  return { ...childOut(kid), owner: await ownerKey(kid.parent_id), stickers: await stickers(db, kid.id), known: await knownWords(db, kid), phrases: await phraseVersions(db, kid.parent_id) };
}

/** Mots gardés sur l'appareil pour La Récré hors connexion : l'appli en tire 10 à chaque partie. */
const OFFLINE_APP_WORDS = 50;

/**
 * Tout ce qu'il faut pour jouer sans internet : profil, missions (chaque étape d'un parcours), mission du jour,
 * La Récré et une réserve de mots. L'appareil le garde et s'en sert quand le réseau ne répond pas.
 */
async function offlinePack(db, kid) {
  const sessions = await kidSessions(db, kid);
  const payloads = {};
  await Promise.all(sessions.map(async (item) => {
    const s = item.daily ? await DAILY[item.id](db, kid)
      : await db.prepare("SELECT * FROM sessions WHERE id = ? AND child_id = ?").bind(item.id, kid.id).first();
    if (!s) return;
    const steps = pathSteps(s) || [];
    const [current, ...each] = await Promise.all([0, ...steps.map((_, i) => i + 1)].map((n) => sessionPayload(db, s, "/api/kid/words", n)));
    payloads[item.id] = { current };
    if (each.length) payloads[item.id].steps = Object.fromEntries(each.map((p, i) => [i + 1, p]));
  }));
  const { results } = await db.prepare("SELECT app_id, off, data FROM child_apps WHERE child_id = ?").bind(kid.id).all();
  const progress = {};
  for (const r of results) { try { progress[r.app_id] = JSON.parse(r.data || "{}"); } catch (_) { progress[r.app_id] = {}; } }
  const now = Date.now();
  await db.prepare("UPDATE children SET synced_at = ? WHERE id = ?").bind(now, kid.id).run();
  return {
    at: now, child_id: kid.id, me: await kidMe(db, kid), sessions, payloads,
    apps: { off: results.filter((r) => r.off).map((r) => r.app_id), progress },
    app_words: await appWords(db, kid, OFFLINE_APP_WORDS),
  };
}

/** Un envoi gardé par l'appareil est rejoué plus tard : il porte depuis combien de temps il attend (played_ago, en ms). */
const MAX_OFFLINE_AGE = 30 * 86400000;
export function playedAt(b) {
  const ago = Number(b && b.played_ago);
  return Number.isFinite(ago) && ago > 0 ? Date.now() - Math.min(ago, MAX_OFFLINE_AGE) : Date.now();
}
export const playedOffline = (b) => Number(b && b.played_ago) > 0;

/**
 * Identifiant d'envoi (send_id) : un même envoi reçu deux fois (réseau coupé avant la réponse) n'est compté qu'une fois.
 * Renvoie vrai si cet envoi est déjà passé.
 */
async function alreadySent(db, kid, b) {
  const id = String((b && b.send_id) || "").slice(0, 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return false;
  const now = Date.now();
  const r = await db.prepare("INSERT OR IGNORE INTO kid_sends (child_id, send_id, created_at) VALUES (?, ?, ?)").bind(kid.id, id, now).run();
  if (!r.meta.changes) return true;
  if (Math.random() < 0.05) await db.prepare("DELETE FROM kid_sends WHERE created_at < ?").bind(now - 2 * MAX_OFFLINE_AGE).run();
  if (playedOffline(b)) await db.prepare("UPDATE children SET synced_at = ? WHERE id = ?").bind(now, kid.id).run();
  return false;
}

/** Si l'envoi échoue, son identifiant est rendu : l'appareil pourra le renvoyer. */
async function forgetSend(db, kid, b) {
  const id = String((b && b.send_id) || "").slice(0, 64);
  if (id) await db.prepare("DELETE FROM kid_sends WHERE child_id = ? AND send_id = ?").bind(kid.id, id).run();
}

/** Routes de l'enfant : ses sessions, le jeu, ses réglages de lecture. Rien d'autre. */
export async function kidRoute(request, seg, m, env) {
  const kid = await currentKid(request, env);
  if (!kid) fail(401, "Non connecté");
  const db = env.DB;
  if (seg[0] === "me" && m === "GET") return json(await kidMe(db, kid));
  if (seg[0] === "settings" && m === "PATCH") {
    const b = await body(request);
    if (await alreadySent(db, kid, b)) return json(childOut(kid).settings);
    delete b.send_id; delete b.played_ago;
    const current = childOut(kid).settings;
    const merged = cleanSettings({ ...current, ...(b || {}) });
    await db.prepare("UPDATE children SET settings = ? WHERE id = ?").bind(JSON.stringify(merged), kid.id).run();
    return json(merged);
  }
  if (seg[0] === "sessions" && seg.length === 1 && m === "GET") return json(await kidSessions(batched(db), kid));
  if (seg[0] === "offline" && seg.length === 1 && m === "GET") return json(await offlinePack(batched(db), kid));
  if (seg[0] === "sessions" && seg[1]) {
    const s = DAILY[seg[1]] ? await DAILY[seg[1]](db, kid)
      : await db.prepare("SELECT * FROM sessions WHERE id = ? AND child_id = ?").bind(seg[1], kid.id).first();
    if (!s) fail(404, "Mission introuvable");
    if (seg.length === 2 && m === "GET") return json(await sessionPayload(db, s, "/api/kid/words", stepParam(request)));
    if ((seg[2] === "results" || seg[2] === "eval") && m === "POST") {
      const b = await body(request);
      if (await alreadySent(db, kid, b)) return json({ ok: true, duplicate: true }, 200);
      try {
        return seg[2] === "results" ? await saveResults(db, s, b) : await saveEval(db, s, b);
      } catch (err) { await forgetSend(db, kid, b); throw err; }
    }
  }
  if (seg[0] === "apps") return kidApps(request, seg.slice(1), m, db, kid);
  if (seg[0] === "phrases" && PHRASE_KEYS.includes(seg[1]) && seg[2] === "audio" && m === "GET") return phraseAudio(request, db, kid.parent_id, seg[1]);
  if (seg[0] === "read-voices" && seg[2] === "audio" && m === "GET") return pageAudio(request, db, kid.parent_id, seg[1]);
  if (seg[0] === "words" && seg[1] && seg[2] === "audio" && m === "GET") {
    const row = await db.prepare("SELECT audio, audio_type FROM words WHERE id = ? AND parent_id = ?").bind(seg[1], kid.parent_id).first();
    if (!row || !row.audio) fail(404, "Pas d'enregistrement");
    return withRange(request, new Response(new Uint8Array(row.audio), {
      headers: audioHeaders(row.audio_type),
    }));
  }
  fail(404, "Route inconnue");
}

// ---------------------------------------------------------------------------
// La Récré : applis de jeu en accès libre, à part des missions.
// Le catalogue des applis est côté app (public/apps/). Le serveur ne connaît que leurs identifiants :
// une appli ajoutée par un contributeur n'a rien à changer ici.
// ---------------------------------------------------------------------------
const MAX_APPS_PER_CHILD = 100;
const MAX_APP_DATA = 8000; // caractères de JSON : de quoi garder un jardin, pas plus
const APP_WORDS = 10; // mots donnés à une appli pour une partie

export function cleanAppId(v) {
  const id = String(v || "");
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(id)) fail(400, "Appli inconnue");
  return id;
}

export async function ensureAppRow(db, childId, app) {
  const row = await db.prepare("SELECT off FROM child_apps WHERE child_id = ? AND app_id = ?").bind(childId, app).first();
  if (row) return row;
  await underQuota(db, "SELECT COUNT(*) AS n FROM child_apps WHERE child_id = ?", childId, MAX_APPS_PER_CHILD, "Trop d'applis pour cet enfant");
  await db.prepare("INSERT OR IGNORE INTO child_apps (child_id, app_id) VALUES (?, ?)").bind(childId, app).run();
  return { off: 0 };
}

export async function childApps(db, childId) {
  const { results } = await db.prepare("SELECT app_id, off, opens, items, updated_at FROM child_apps WHERE child_id = ?").bind(childId).all();
  return results.map((r) => ({ app_id: r.app_id, off: !!r.off, opens: r.opens, items: r.items, updated_at: r.updated_at }));
}

/**
 * Mots pour une partie : ceux des missions de l'enfant (et de ses révisions), dans sa langue, tirés au hasard.
 * S'il en a trop peu, on complète avec les mots de départ du premier niveau (CP, ou Reception en anglais).
 */
async function appWords(db, kid, count = APP_WORDS) {
  const lang = cleanLang(childOut(kid).settings.lang || "fr");
  const { results: sessions } = await db.prepare("SELECT word_ids FROM sessions WHERE child_id = ? AND (kind IS NULL OR kind <> 'mult')").bind(kid.id).all();
  const ids = new Set();
  for (const s of sessions) for (const id of JSON.parse(s.word_ids || "[]")) ids.add(id);
  const { results: boxes } = await db.prepare(`SELECT word_id FROM word_boxes WHERE child_id = ? AND NOT (${MULT_BOXES})`).bind(kid.id).all();
  for (const b of boxes) ids.add(b.word_id);
  let words = [];
  if (ids.size) {
    const { results } = await db.prepare(
      `SELECT id, text, lang, silent, audio_v, (audio IS NOT NULL) AS has_audio FROM words
       WHERE +parent_id = ? AND lang = ? AND id IN (SELECT value FROM json_each(?))`).bind(kid.parent_id, lang, JSON.stringify([...ids].slice(0, 500))).all();
    words = results.map(wordOut);
  }
  const pick = (list, n) => list.map((w) => [Math.random(), w]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
  words = pick(words, count);
  if (words.length < count) {
    const level = lang === "en" ? "Reception" : "CP";
    const have = new Set(words.map((w) => wordKey(w.text, w.lang)));
    const extra = catalog().list.filter((c) => c.lang === lang && c.tags.includes(level) && !have.has(c.key));
    words = words.concat(pick(extra, count - words.length).map((c) => ({ id: c.id, text: c.text, lang: c.lang, silent: c.silent, has_audio: false, audio_v: null })));
  }
  return { lang, words };
}

async function kidApps(request, seg, m, db, kid) {
  if (seg.length === 0 && m === "GET") {
    const { results } = await db.prepare("SELECT app_id, off, data FROM child_apps WHERE child_id = ?").bind(kid.id).all();
    const progress = {};
    for (const r of results) { try { progress[r.app_id] = JSON.parse(r.data || "{}"); } catch (_) { progress[r.app_id] = {}; } }
    return json({ off: results.filter((r) => r.off).map((r) => r.app_id), progress });
  }
  if (seg.length === 1 && seg[0] === "words" && m === "GET") return json(await appWords(db, kid));
  if (seg.length === 1 && m === "PUT") {
    const app = cleanAppId(seg[0]);
    const row = await ensureAppRow(db, kid.id, app);
    if (row.off) fail(403, "Cette appli n'est pas installée");
    const b = await body(request);
    if (await alreadySent(db, kid, b)) return json({ ok: true, duplicate: true });
    const sets = ["updated_at = ?"], args = [playedAt(b)];
    if (b.data !== undefined) {
      const data = JSON.stringify(typeof b.data === "object" && b.data && !Array.isArray(b.data) ? b.data : {});
      if (data.length > MAX_APP_DATA) fail(413, "Trop de données pour cette appli");
      sets.push("data = ?"); args.push(data);
    }
    if (b.opened) sets.push("opens = opens + 1");
    const items = Math.max(0, Math.min(50, Number(b.items) | 0));
    if (items) { sets.push("items = items + ?"); args.push(items); }
    try {
      await db.prepare(`UPDATE child_apps SET ${sets.join(", ")} WHERE child_id = ? AND app_id = ?`).bind(...args, kid.id, app).run();
    } catch (err) { await forgetSend(db, kid, b); throw err; }
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}
