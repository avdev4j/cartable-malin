/* Résultats d'une partie, ressenti, boîtes de révision et missions du jour. */
import { fail, json } from "./http.js";
import { playedAt, playedOffline } from "./kid.js";
import { pathSteps, startOfDay, stepSession } from "./missions.js";
import { homoQuestion } from "../public/js/homophones.js";
import { orderText } from "./order.js";
import { parseSum, sumText } from "./sums.js";
import { ownWordIds } from "./words.js";

/**
 * Réponses gardées par compte et par jour. L'offre gratuite permet 100 000 lignes écrites par jour pour toute l'app, et
 * une réponse en prend 5 ou 6 : sans limite, un seul compte pourrait arrêter l'app pour tous jusqu'au lendemain.
 * Une classe de 30 enfants qui font chacun 100 mots en garde 3 000.
 */
const ANSWERS_PER_DAY = 5000;

/** Compte n réponses de plus pour aujourd'hui, en une seule requête. Au-delà de la limite, rien n'est écrit. */
async function countAnswers(db, parentId, n) {
  if (!n) return;
  const now = Date.now(), midnight = (Math.floor(now / 86400000) + 1) * 86400000; // le quota de Cloudflare repart à 0 h UTC
  const row = await db.prepare(
    `INSERT INTO attempts (key, count, reset_at) VALUES (?1, ?2, ?3)
     ON CONFLICT(key) DO UPDATE SET count = CASE WHEN reset_at <= ?4 THEN ?2 ELSE count + ?2 END, reset_at = ?3
       WHERE reset_at <= ?4 OR count + ?2 <= ?5
     RETURNING count`).bind("answers:" + parentId, n, midnight, now, ANSWERS_PER_DAY).first();
  // 429 : l'appareil de l'enfant garde l'envoi et le renvoie plus tard, avec la date de la partie.
  if (!row) fail(429, "Ce compte a gardé 5 000 réponses aujourd'hui, c'est le maximum. Les suivantes pourront être gardées demain.");
}

