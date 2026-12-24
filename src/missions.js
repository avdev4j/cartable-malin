/* Missions: content to play, paths, tables, reading, checks before saving. */
import { cleanText, readPages } from "../public/js/sentence.js";
import { phraseVersions } from "./audio.js";
import { batched } from "./batched.js";
import { childOut } from "./children.js";
import { PLAYS } from "./daystats.js";
import { body, cleanName, fail, json, underQuota } from "./http.js";
import { homoConfig, homoItems } from "./homophones.js";
import { orderConfig, orderItems } from "./order.js";
import { saveEval, saveResults } from "./results.js";
import { isSums, multSteps, sumConfig, sumQuestions } from "./sums.js";
import { dropUnusedVoices, pageVoices } from "./voices.js";
import { liveWordIds, materialize, wordOut } from "./words.js";

const MAX_SESSIONS = 2000;

/** The guide's missions: list, creation, change, game played from their area. */
export async function sessionsRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg.length === 1 && m === "GET") {
    const { results } = await db.prepare(
      `SELECT s.id, s.child_id, s.name, s.mode, s.level, s.review, s.article, s.kind, s.config, s.word_ids, s.due_on, s.group_id, s.created_at,
         ${PLAYS} AS plays
       FROM sessions s WHERE s.parent_id = ? ORDER BY s.created_at DESC`).bind(pid).all();
    const live = await liveWordIds(db, pid, results); // ignores deleted words
    const paths = batched(db);
    return json(await Promise.all(results.map(async (s) => ({ ...s, config: JSON.parse(s.config || "{}"), word_ids: JSON.parse(s.word_ids || "[]").filter((id) => live.has(id)),
      path: s.kind === "path" ? await pathInfo(paths, { ...s, parent_id: pid }) : null }))));
  }
  if (seg.length === 1 && m === "POST") {
    const b = await body(request);
    // Several children: the same mission for each, created in one go.
    const kids = Array.isArray(b.child_ids) && b.child_ids.length ? await ownChildren(db, pid, b.child_ids) : null;
    const v = await validSession(db, parent, kids ? { ...b, child_id: kids[0] } : b);
    const all = kids || [v.child_id];
    await underQuota(db, "SELECT COUNT(*) AS n FROM sessions WHERE parent_id = ?", pid, MAX_SESSIONS - all.length + 1, "Tu as déjà 2 000 missions : supprime les anciennes pour en créer");
    const rows = all.map((child) => [crypto.randomUUID(), child, JSON.stringify(configFor(v, b.formats, child))]);
    await db.prepare(`INSERT INTO sessions (id, parent_id, child_id, name, mode, level, review, article, kind, config, word_ids, due_on, group_id, created_at)
        SELECT json_extract(value, '$[0]'), ?, json_extract(value, '$[1]'), ?, ?, ?, ?, ?, ?, json_extract(value, '$[2]'), ?, ?, ?, ? FROM json_each(?)`)
      .bind(pid, v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.word_ids), v.due_on ?? null, rows.length > 1 ? crypto.randomUUID() : null, Date.now(), JSON.stringify(rows)).run();
    return json({ id: rows[0][0], ids: rows.map(([id]) => id) }, 201);
  }
  const s = await db.prepare("SELECT * FROM sessions WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
  if (!s) fail(404, "Mission introuvable");
  if (seg.length === 2 && m === "GET") return json(await sessionPayload(db, s, "/api/words", stepParam(request)));
  if (seg.length === 2 && m === "PATCH") {
    const b = await body(request);
    const v = await validSession(db, parent, b);
    if (b.group === true && s.group_id) {
      const taken = v.child_id !== s.child_id && await db.prepare("SELECT id FROM sessions WHERE group_id = ? AND parent_id = ? AND child_id = ?").bind(s.group_id, pid, v.child_id).first();
      if (taken) fail(400, "Cet enfant a déjà cette mission");
      // The other children's missions change too. In a text to read, each keeps their own layout, with only what has just changed.
      const config = JSON.stringify(v.config);
      const read = v.kind === "read" && s.kind === "read";
      const old = read ? readFormat(JSON.parse(s.config || "{}").format) : {};
      const changed = JSON.stringify(read ? Object.fromEntries(Object.entries(v.config.format).filter(([k, x]) => x !== old[k])) : {});
      await db.batch([
        db.prepare(`UPDATE sessions SET name = ?, mode = ?, level = ?, review = ?, article = ?, kind = ?, word_ids = ?, due_on = ?,
            config = CASE WHEN ? THEN json_set(?, '$.format', json(json_patch(json_extract(config, '$.format'), ?))) ELSE ? END WHERE group_id = ? AND parent_id = ?`)
          .bind(v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.word_ids), v.due_on === undefined ? s.due_on : v.due_on, read ? 1 : 0, config, changed, config, s.group_id, pid),
        db.prepare("UPDATE sessions SET child_id = ? WHERE id = ?").bind(v.child_id, s.id),
      ]);
      if (s.kind === "read") await dropUnusedVoices(db, pid);
      return json({ ok: true });
    }
    // Changed for a single child: it no longer follows the others' (group_id).
    await db.prepare("UPDATE sessions SET group_id = NULL, child_id = ?, name = ?, mode = ?, level = ?, review = ?, article = ?, kind = ?, config = ?, word_ids = ?, due_on = ? WHERE id = ?")
      .bind(v.child_id, v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.config), JSON.stringify(v.word_ids), v.due_on === undefined ? s.due_on : v.due_on, s.id).run(); // no date in the request: the date stays
    if (s.kind === "read") await dropUnusedVoices(db, pid);
    return json({ ok: true });
  }
  if (seg.length === 2 && m === "DELETE") {
    // The results per word and the feelings are kept for the child's statistics.
    if (s.group_id && new URL(request.url).searchParams.get("group") === "1") await db.prepare("DELETE FROM sessions WHERE group_id = ? AND parent_id = ?").bind(s.group_id, pid).run();
    else await db.prepare("DELETE FROM sessions WHERE id = ?").bind(s.id).run();
    if (s.kind === "read") await dropUnusedVoices(db, pid);
    return json({ ok: true });
  }
  if (seg[2] === "results" && m === "POST") return saveResults(db, s, await body(request));
  if (seg[2] === "eval" && m === "POST") return saveEval(db, s, await body(request));
  fail(404, "Route inconnue");
}

