/* Missions : contenu à jouer, parcours, tables, lecture, vérification avant l'enregistrement. */
import { cleanText, readPages } from "../public/js/sentence.js";
import { phraseVersions } from "./audio.js";
import { batched } from "./batched.js";
import { childOut } from "./children.js";
import { body, cleanName, fail, json, underQuota } from "./http.js";
import { homoConfig, homoItems } from "./homophones.js";
import { orderConfig, orderItems } from "./order.js";
import { saveEval, saveResults } from "./results.js";
import { isSums, multSteps, sumConfig, sumQuestions } from "./sums.js";
import { dropUnusedVoices, pageVoices } from "./voices.js";
import { liveWordIds, materialize, wordOut } from "./words.js";

const MAX_SESSIONS = 2000;

/** Les missions du guide : liste, création, changement, partie jouée depuis son espace. */
export async function sessionsRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg.length === 1 && m === "GET") {
    const { results } = await db.prepare(
      `SELECT s.id, s.child_id, s.name, s.mode, s.level, s.review, s.article, s.kind, s.config, s.word_ids, s.due_on, s.group_id, s.created_at,
         (SELECT COUNT(DISTINCT r.play_id) FROM word_results r WHERE r.session_id = s.id AND ${FINISHED}) AS plays
       FROM sessions s WHERE s.parent_id = ? ORDER BY s.created_at DESC`).bind(pid).all();
    const live = await liveWordIds(db, pid, results); // ignore les mots supprimés
    const paths = batched(db);
    return json(await Promise.all(results.map(async (s) => ({ ...s, config: JSON.parse(s.config || "{}"), word_ids: JSON.parse(s.word_ids || "[]").filter((id) => live.has(id)),
      path: s.kind === "path" ? await pathInfo(paths, { ...s, parent_id: pid }) : null }))));
  }
  if (seg.length === 1 && m === "POST") {
    const b = await body(request);
    // Plusieurs enfants : la même mission pour chacun, créée en une fois.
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
      // Les missions des autres enfants changent aussi. Dans un texte à lire, chacun garde sa mise en forme, avec seulement ce qui vient de changer.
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
    // Changée pour un seul enfant : elle ne suit plus celles des autres (group_id).
    await db.prepare("UPDATE sessions SET group_id = NULL, child_id = ?, name = ?, mode = ?, level = ?, review = ?, article = ?, kind = ?, config = ?, word_ids = ?, due_on = ? WHERE id = ?")
      .bind(v.child_id, v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.config), JSON.stringify(v.word_ids), v.due_on === undefined ? s.due_on : v.due_on, s.id).run(); // sans date dans la demande : la date reste
    if (s.kind === "read") await dropUnusedVoices(db, pid);
    return json({ ok: true });
  }
  if (seg.length === 2 && m === "DELETE") {
    // Les résultats par mot et les ressentis sont gardés pour les statistiques de l'enfant.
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
// Jeu : contenu d'une session, résultats, ressenti (partagés parent / enfant)
// ---------------------------------------------------------------------------
/** Taille d'une série : le résumé arrive tous les SERIES mots (et à la fin). */
const SERIES = 10;

// ---------------------------------------------------------------------------
// Parcours : plusieurs étapes sur la même liste de mots, enchaînées dans la même séance
// ---------------------------------------------------------------------------
/** Activités possibles pour une étape de parcours (jamais les tables : on ne mélange pas mots et calcul). */
const STEP_KINDS = ["choose", "syllables", "missing", "spell", "write"];
const MAX_STEPS = 4;
/** Une partie de parcours est finie quand elle a des résultats à la dernière étape. */
export const FINISHED = "(s.kind != 'path' OR r.step = json_array_length(json_extract(s.config, '$.steps')))";

/** Étapes d'une mission : celles d'un parcours, ou null pour une mission simple. */
export function pathSteps(s) {
  if (Array.isArray(s.steps)) return s.steps.length > 1 ? s.steps : null; // mission du jour
  if (s.kind !== "path") return null;
  try { const st = JSON.parse(s.config || "{}").steps; return Array.isArray(st) && st.length ? st : null; } catch (_) { return null; }
}

/** Le numéro d'étape demandé (?step=2), ou 0. */
export const stepParam = (request) => Number(new URL(request.url).searchParams.get("step")) | 0;

/** ~ minuit à Paris (2 h UTC) : le dernier passé, pas celui à venir (entre 0 h et 2 h UTC, ce serait demain). */
export const startOfDay = (t) => { const d = new Date(t); d.setUTCHours(2, 0, 0, 0); return d.getTime() > t ? d.getTime() - 86400000 : d.getTime(); };

/**
 * Où en est l'enfant dans un parcours : la dernière partie, et l'étape à jouer.
 * Une étape jouée jusqu'au bout ouvre la suivante ; une étape commencée se reprend ; un parcours fini recommence à l'étape 1.
 */
async function pathProgress(db, s, steps) {
  const since = s.daily ? startOfDay(Date.now()) : 0; // la mission du jour change chaque jour
  const last = await db.prepare(
    `SELECT play_id, MAX(step) AS step FROM word_results WHERE child_id = ? AND session_id = ? AND created_at >= ? AND step IS NOT NULL
     GROUP BY play_id ORDER BY MAX(created_at) DESC LIMIT 1`).bind(s.child_id, s.id, since).first();
  if (!last || !last.play_id) return { next: 1, play_id: null };
  const k = Math.min(last.step, steps.length);
  const done = await db.prepare("SELECT COUNT(DISTINCT word_id) AS n FROM word_results WHERE child_id = ? AND session_id = ? AND play_id = ? AND step = ?")
    .bind(s.child_id, s.id, last.play_id, k).first();
  const ids = steps[k - 1].word_ids || JSON.parse(s.word_ids || "[]");
  const live = await db.prepare("SELECT COUNT(*) AS n FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))")
    .bind(s.parent_id, JSON.stringify(ids)).first(); // mots supprimés depuis : ils ne comptent plus
  const expected = live.n;
  const complete = done.n >= expected;
  if (complete && k >= steps.length) return { next: 1, play_id: null };
  return { next: complete ? k + 1 : k, play_id: last.play_id };
}

/** Pour la carte d'une mission : ses étapes et celle à jouer (null pour une mission simple). */
export async function pathInfo(db, s) {
  const steps = pathSteps(s);
  if (!steps) return null;
  return { step: (await pathProgress(db, s, steps)).next, total: steps.length, steps: steps.map((st) => st.kind) };
}

/** La mission telle qu'on la joue à l'étape n d'un parcours. */
/** Temps d'affichage du mot montré avant l'exercice, en secondes. 0 : il reste jusqu'à ce que l'enfant touche le bouton. */
const MODEL_TIMES = [0, 3, 5, 10];
const modelTime = (v) => (MODEL_TIMES.includes(Number(v)) ? Number(v) : 0);
/** Syllabes à assembler : nombre de mots au plus par écran (3 par défaut). */
const SYL_MAX = [2, 3, 4, 5];
const sylMax = (v) => (SYL_MAX.includes(Number(v)) ? Number(v) : 3);

export function stepSession(s, steps, n) {
  const st = steps[n - 1];
  return { ...s, kind: st.kind, level: st.level || s.level, word_ids: st.word_ids ? JSON.stringify(st.word_ids) : s.word_ids };
}

/** Contenu d'une mission ; pour un parcours, celui d'une étape (demandée, ou celle où en est l'enfant). */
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
  // Une longue session est découpée en séries, avec un résumé après chacune.
  const lists = [];
  const n = Math.ceil(words.length / SERIES);
  for (let k = 0; k < n; k++) {
    // Séries équilibrées (ex. 23 mots -> 8 + 8 + 7) plutôt qu'une petite série à la fin.
    const from = Math.round((k * words.length) / n), to = Math.round(((k + 1) * words.length) / n);
    lists.push({ id: `part-${k + 1}`, name: n > 1 ? `${s.name} · série ${k + 1}/${n}` : s.name, words: words.slice(from, to) });
  }
  // Les mots ratés reviennent dans la « Mission du jour » (boîtes de révision), plus en fin de mission.
  const config = JSON.parse(s.config || "{}");
  // Anciennes missions : le réglage était sur l'enfant, on le garde tant que la mission n'est pas modifiée.
  let showModel = config.show_model;
  if (showModel === undefined && childRow) { try { showModel = !!JSON.parse(childRow.settings || "{}").show_model; } catch (_) { showModel = false; } }
  return { id: s.id, name: s.name, mode: s.mode, level: s.level, kind, article: !!s.article, show_model: ["spell", "missing", "choose", "syllables"].includes(kind) && !!showModel,
    model_time: modelTime(config.model_time),
    // Syllabes : nombre de mots au plus sur un même écran.
    syl_max: sylMax(config.syl_max),
    mult_mode: isSums(kind) && ["type", "build"].includes(config.mult_mode) ? config.mult_mode : "choose",
    // Chaque calcul passe par ces façons de jouer, l'une après l'autre : construire, trouver parmi 3, écrire.
    mult_steps: isSums(kind) ? multSteps(config) : null,
    // 4 × 3 : 4 groupes de 3 objets (par défaut), ou 3 groupes de 4 selon ce qu'on fait en classe.
    mult_order: config.mult_order === "items" ? "items" : "groups",
    // Lecture : le texte, sa mise en forme et la voix du guide pour chaque page enregistrée.
    read: kind === "read" ? await readOut(db, pid, config, wordsBase) : null,
    child: childRow ? childOut(childRow) : null, lists, words_base: wordsBase,
    phrases: await phraseVersions(db, pid), phrases_base: wordsBase.replace(/words$/, "phrases") };
}