export async function saveResults(db, s, b) {
  // Parcours : on garde le numéro d'étape ; seule la dernière (le mot écrit en entier) fait changer les boîtes.
  let steps = pathSteps(s);
  // Mission du jour jouée hors connexion : elle a pu changer depuis (de nouveaux mots à revoir). On garde les étapes
  // telles que l'enfant les a jouées : leur nombre et la façon de jouer de celle-ci.
  const daily = s.daily && b.daily_path && Number(b.daily_path.total) >= 2 && Number(b.daily_path.total) <= 5
    && ["choose", "missing", "spell"].includes(b.daily_path.kind) ? b.daily_path : null;
  if (daily) steps = Array.from({ length: Number(daily.total) }, () => ({ kind: daily.kind, level: s.level }));
  const step = steps ? Math.max(1, Math.min(steps.length, Number(b.step) | 0 || 1)) : null;
  if (steps) s = daily ? { ...s, kind: daily.kind } : stepSession(s, steps, step);
  const moveBoxes = !steps || step === steps.length;
  const words = await ownWordIds(db, s.parent_id, Array.isArray(b.words) ? b.words.slice(0, 200) : []);
  await countAnswers(db, s.parent_id, words.length);
  const now = playedAt(b);
  const offline = playedOffline(b) ? 1 : 0;
  const listId = String(b.list_id || "").slice(0, 64);
  const playId = String(b.play_id || "").slice(0, 64) || null;
  const ops = [];
  const sticker = await stickers(db, s.child_id);
  const config = JSON.parse(s.config || "{}");
  const hole = s.kind === "mult" && config.hole === true; // tables à trou : « 7 × ? = 56 »
  words.forEach((w, i) => {
    if (s.kind === "read" && w.word_id === "read") {
      // Lecture d'un texte : une ligne par lecture, avec les mots que l'enfant a fait lire à voix haute.
      const heard = Array.isArray(w.heard) ? [...new Set(w.heard.map((x) => String(x).slice(0, 40)))].slice(0, 60) : [];
      ops.push(db.prepare(
        `INSERT INTO word_results (id, session_id, child_id, list_id, word_id, success, attempts, created_at,
           play_id, answer, hints, session_name, list_name, mode, level, skipped, item, offline)
         VALUES (?, ?, ?, ?, 'read', 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`)
        .bind(crypto.randomUUID(), s.id, s.child_id, listId, now + i, playId, heard.join(", ").slice(0, 400) || null,
          heard.length, s.name, String(b.list_name || "").slice(0, 60), s.mode, s.level, "📖", offline));
      return;
    }
    const sum = parseSum(w.word_id);
    const phrase = s.kind === "order" ? orderText(config, w.word_id, w.text) : s.kind === "homophones" ? homoQuestion(String(w.word_id))?.text : null;
    if (sum || phrase) {
      // Exercice qui n'est pas un mot : l'énoncé (ou la phrase) est gardé tel quel.
      ops.push(db.prepare(
        `INSERT INTO word_results (id, session_id, child_id, list_id, word_id, success, attempts, created_at,
           play_id, answer, hints, session_name, list_name, mode, level, skipped, item, offline)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), s.id, s.child_id, listId, String(w.word_id), w.success ? 1 : 0,
          Math.max(1, Math.min(99, Number(w.attempts) | 0)), now + i, playId,
          typeof w.answer === "string" ? w.answer.slice(0, phrase ? 200 : 20) : null, phrase ? Math.max(0, Math.min(99, Number(w.hints) | 0)) : 0, s.name, String(b.list_name || "").slice(0, 60),
          s.mode, s.level, w.skipped ? 1 : 0, phrase || sumText(sum, hole), offline));
      return;
    }
    ops.push(db.prepare(
      `INSERT INTO word_results (id, session_id, child_id, list_id, word_id, success, attempts, created_at,
         play_id, answer, hints, session_name, list_name, mode, level, skipped, step, offline)
       SELECT ?, ?, ?, ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM words WHERE id = ? AND parent_id = ?`)
      .bind(crypto.randomUUID(), s.id, s.child_id, listId, w.success ? 1 : 0,
        Math.max(1, Math.min(99, Number(w.attempts) | 0)), now + i, // +i : garde l'ordre des mots
        playId, typeof w.answer === "string" ? w.answer.slice(0, 80) : null,
        Math.max(0, Math.min(99, Number(w.hints) | 0)), s.name, String(b.list_name || "").slice(0, 60), s.mode, s.level,
        w.skipped ? 1 : 0, step, offline, String(w.word_id || ""), s.parent_id));
  });
  // « Le bon mot parmi 3 » ou les syllabes seuls : plus facile que d'écrire le mot, il ne monte pas de boîte (un échec le fait redescendre).
  if (moveBoxes) {
    // Seulement les mots du guide : un identifiant inventé ne crée pas de ligne dans les boîtes.
    const sent = [...new Set(words.map((w) => String(w.word_id || "")).filter((id) => id && !parseSum(id)))].slice(0, 200);
    const { results: mine } = sent.length ? await db.prepare("SELECT id FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))")
      .bind(s.parent_id, JSON.stringify(sent)).all() : { results: [] };
    const owned = new Set(mine.map((r) => r.id));
    ops.push(...(await boxUpdates(db, s.child_id, words.filter((w) => owned.has(String(w.word_id || ""))), now, { promote: !["choose", "syllables"].includes(s.kind) })));
    ops.push(...(await boxUpdates(db, s.child_id, worstByMult(words), now)));
  }
  if (ops.length) await db.batch(ops);
  // Un autocollant par jour où l'enfant joue (la régularité, pas la note).
  return json({ ok: true, sticker: { days: sticker.today ? sticker.days : sticker.days + 1, new: !sticker.today && ops.length > 0 } }, 201);
}

/** Le jour d'une réponse (heure de Paris, à peu près), en SQL. */
export const PLAY_DAY = "date((created_at + 3600000) / 1000, 'unixepoch')";
/** Jours où l'enfant a joué, y compris avant une remise à zéro (play_days) : un autocollant par jour. */
export async function stickers(db, childId) {
  const { results } = await db.prepare(
    `SELECT ${PLAY_DAY} AS d FROM word_results WHERE child_id = ?1 UNION SELECT day FROM play_days WHERE child_id = ?1 ORDER BY d DESC LIMIT 1000`)
    .bind(childId).all();
  const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  return { days: results.length, today: results.length > 0 && results[0].d === today };
}

// ---------------------------------------------------------------------------
// Boîtes de révision et mission du jour
// ---------------------------------------------------------------------------
/** Jours avant de revoir un mot, selon sa boîte (1 à 5). */
const BOX_DAYS = [0, 1, 2, 4, 8, 16];
export const DAILY_MAX = 10;

/** Réussi du premier coup sans aide : boîte suivante. Réussi avec de l'aide : même boîte. Raté ou passé : boîte 1. */
async function boxUpdates(db, childId, words, now, { promote = true } = {}) {
  const ids = [...new Set(words.map((w) => String(w.word_id || "")).filter(Boolean))].slice(0, 100);
  if (!ids.length) return [];
  const { results } = await db.prepare("SELECT word_id, box FROM word_boxes WHERE child_id = ? AND word_id IN (SELECT value FROM json_each(?))")
    .bind(childId, JSON.stringify(ids)).all();
  const boxes = new Map(results.map((r) => [r.word_id, r.box]));
  return words.filter((w) => ids.includes(String(w.word_id))).map((w) => {
    const id = String(w.word_id);
    const before = boxes.get(id) || 1; // un nouveau mot part de la boîte 1
    const clean = w.success && !w.skipped && (Number(w.attempts) | 0) <= 1 && !(Number(w.hints) | 0);
    const box = !w.success || w.skipped ? 1 : clean && promote ? Math.min(5, before + 1) : Math.max(1, before);
    boxes.set(id, box);
    return db.prepare(
      `INSERT INTO word_boxes (child_id, word_id, box, due_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(child_id, word_id) DO UPDATE SET box = excluded.box, due_at = excluded.due_at, updated_at = excluded.updated_at`)
      .bind(childId, id, box, startOfDay(now) + BOX_DAYS[box] * 86400000, now);
  });
}

/** Une mission de tables peut poser deux fois le même calcul : pour sa boîte, on garde la moins bonne des réponses. */
function worstByMult(words) {
  const rank = (w) => (!w.success || w.skipped ? 0 : (Number(w.attempts) | 0) > 1 ? 1 : 2);
  const worst = new Map();
  for (const w of words) {
    if (!parseSum(w.word_id)) continue;
    const seen = worst.get(w.word_id);
    if (!seen || rank(w) < rank(seen)) worst.set(w.word_id, w);
  }
  return [...worst.values()];
}

/** Dans word_boxes, un calcul est rangé sous son identifiant (« mult:7x8 », « calc:12-5 »), un mot sous le sien. */
export const MULT_BOXES = "((word_id >= 'mult:' AND word_id < 'mult;') OR (word_id >= 'calc:' AND word_id < 'calc;'))";

/** Mots à revoir aujourd'hui pour un enfant (les plus fragiles d'abord). */
async function dueWords(db, child, limit = DAILY_MAX) {
  const { results } = await db.prepare(
    `SELECT w.id, w.text, w.lang, w.silent, w.graphemes, w.audio_v, (w.audio IS NOT NULL) AS has_audio, b.box
     FROM word_boxes b JOIN words w ON w.id = b.word_id
     WHERE b.child_id = ? AND w.parent_id = ? AND b.due_at <= ? ORDER BY b.box, b.due_at LIMIT ?`)
    .bind(child.id, child.parent_id, Date.now(), limit).all();
  return results;
}

/** Mots que l'enfant connaît bien (boîte 4 ou plus) : montrés dans son espace, pour voir ses progrès. */
export async function knownWords(db, child) {
  const { results } = await db.prepare(
    `SELECT w.text FROM word_boxes b JOIN words w ON w.id = b.word_id
     WHERE b.child_id = ? AND w.parent_id = ? AND b.box >= 4 ORDER BY b.updated_at DESC LIMIT 200`)
    .bind(child.id, child.parent_id).all();
  return results.map((r) => r.text);
}

/** Mots encore fragiles (boîtes 1 et 2) : dans la mission du jour, ils passent par les étapes avec aides. */
export const FRAGILE_BOX = 2;
/** Mission du jour en 3 étapes : moins de mots, pour que la séance reste courte. */
export const DAILY_PATH_MAX = 8;

/**
 * La mission du jour : une mission virtuelle, faite des mots à revoir aujourd'hui.
 * S'il y a des mots fragiles, c'est un parcours : le bon mot parmi 3 et lettres manquantes pour eux,
 * puis tous les mots à recomposer en entier.
 */
export async function dailySession(db, child) {
  const last = await db.prepare("SELECT level FROM sessions WHERE child_id = ? AND kind IN ('spell', 'missing') ORDER BY created_at DESC LIMIT 1").bind(child.id).first();
  const level = last ? last.level : "normal";
  // Une seule langue : celle du mot le plus fragile. Les mots de l'autre langue attendent une prochaine mission du jour.
  let words = await dueWords(db, child, DAILY_MAX * 3);
  words = words.filter((w) => (w.lang || "fr") === (words[0]?.lang || "fr")).slice(0, DAILY_MAX);
  const fragile = words.some((w) => w.box <= FRAGILE_BOX);
  if (fragile) words = words.slice(0, DAILY_PATH_MAX); // les plus fragiles d'abord
  const ids = words.map((w) => w.id);
  const weak = words.filter((w) => w.box <= FRAGILE_BOX).map((w) => w.id);
  return {
    id: "daily", daily: true, parent_id: child.parent_id, child_id: child.id, name: "Mission du jour", mode: "immediate",
    kind: "spell", level, review: 0, article: 0, word_ids: JSON.stringify(ids),
    steps: fragile ? [
      { kind: "choose", level: "help", word_ids: weak },
      { kind: "missing", level: "help", word_ids: weak },
      { kind: "spell", level, word_ids: ids },
    ] : [],
  };
}

/**
 * Les calculs du jour : une mission virtuelle à part de celle des mots (une mission ne mélange pas mots et calcul).
 * Les façons de jouer sont celles de la dernière mission de calcul de l'enfant.
 */
export async function dailyMultSession(db, child) {
  const { results } = await db.prepare(
    `SELECT word_id FROM word_boxes WHERE child_id = ? AND ${MULT_BOXES} AND due_at <= ? ORDER BY box, due_at LIMIT ?`)
    .bind(child.id, Date.now(), DAILY_MAX).all();
  const items = results.map((r) => parseSum(r.word_id)).filter(Boolean);
  const last = items.length
    ? await db.prepare("SELECT config FROM sessions WHERE child_id = ? AND kind IN ('mult', 'calc') ORDER BY created_at DESC LIMIT 1").bind(child.id).first() : null;
  const { mult_mode, mult_steps, mult_order, hole } = JSON.parse((last && last.config) || "{}");
  return {
    id: "daily-mult", daily: true, parent_id: child.parent_id, child_id: child.id, name: "Calculs du jour", mode: "immediate",
    kind: "mult", level: "normal", review: 0, article: 0, word_ids: "[]", steps: [],
    config: JSON.stringify({ items, mult_mode, mult_steps, mult_order, hole }),
  };
}

/** Missions virtuelles, par identifiant : les mots à revoir et les calculs à revoir. */
export const DAILY = Object.assign(Object.create(null), { daily: dailySession, "daily-mult": dailyMultSession });

export async function saveEval(db, s, b) {
  const level = Number(b.level);
  if (!Number.isInteger(level) || level < 1 || level > 5) fail(400, "Niveau invalide");
  await countAnswers(db, s.parent_id, 1);
  await db.prepare("INSERT INTO evals (id, session_id, child_id, level, created_at, play_id) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), s.id, s.child_id, level, playedAt(b), String(b.play_id || "").slice(0, 64) || null).run();
  return json({ ok: true }, 201);
}