// ---------------------------------------------------------------------------
// Game: a session's content, results, feelings (shared by guide / child)
// ---------------------------------------------------------------------------
/** Size of a set: the summary comes every SERIES words (and at the end). */
const SERIES = 10;

// ---------------------------------------------------------------------------
// Path: several steps on the same list of words, one after the other in the same sitting
// ---------------------------------------------------------------------------
/** Activities possible for a path's step (never tables: words and sums are not mixed). */
const STEP_KINDS = ["choose", "syllables", "missing", "spell", "write"];
const MAX_STEPS = 4;
/** A mission's steps: those of a path, or null for a simple mission. */
export function pathSteps(s) {
  if (Array.isArray(s.steps)) return s.steps.length > 1 ? s.steps : null; // today's mission
  if (s.kind !== "path") return null;
  try { const st = JSON.parse(s.config || "{}").steps; return Array.isArray(st) && st.length ? st : null; } catch (_) { return null; }
}

/** The step number asked for (?step=2), or 0. */
export const stepParam = (request) => Number(new URL(request.url).searchParams.get("step")) | 0;

/** ~ midnight in Paris (2 am UTC): the last one gone by, not the one to come (between 0 and 2 am UTC, it would be tomorrow). */
export const startOfDay = (t) => { const d = new Date(t); d.setUTCHours(2, 0, 0, 0); return d.getTime() > t ? d.getTime() - 86400000 : d.getTime(); };

/**
 * Where the child is in a path: the last game, and the step to play.
 * A step played to the end opens the next one; a step started is resumed; a finished path starts again at step 1.
 */