// ---------------------------------------------------------------------------
// Types de mission, tables de multiplication, autocollants
// ---------------------------------------------------------------------------
const KINDS = ["spell", "missing", "choose", "syllables", "write", "order", "homophones", "mult", "calc", "path", "read"];

// ---------------------------------------------------------------------------
// Lecture d'un texte : le guide colle (ou scanne) un texte, l'app le met en forme pour l'enfant.
// ---------------------------------------------------------------------------
const MAX_READ_TEXT = 6000;
/** Mise en forme du texte, avec des valeurs connues seulement (le texte est affiché tel quel, sans HTML). */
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
/** Le texte tel que l'app le reçoit, avec les voix du guide (page → version). */
async function readOut(db, pid, config, wordsBase) {
  const text = String(config.text || ""), format = readFormat(config.format);
  return { text, lang: config.lang === "en" ? "en" : "fr", format, voices: await pageVoices(db, pid, readPages(text, format.chunk)), voices_base: wordsBase.replace(/words$/, "read-voices") };
}
/** Le texte à lire, nettoyé et vérifié. */
function readText(v) {
  const text = cleanText(v);
  if (!text) fail(400, "Colle ou scanne un texte à lire");
  if (text.length > MAX_READ_TEXT) fail(400, "Le texte est trop long (6 000 caractères au plus)");
  return text;
}

