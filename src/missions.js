/* Missions : contenu à jouer, parcours, tables, lecture, vérification avant l'enregistrement. */
import { phraseVersions } from "./audio.js";
import { childOut } from "./children.js";
import { body, cleanName, fail, json, underQuota } from "./http.js";
import { saveEval, saveResults } from "./results.js";
import { liveWordIds, materialize, wordOut } from "./words.js";

const MAX_SESSIONS = 2000;

/** Les missions du guide : liste, création, changement, partie jouée depuis son espace. */
export async function sessionsRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg.length === 1 && m === "GET") {
    const { results } = await db.prepare(
      `SELECT s.id, s.child_id, s.name, s.mode, s.level, s.review, s.article, s.kind, s.config, s.word_ids, s.due_on, s.created_at,
         (SELECT COUNT(DISTINCT r.play_id) FROM word_results r WHERE r.session_id = s.id AND ${FINISHED}) AS plays
       FROM sessions s WHERE s.parent_id = ? ORDER BY s.created_at DESC`).bind(pid).all();
    const live = await liveWordIds(db, pid, results); // ignore les mots supprimés
    const out = [];
    for (const s of results) {
      out.push({ ...s, config: JSON.parse(s.config || "{}"), word_ids: JSON.parse(s.word_ids || "[]").filter((id) => live.has(id)),
        path: s.kind === "path" ? await pathInfo(db, { ...s, parent_id: pid }) : null });
    }
    return json(out);
  }
  if (seg.length === 1 && m === "POST") {
    const v = await validSession(db, parent, await body(request));
    await underQuota(db, "SELECT COUNT(*) AS n FROM sessions WHERE parent_id = ?", pid, MAX_SESSIONS, "Tu as déjà 2 000 missions : supprime les anciennes pour en créer");
    const id = crypto.randomUUID();
    await db.prepare("INSERT INTO sessions (id, parent_id, child_id, name, mode, level, review, article, kind, config, word_ids, due_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, pid, v.child_id, v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.config), JSON.stringify(v.word_ids), v.due_on ?? null, Date.now()).run();
    return json({ id }, 201);
  }
  const s = await db.prepare("SELECT * FROM sessions WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
  if (!s) fail(404, "Mission introuvable");
  if (seg.length === 2 && m === "GET") return json(await sessionPayload(db, s, "/api/words", stepParam(request)));
  if (seg.length === 2 && m === "PATCH") {
    const v = await validSession(db, parent, await body(request));
    await db.prepare("UPDATE sessions SET child_id = ?, name = ?, mode = ?, level = ?, review = ?, article = ?, kind = ?, config = ?, word_ids = ?, due_on = ? WHERE id = ?")
      .bind(v.child_id, v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.config), JSON.stringify(v.word_ids), v.due_on === undefined ? s.due_on : v.due_on, s.id).run(); // sans date dans la demande : la date reste
    return json({ ok: true });
  }
  if (seg.length === 2 && m === "DELETE") {
    // Les résultats par mot et les ressentis sont gardés pour les statistiques de l'enfant.
    await db.prepare("DELETE FROM sessions WHERE id = ?").bind(s.id).run();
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
  const ids = kind === "mult" ? [] : JSON.parse(s.word_ids || "[]");
  const words = kind === "mult" ? multQuestions(JSON.parse(s.config || "{}")) : [];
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
    mult_mode: kind === "mult" && ["type", "build"].includes(config.mult_mode) ? config.mult_mode : "choose",
    // Chaque calcul passe par ces façons de jouer, l'une après l'autre : construire, trouver parmi 3, écrire.
    mult_steps: kind === "mult" ? multSteps(config) : null,
    // 4 × 3 : 4 groupes de 3 objets (par défaut), ou 3 groupes de 4 selon ce qu'on fait en classe.
    mult_order: config.mult_order === "items" ? "items" : "groups",
    // Lecture : le texte et sa mise en forme.
    read: kind === "read" ? { text: String(config.text || ""), lang: config.lang === "en" ? "en" : "fr", format: readFormat(config.format) } : null,
    child: childRow ? childOut(childRow) : null, lists, words_base: wordsBase,
    phrases: await phraseVersions(db, pid), phrases_base: wordsBase.replace(/words$/, "phrases") };
}

