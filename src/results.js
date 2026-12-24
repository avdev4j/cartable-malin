/* Results of a game, feelings, review boxes and today's missions. */
import { playDay, summarize } from "./daystats.js";
import { fail, json } from "./http.js";
import { playedAt, playedOffline } from "./kid.js";
import { pathSteps, startOfDay, stepSession } from "./missions.js";
import { homoQuestion } from "../public/js/homophones.js";
import { orderText } from "./order.js";
import { parseSum, sumText } from "./sums.js";
import { ownWordIds } from "./words.js";

/**
 * Answers kept per account and per day. The free plan allows 100,000 rows written per day for the whole app, and
 * one answer takes 5 or 6: without a limit, a single account could stop the app for everyone until the next day.
 * A class of 30 children who each do 200 words keeps 6,000.
 */
const ANSWERS_PER_DAY = 8000;

/** Counts n more answers for today, in a single query. Above the limit, nothing is written. */
async function countAnswers(db, parentId, n) {
  if (!n) return;
  const now = Date.now(), midnight = (Math.floor(now / 86400000) + 1) * 86400000; // Cloudflare's quota starts again at midnight UTC
  const row = await db.prepare(
    `INSERT INTO attempts (key, count, reset_at) VALUES (?1, ?2, ?3)
     ON CONFLICT(key) DO UPDATE SET count = CASE WHEN reset_at <= ?4 THEN ?2 ELSE count + ?2 END, reset_at = ?3
       WHERE reset_at <= ?4 OR count + ?2 <= ?5
     RETURNING count`).bind("answers:" + parentId, n, midnight, now, ANSWERS_PER_DAY).first();
  // 429: the child's device keeps the item and sends it again later, with the date of the game.
  if (!row) fail(429, "Ce compte a gardé 8 000 réponses aujourd'hui, c'est le maximum. Les suivantes pourront être gardées demain.");
}