async function pathProgress(db, s, steps) {
  const since = s.daily ? startOfDay(Date.now()) : 0; // today's mission changes every day
  // "+" picks the index: the mission's answers, or the child's since this morning ("daily" is used by all the children).
  const mine = s.daily ? "child_id = ? AND +session_id = ?" : "+child_id = ? AND session_id = ?";
  const last = await db.prepare(
    `SELECT play_id, MAX(step) AS step FROM word_results WHERE ${mine} AND created_at >= ? AND step IS NOT NULL
     GROUP BY play_id ORDER BY MAX(created_at) DESC LIMIT 1`).bind(s.child_id, s.id, since).first();
  if (!last || !last.play_id) return { next: 1, play_id: null };
  const k = Math.min(last.step, steps.length);
  const done = await db.prepare(`SELECT COUNT(DISTINCT word_id) AS n FROM word_results WHERE ${mine} AND created_at >= ? AND play_id = ? AND step = ?`)
    .bind(s.child_id, s.id, since, last.play_id, k).first();
  const ids = steps[k - 1].word_ids || JSON.parse(s.word_ids || "[]");
  const live = await db.prepare("SELECT COUNT(*) AS n FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))")
    .bind(s.parent_id, JSON.stringify(ids)).first(); // words deleted since: they no longer count
  const expected = live.n;
  const complete = done.n >= expected;
  if (complete && k >= steps.length) return { next: 1, play_id: null };
  return { next: complete ? k + 1 : k, play_id: last.play_id };
}

/** For a mission's card: its steps and the one to play (null for a simple mission). */
export async function pathInfo(db, s) {
  const steps = pathSteps(s);
  if (!steps) return null;
  return { step: (await pathProgress(db, s, steps)).next, total: steps.length, steps: steps.map((st) => st.kind) };
}

/** The mission as played at step n of a path. */
/** How long the word is shown before the exercise, in seconds. 0: it stays until the child taps the button. */
const MODEL_TIMES = [0, 3, 5, 10];
const modelTime = (v) => (MODEL_TIMES.includes(Number(v)) ? Number(v) : 0);
/** Syllables to put together: number of words at most per screen (3 by default). */
const SYL_MAX = [2, 3, 4, 5];
const sylMax = (v) => (SYL_MAX.includes(Number(v)) ? Number(v) : 3);

export function stepSession(s, steps, n) {
  const st = steps[n - 1];
  return { ...s, kind: st.kind, level: st.level || s.level, word_ids: st.word_ids ? JSON.stringify(st.word_ids) : s.word_ids };
}

/** A mission's content; for a path, that of one step (the one asked for, or where the child is). */
export async function sessionPayload(db, s, wordsBase = "/api/words", step = 0) {
  const steps = pathSteps(s);
  if (!steps) return stepPayload(db, s, wordsBase);
  const progress = await pathProgress(db, s, steps);
  const n = step >= 1 && step <= steps.length ? step : progress.next;
  const out = await stepPayload(db, stepSession(s, steps, n), wordsBase);
  const label = `${s.name} · étape ${n}/${steps.length}`;
  out.lists = out.lists.map((l, i) => ({ ...l, id: `e${n}-${l.id}`, name: out.lists.length > 1 ? `${label} · série ${i + 1}/${out.lists.length}` : label }));
  out.path = { step: n, total: steps.length, steps: steps.map((st) => ({ kind: st.kind, level: st.level || null })), play_id: n > 1 ? progress.play_id : null };
  return out;
}