/** « À faire pour » : une date AAAA-MM-JJ qui existe, null pour l'enlever, undefined si la demande n'en parle pas. */
function dueDate(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) ? new Date(v + "T00:00:00Z") : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) fail(400, "Date invalide");
  return v;
}

/** Niveau connu, ou « normal ». Écrire le mot, ranger une phrase et choisir un homophone n'ont pas de niveau avancé. */
const levelOf = (kind, level) => ((["write", "order", "homophones"].includes(kind) ? ["help", "normal"] : ["help", "normal", "advanced"]).includes(level) ? level : "normal");

const MAX_CHILDREN = 100;
/** Les enfants choisis, sans doublon ; tous doivent être au guide. */
async function ownChildren(db, pid, list) {
  if (!list.every((id) => typeof id === "string")) fail(400, "Enfant introuvable");
  const ids = [...new Set(list)];
  if (ids.length > MAX_CHILDREN) fail(400, "100 enfants au plus par mission");
  const { results } = await db.prepare("SELECT id FROM children WHERE parent_id = ? AND id IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(ids)).all();
  if (results.length !== ids.length) fail(400, "Enfant introuvable");
  return ids;
}
/** Texte à lire : chaque enfant peut avoir sa mise en forme (formats : enfant → mise en forme). */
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
    ids = [...new Set(await materialize(db, parent, ids))]; // mots de départ copiés dans le compte
    const owned = await db.prepare("SELECT id, lang FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(ids)).all();
    if (owned.results.length !== ids.length) fail(400, "Mot introuvable");
    if (new Set(owned.results.map((w) => w.lang || "fr")).size > 1) fail(400, "Une mission ne mélange pas les mots français et anglais");
    // Montrer le mot avant l'exercice : un choix de la mission, avec le temps d'affichage (0 = jusqu'au bouton).
    config = { show_model: b.config?.show_model === true, model_time: modelTime(b.config?.model_time), syl_max: sylMax(b.config?.syl_max) };
    if (kind === "path") {
      // Parcours : 2 à 4 étapes, chacune une activité de mots et un niveau.
      const raw = (Array.isArray(b.config?.steps) ? b.config.steps : []).slice(0, MAX_STEPS);
      if (raw.some((st) => !st || !STEP_KINDS.includes(st.kind))) fail(400, "Chaque étape est une activité de mots");
      // Chaque étape a son niveau ; pour le bon mot parmi 3, il fixe le nombre de mots proposés (2, 3 ou 4).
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