export async function saveResults(db, s, b) {
  // Path: we keep the step number; only the last one (the word written in full) changes the boxes.
  let steps = pathSteps(s);
  // Today's mission played offline: it may have changed since (new words to review). We keep the steps
  // as the child played them: how many there were and the way to play this one.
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
  const ops = [], ids = [];
  const newId = () => { const id = crypto.randomUUID(); ids.push(id); return id; };
  const sticker = await stickers(db, s.child_id);
  const config = JSON.parse(s.config || "{}");
  const hole = s.kind === "mult" && config.hole === true; // tables with a gap: « 7 × ? = 56 »
  words.forEach((w, i) => {
    if (s.kind === "read" && w.word_id === "read") {
      // Reading a text: one row per reading, with the words the child had read aloud.
      const heard = Array.isArray(w.heard) ? [...new Set(w.heard.map((x) => String(x).slice(0, 40)))].slice(0, 60) : [];
      ops.push(db.prepare(
        `INSERT INTO word_results (id, session_id, child_id, list_id, word_id, success, attempts, created_at,
           play_id, answer, hints, session_name, list_name, mode, level, skipped, item, offline)
         VALUES (?, ?, ?, ?, 'read', 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`)
        .bind(newId(), s.id, s.child_id, listId, now + i, playId, heard.join(", ").slice(0, 400) || null,
          heard.length, s.name, String(b.list_name || "").slice(0, 60), s.mode, s.level, "📖", offline));
      return;
    }
    const sum = parseSum(w.word_id);
    const phrase = s.kind === "order" ? orderText(config, w.word_id, w.text) : s.kind === "homophones" ? homoQuestion(String(w.word_id))?.text : null;
    if (sum || phrase) {
      // Exercise that is not a word: the question (or the sentence) is kept as is.
      ops.push(db.prepare(
        `INSERT INTO word_results (id, session_id, child_id, list_id, word_id, success, attempts, created_at,
           play_id, answer, hints, session_name, list_name, mode, level, skipped, item, offline)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(newId(), s.id, s.child_id, listId, String(w.word_id), w.success ? 1 : 0,
          Math.max(1, Math.min(99, Number(w.attempts) | 0)), now + i, playId,
          typeof w.answer === "string" ? w.answer.slice(0, phrase ? 200 : 20) : null, phrase ? Math.max(0, Math.min(99, Number(w.hints) | 0)) : 0, s.name, String(b.list_name || "").slice(0, 60),
          s.mode, s.level, w.skipped ? 1 : 0, phrase || sumText(sum, hole), offline));
      return;
    }
    ops.push(db.prepare(
      `INSERT INTO word_results (id, session_id, child_id, list_id, word_id, success, attempts, created_at,
         play_id, answer, hints, session_name, list_name, mode, level, skipped, step, offline)
       SELECT ?, ?, ?, ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM words WHERE id = ? AND parent_id = ?`)
      .bind(newId(), s.id, s.child_id, listId, w.success ? 1 : 0,
        Math.max(1, Math.min(99, Number(w.attempts) | 0)), now + i, // +i: keeps the order of the words
        playId, typeof w.answer === "string" ? w.answer.slice(0, 80) : null,
        Math.max(0, Math.min(99, Number(w.hints) | 0)), s.name, String(b.list_name || "").slice(0, 60), s.mode, s.level,
        w.skipped ? 1 : 0, step, offline, String(w.word_id || ""), s.parent_id));
  });
  if (ids.length) ops.push(...summarize(db, { child: s.child_id, session: s.id, playId, step, ids }));
  // "The right word out of 3" or syllables alone: easier than writing the word, it does not move up a box (a failure moves it down).
  if (moveBoxes) {
    // Only the guide's words: a made-up id does not create a row in the boxes.
    const sent = [...new Set(words.map((w) => String(w.word_id || "")).filter((id) => id && !parseSum(id)))].slice(0, 200);
    const { results: mine } = sent.length ? await db.prepare("SELECT id FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))")
      .bind(s.parent_id, JSON.stringify(sent)).all() : { results: [] };
    const owned = new Set(mine.map((r) => r.id));
    ops.push(...(await boxUpdates(db, s.child_id, words.filter((w) => owned.has(String(w.word_id || ""))), now, { promote: !["choose", "syllables"].includes(s.kind) })));
    ops.push(...(await boxUpdates(db, s.child_id, worstByMult(words), now)));
  }
  if (ops.length) await db.batch(ops);
  // One sticker per day the child plays (playing regularly, not the score).
  return json({ ok: true, sticker: { days: sticker.today ? sticker.days : sticker.days + 1, new: !sticker.today && ops.length > 0 } }, 201);
}

/** Days the child played, including before a reset: one sticker per day. */
export async function stickers(db, childId) {
  const { results } = await db.prepare("SELECT day FROM play_days WHERE child_id = ? ORDER BY day DESC LIMIT 1000").bind(childId).all();
  return { days: results.length, today: results.length > 0 && results[0].day === playDay(Date.now()) };
}

// ---------------------------------------------------------------------------
// Review boxes and today's mission
// ---------------------------------------------------------------------------
/** Days before a word is reviewed again, depending on its box (1 to 5). */
const BOX_DAYS = [0, 1, 2, 4, 8, 16];
export const DAILY_MAX = 10;

/** Right on the first try without help: next box. Right with help: same box. Missed or skipped: box 1. */
async function boxUpdates(db, childId, words, now, { promote = true } = {}) {
  const ids = [...new Set(words.map((w) => String(w.word_id || "")).filter(Boolean))].slice(0, 100);
  if (!ids.length) return [];
  const { results } = await db.prepare("SELECT word_id, box FROM word_boxes WHERE child_id = ? AND word_id IN (SELECT value FROM json_each(?))")
    .bind(childId, JSON.stringify(ids)).all();
  const boxes = new Map(results.map((r) => [r.word_id, r.box]));
  return words.filter((w) => ids.includes(String(w.word_id))).map((w) => {
    const id = String(w.word_id);
    const before = boxes.get(id) || 1; // a new word starts from box 1
    const clean = w.success && !w.skipped && (Number(w.attempts) | 0) <= 1 && !(Number(w.hints) | 0);
    const box = !w.success || w.skipped ? 1 : clean && promote ? Math.min(5, before + 1) : Math.max(1, before);
    boxes.set(id, box);
    return db.prepare(
      `INSERT INTO word_boxes (child_id, word_id, box, due_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(child_id, word_id) DO UPDATE SET box = excluded.box, due_at = excluded.due_at, updated_at = excluded.updated_at`)
      .bind(childId, id, box, startOfDay(now) + BOX_DAYS[box] * 86400000, now);
  });
}

/** A tables mission can ask the same sum twice: for its box, we keep the worst of the answers. */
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

/** In word_boxes, a sum is stored under its id ("mult:7x8", "calc:12-5"), a word under its own. */
export const MULT_BOXES = "((word_id >= 'mult:' AND word_id < 'mult;') OR (word_id >= 'calc:' AND word_id < 'calc;'))";

/** Words to review today for a child (the weakest first). */
async function dueWords(db, child, limit = DAILY_MAX) {
  const { results } = await db.prepare(
    `SELECT w.id, w.text, w.lang, w.silent, w.graphemes, w.audio_v, (w.audio IS NOT NULL) AS has_audio, b.box
     FROM word_boxes b JOIN words w ON w.id = b.word_id
     WHERE b.child_id = ? AND w.parent_id = ? AND b.due_at <= ? ORDER BY b.box, b.due_at LIMIT ?`)
    .bind(child.id, child.parent_id, Date.now(), limit).all();
  return results;
}

/** Words the child knows well (box 4 or above): shown in their area, to see their progress. */
export async function knownWords(db, child) {
  const { results } = await db.prepare(
    `SELECT w.text FROM word_boxes b JOIN words w ON w.id = b.word_id
     WHERE b.child_id = ? AND w.parent_id = ? AND b.box >= 4 ORDER BY b.updated_at DESC LIMIT 200`)
    .bind(child.id, child.parent_id).all();
  return results.map((r) => r.text);
}

/** Words that are still weak (boxes 1 and 2): in today's mission, they go through the steps with help. */
export const FRAGILE_BOX = 2;
/** Today's mission in 3 steps: fewer words, so that the sitting stays short. */
export const DAILY_PATH_MAX = 8;

/**
 * Today's mission: a virtual mission, made of the words to review today.
 * If some words are weak, it is a path: the right word out of 3 and missing letters for them,
 * then all the words to build in full.
 */
export async function dailySession(db, child) {
  const last = await db.prepare("SELECT level FROM sessions WHERE child_id = ? AND kind IN ('spell', 'missing') ORDER BY created_at DESC LIMIT 1").bind(child.id).first();
  const level = last ? last.level : "normal";
  // A single language: that of the weakest word. The other language's words wait for another day's mission.
  let words = await dueWords(db, child, DAILY_MAX * 3);
  words = words.filter((w) => (w.lang || "fr") === (words[0]?.lang || "fr")).slice(0, DAILY_MAX);
  const fragile = words.some((w) => w.box <= FRAGILE_BOX);
  if (fragile) words = words.slice(0, DAILY_PATH_MAX); // the weakest first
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
 * Today's sums: a virtual mission separate from the words' one (a mission does not mix words and sums).
 * The ways to play are those of the child's last sums mission.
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

/** Virtual missions, by id: the words to review and the sums to review. */
export const DAILY = Object.assign(Object.create(null), { daily: dailySession, "daily-mult": dailyMultSession });

export async function saveEval(db, s, b) {
  const level = Number(b.level);
  if (!Number.isInteger(level) || level < 1 || level > 5) fail(400, "Niveau invalide");
  await countAnswers(db, s.parent_id, 1);
  await db.prepare("INSERT INTO evals (id, session_id, child_id, level, created_at, play_id) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), s.id, s.child_id, level, playedAt(b), String(b.play_id || "").slice(0, 64) || null).run();
  return json({ ok: true }, 201);
}