async function stepPayload(db, s, wordsBase = "/api/words") {
  const pid = s.parent_id;
  const childRow = await db.prepare("SELECT id, name, avatar, settings FROM children WHERE id = ?").bind(s.child_id).first();
  const kind = s.kind || "spell";
  const ids = isSums(kind) || kind === "order" || kind === "homophones" ? [] : JSON.parse(s.word_ids || "[]");
  const words = isSums(kind) ? sumQuestions(kind, JSON.parse(s.config || "{}")) : kind === "order" ? orderItems(JSON.parse(s.config || "{}")) : kind === "homophones" ? homoItems(JSON.parse(s.config || "{}")) : [];
  if (ids.length) {
    const { results } = await db.prepare(
      `SELECT id, text, lang, silent, tags, graphemes, audio_v, (audio IS NOT NULL) AS has_audio FROM words
       WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))`).bind(pid, JSON.stringify(ids)).all();
    const byId = new Map(results.map((w) => [w.id, wordOut(w)]));
    for (const id of ids) if (byId.has(id)) words.push(byId.get(id));
  }
  // A long session is split into sets, with a summary after each one.
  const lists = [];
  const n = Math.ceil(words.length / SERIES);
  for (let k = 0; k < n; k++) {
    // Balanced sets (e.g. 23 words -> 8 + 8 + 7) rather than a small set at the end.
    const from = Math.round((k * words.length) / n), to = Math.round(((k + 1) * words.length) / n);
    lists.push({ id: `part-${k + 1}`, name: n > 1 ? `${s.name} · série ${k + 1}/${n}` : s.name, words: words.slice(from, to) });
  }
  // Missed words come back in "Today's mission" (review boxes), no longer at the end of the mission.
  const config = JSON.parse(s.config || "{}");
  // Old missions: the setting was on the child, we keep it as long as the mission is not changed.
  let showModel = config.show_model;
  if (showModel === undefined && childRow) { try { showModel = !!JSON.parse(childRow.settings || "{}").show_model; } catch (_) { showModel = false; } }
  return { id: s.id, name: s.name, mode: s.mode, level: s.level, kind, article: !!s.article, show_model: ["spell", "missing", "choose", "syllables"].includes(kind) && !!showModel,
    model_time: modelTime(config.model_time),
    // Syllables: number of words at most on one screen.
    syl_max: sylMax(config.syl_max),
    mult_mode: isSums(kind) && ["type", "build"].includes(config.mult_mode) ? config.mult_mode : "choose",
    // Each sum goes through these ways to play, one after the other: build, pick out of 3, write.
    mult_steps: isSums(kind) ? multSteps(config) : null,
    // 4 × 3: 4 groups of 3 objects (by default), or 3 groups of 4 depending on what is done in class.
    mult_order: config.mult_order === "items" ? "items" : "groups",
    // Reading: the text, its layout and the guide's voice for each recorded page.
    read: kind === "read" ? await readOut(db, pid, config, wordsBase) : null,
    child: childRow ? childOut(childRow) : null, lists, words_base: wordsBase,
    phrases: await phraseVersions(db, pid), phrases_base: wordsBase.replace(/words$/, "phrases") };
}

// ---------------------------------------------------------------------------
// Mission types, times tables, stickers
// ---------------------------------------------------------------------------
const KINDS = ["spell", "missing", "choose", "syllables", "write", "order", "homophones", "mult", "calc", "path", "read"];

// ---------------------------------------------------------------------------
// Reading a text: the guide pastes (or scans) a text, the app lays it out for the child.
// ---------------------------------------------------------------------------
const MAX_READ_TEXT = 6000;
/** The text's layout, with known values only (the text is displayed as is, without HTML). */
function readFormat(f) {
  const o = typeof f === "object" && f ? f : {};
  const pick = (k, allowed, def) => (allowed.includes(o[k]) ? o[k] : def);
  const bool = (k, def = false) => (typeof o[k] === "boolean" ? o[k] : def);
  return {
    font: pick("font", ["andika", "opendyslexic", "lexend"], "andika"),
    size: pick("size", ["normal", "large", "xlarge"], "large"),
    line: pick("line", ["normal", "large", "xlarge"], "large"),
    words: pick("words", ["normal", "large"], "large"),
    letters: bool("letters"),
    syllables: bool("syllables", true),
    mirror: bool("mirror"),
    sounds: bool("sounds"),
    alt_lines: bool("alt_lines"),
    chunk: pick("chunk", ["all", "para", "sentence"], "para"),
  };
}
/** The text as the app receives it, with the guide's voices (page → version). */
async function readOut(db, pid, config, wordsBase) {
  const text = String(config.text || ""), format = readFormat(config.format);
  return { text, lang: config.lang === "en" ? "en" : "fr", format, voices: await pageVoices(db, pid, readPages(text, format.chunk)), voices_base: wordsBase.replace(/words$/, "read-voices") };
}
/** The text to read, cleaned and checked. */
function readText(v) {
  const text = cleanText(v);
  if (!text) fail(400, "Colle ou scanne un texte à lire");
  if (text.length > MAX_READ_TEXT) fail(400, "Le texte est trop long (6 000 caractères au plus)");
  return text;
}