// ---------------------------------------------------------------------------
// Types de mission, tables de multiplication, autocollants
// ---------------------------------------------------------------------------
const KINDS = ["spell", "missing", "choose", "syllables", "write", "mult", "path", "read"];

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
/** Texte à lire : retours à la ligne unifiés, caractères de contrôle retirés, pas plus de 2 lignes vides de suite. */
function readText(v) {
  const text = String(typeof v === "string" ? v : "").normalize("NFC").replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) fail(400, "Colle ou scanne un texte à lire");
  if (text.length > MAX_READ_TEXT) fail(400, "Le texte est trop long (6 000 caractères au plus)");
  return text;
}

/** Façons de jouer un calcul, toujours dans cet ordre : construire les groupes, trouver parmi 3, écrire le résultat. */
const MULT_STEPS = ["build", "choose", "type"];
/** Nombres de calculs proposés, et jusqu'où va le second nombre (10 : pas plus haut que 4 × 10). */
const MULT_COUNTS = [3, 5, 10, 15, 20, 30];
const MULT_MAX = [5, 10, 12];
function multSteps(config) {
  const raw = Array.isArray(config.mult_steps) ? config.mult_steps : [config.mult_mode];
  const steps = MULT_STEPS.filter((m) => raw.includes(m));
  return steps.length ? steps : ["choose"];
}

/** Questions de tables de multiplication, tirées au hasard dans les tables choisies (sans doublon tant que possible). */
function multQuestions(config) {
  if (Array.isArray(config.items)) return config.items.map(multQuestion); // calculs du jour : liste fixe
  const tables = Array.isArray(config.tables) && config.tables.length ? config.tables : [2];
  const count = config.count || 10;
  const max = MULT_MAX.includes(config.max) ? config.max : 10;
  const all = [];
  for (const a of tables) for (let b = 1; b <= max; b++) all.push([a, b]);
  const out = [];
  while (out.length < count) {
    const pool = all.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    out.push(...pool.slice(0, count - out.length));
  }
  return out.map(multQuestion);
}
const multQuestion = ([a, b]) => ({ id: `mult:${a}x${b}`, text: String(a * b), prompt: `${a} × ${b}`, say: `${a} fois ${b}`, a, b, silent: [], has_audio: false, audio_v: 0 });

/** Un identifiant de calcul (« mult:7x8 ») : [7, 8], ou null s'il ne vient pas des tables de l'app. */
export function multPair(id) {
  const m = /^mult:([1-9]\d?)x([1-9]\d?)$/.exec(String(id || ""));
  return m && +m[1] <= 12 && +m[2] <= 12 ? [+m[1], +m[2]] : null;
}

/** « À faire pour » : une date AAAA-MM-JJ qui existe, null pour l'enlever, undefined si la demande n'en parle pas. */
function dueDate(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) ? new Date(v + "T00:00:00Z") : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) fail(400, "Date invalide");
  return v;
}

/** Niveau connu, ou « normal ». Écrire le mot n'a pas de niveau avancé : il n'y a pas de lettres à ajouter. */
const levelOf = (kind, level) => ((kind === "write" ? ["help", "normal"] : ["help", "normal", "advanced"]).includes(level) ? level : "normal");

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
  } else if (kind === "mult") {
    // Tables de multiplication : les tables choisies (1 à 10) et le nombre de questions.
    const tables = Array.isArray(b.config?.tables) ? [...new Set(b.config.tables.map(Number))].filter((t) => Number.isInteger(t) && t >= 1 && t <= 10).sort((x, y) => x - y) : [];
    if (!tables.length) fail(400, "Choisis au moins une table");
    const count = MULT_COUNTS.includes(Number(b.config?.count)) ? Number(b.config.count) : 10;
    const max = MULT_MAX.includes(Number(b.config?.max)) ? Number(b.config.max) : 10;
    // Façons de jouer chaque calcul (au moins une), enchaînées avant de passer au calcul suivant.
    const raw = Array.isArray(b.config?.mult_steps) ? b.config.mult_steps : [b.config?.mult_mode || "choose"];
    const steps = MULT_STEPS.filter((m) => raw.includes(m));
    if (!steps.length) fail(400, "Choisis au moins une façon de jouer");
    config = { tables, count, max, mult_mode: steps[0], mult_steps: steps, mult_order: b.config?.mult_order === "items" ? "items" : "groups" };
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