/** Due date: a YYYY-MM-DD date that exists, null to remove it, undefined if the request does not mention it. */
function dueDate(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) ? new Date(v + "T00:00:00Z") : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) fail(400, "Date invalide");
  return v;
}

/** Known level, or "normal". Writing the word, ordering a sentence and choosing a homophone have no advanced level. */
const levelOf = (kind, level) => ((["write", "order", "homophones"].includes(kind) ? ["help", "normal"] : ["help", "normal", "advanced"]).includes(level) ? level : "normal");

const MAX_CHILDREN = 100;
/** The chosen children, without duplicates; all must belong to the guide. */
async function ownChildren(db, pid, list) {
  if (!list.every((id) => typeof id === "string")) fail(400, "Enfant introuvable");
  const ids = [...new Set(list)];
  if (ids.length > MAX_CHILDREN) fail(400, "100 enfants au plus par mission");
  const { results } = await db.prepare("SELECT id FROM children WHERE parent_id = ? AND id IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(ids)).all();
  if (results.length !== ids.length) fail(400, "Enfant introuvable");
  return ids;
}
/** Text to read: each child can have their own layout (formats: child → layout). */
const configFor = (v, formats, child) => (v.kind === "read" && formats && typeof formats === "object" && Object.hasOwn(formats, child) ? { ...v.config, format: readFormat(formats[child]) } : v.config);

async function validSession(db, parent, b) {
  const pid = parent.id;
  const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(String(b.child_id || ""), pid).first();
  if (!child) fail(400, "Choisis un enfant");
  const mode = b.mode === "continuous" ? "continuous" : "immediate";
  const kind = KINDS.includes(b.kind) ? b.kind : "spell";
  let ids = [];
  let config = {};
  if (kind === "read") {
    config = { text: readText(b.config?.text), lang: b.config?.lang === "en" ? "en" : "fr", format: readFormat(b.config?.format) };
  } else if (kind === "order") {
    config = orderConfig(b.config || {}, (message) => fail(400, message));
  } else if (kind === "homophones") {
    config = homoConfig(b.config || {}, (message) => fail(400, message));
  } else if (isSums(kind)) {
    config = sumConfig(kind, b.config || {}, (message) => fail(400, message));
  } else {
    ids = Array.isArray(b.word_ids) ? [...new Set(b.word_ids.map(String))].slice(0, 200) : [];
    if (!ids.length) fail(400, "Choisis au moins un mot");
    ids = [...new Set(await materialize(db, parent, ids))]; // starter words copied into the account
    const owned = await db.prepare("SELECT id, lang FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(ids)).all();
    if (owned.results.length !== ids.length) fail(400, "Mot introuvable");
    if (new Set(owned.results.map((w) => w.lang || "fr")).size > 1) fail(400, "Une mission ne mélange pas les mots français et anglais");
    // Show the word before the exercise: a choice of the mission, with how long it is shown (0 = until the button).
    config = { show_model: b.config?.show_model === true, model_time: modelTime(b.config?.model_time), syl_max: sylMax(b.config?.syl_max) };
    if (kind === "path") {
      // Path: 2 to 4 steps, each with a word activity and a level.
      const raw = (Array.isArray(b.config?.steps) ? b.config.steps : []).slice(0, MAX_STEPS);
      if (raw.some((st) => !st || !STEP_KINDS.includes(st.kind))) fail(400, "Chaque étape est une activité de mots");
      // Each step has its level; for the right word out of 3, it sets the number of words offered (2, 3 or 4).
      const steps = raw.map((st) => ({ kind: st.kind, level: levelOf(st.kind, st.level) }));
      if (steps.length < 2) fail(400, "Un parcours a au moins 2 étapes");
      config.steps = steps;
    }
  }
  const name = (typeof b.name === "string" && b.name.trim()) ? cleanName(b.name, "Le nom") : "Mission du " + new Date().toLocaleDateString("fr-FR");
  const level = levelOf(kind, b.level);
  const article = b.article === true || b.article === 1 ? 1 : 0;
  return { child_id: child.id, mode, word_ids: ids, name, level, review: 0, article, kind, config, due_on: dueDate(b.due_on) };
}
