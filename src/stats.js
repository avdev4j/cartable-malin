/* Suivi d'un enfant : chiffres, types d'erreurs, historique. */
import { dayStats, HOMOPHONES, PHRASES, playDay, SUMS, WORDS } from "./daystats.js";
import { DAILY_MAX, DAILY_PATH_MAX, FRAGILE_BOX, MULT_BOXES, stickers } from "./results.js";

/** Historique des sessions jouées par un enfant : une entrée par partie (play_id). */
export async function childHistory(db, childId) {
  const { results } = await db.prepare(
    `SELECT r.play_id, r.session_id, r.session_name, r.list_id, r.list_name, r.mode, r.level, r.success, r.attempts,
       r.answer, r.hints, r.skipped, r.created_at, r.item, r.word_id, r.offline
     FROM word_results r WHERE r.child_id = ? ORDER BY r.created_at DESC LIMIT 1000`).bind(childId).all();
  const words = await wordsOf(db, results);
  const missions = JSON.stringify([...new Set(results.map((r) => r.session_id))]);
  const names = new Map((await db.prepare("SELECT id, name FROM sessions WHERE id IN (SELECT value FROM json_each(?))").bind(missions).all()).results.map((s) => [s.id, s.name]));
  const evals = await db.prepare("SELECT play_id, session_id, level, created_at FROM evals WHERE child_id = ? ORDER BY created_at DESC LIMIT 300").bind(childId).all();
  const plays = new Map();
  for (const r of results) {
    // Anciennes réponses sans play_id : on regroupe par session et par jour.
    const key = r.play_id || `${r.session_id}:${new Date(r.created_at).toISOString().slice(0, 10)}`;
    if (!plays.has(key)) {
      plays.set(key, {
        id: key, session_id: r.session_id, session_name: names.get(r.session_id) || r.session_name || "Mission supprimée",
        mode: r.mode, level: r.level, started_at: r.created_at, ended_at: r.created_at, groups: new Map(), feeling: null, offline: false,
      });
    }
    const p = plays.get(key);
    if (r.offline) p.offline = true;
    p.started_at = Math.min(p.started_at, r.created_at);
    p.ended_at = Math.max(p.ended_at, r.created_at);
    const gk = r.list_id;
    if (!p.groups.has(gk)) p.groups.set(gk, { list_id: r.list_id, name: r.list_name || (r.list_id === "review" ? "Mots à revoir" : "Série"), words: [], at: r.created_at });
    const w = words.get(r.word_id);
    p.groups.get(gk).words.push({
      text: w?.text || r.item || "(mot supprimé)", item: !!r.item, read: r.word_id === "read", silent: JSON.parse(w?.silent || "[]"), success: !!r.success,
      attempts: r.attempts, answer: r.answer, hints: r.hints || 0, skipped: !!r.skipped,
    });
  }
  for (const e of evals.results) {
    const p = e.play_id ? plays.get(e.play_id) : [...plays.values()].find((x) => x.session_id === e.session_id && Math.abs(x.ended_at - e.created_at) < 3 * 3600000);
    if (p && p.feeling == null) p.feeling = e.level;
  }
  return [...plays.values()]
    .sort((a, b) => b.started_at - a.started_at)
    .slice(0, 100)
    .map((p) => ({ ...p, groups: [...p.groups.values()].sort((a, b) => a.at - b.at).map((g) => ({ ...g, words: g.words.reverse() })) }));
}

/** Les mots de ces réponses, lus une seule fois chacun (une jointure les relirait à chaque réponse). */
async function wordsOf(db, rows) {
  const ids = [...new Set(rows.filter((r) => !r.item).map((r) => r.word_id))];
  if (!ids.length) return new Map();
  const { results } = await db.prepare("SELECT id, text, silent, tags FROM words WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all();
  return new Map(results.map((w) => [w.id, w]));
}

/** Les dernières réponses aux mots et aux calculs, avec leur mot (text, silent et tags absents si le mot est supprimé). */
async function lastAnswers(db, childId) {
  const { results } = await db.prepare(
    `SELECT word_id, success, hints, answer, attempts, created_at, item, level FROM word_results
     WHERE child_id = ? AND word_id <> 'read' AND word_id NOT LIKE 'phrase:%' ORDER BY created_at DESC LIMIT 3000`).bind(childId).all();
  const words = await wordsOf(db, results);
  return results.map((r) => { const w = words.get(r.word_id); return { ...r, text: w?.text, silent: w?.silent, tags: w?.tags }; });
}

/** Les 8 mots les plus ratés parmi les dernières réponses. */
function hardestWords(rows) {
  const words = new Map();
  for (const r of rows) {
    if (!r.text) continue;
    const w = words.get(r.word_id) || { id: r.word_id, text: r.text, silent: r.silent, tries: 0, fails: 0, attempts: 0 };
    w.tries++; w.fails += r.success ? 0 : 1; w.attempts += r.attempts;
    words.set(r.word_id, w);
  }
  return [...words.values()].filter((w) => w.fails).map((w) => ({ ...w, avg: w.attempts / w.tries }))
    .sort((a, b) => b.fails / b.tries - a.fails / a.tries || b.fails - a.fails || b.avg - a.avg).slice(0, 8)
    .map((w) => ({ id: w.id, text: w.text, silent: JSON.parse(w.silent || "[]"), tries: w.tries, fails: w.fails, avg_attempts: Math.round(w.avg * 10) / 10 }));
}

export async function childStats(db, child) {
  const [sessions, played, evals] = await db.batch([
    db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE child_id = ?").bind(child.id),
    db.prepare("SELECT COUNT(DISTINCT session_id) AS n FROM plays WHERE child_id = ?").bind(child.id),
    db.prepare("SELECT level, COUNT(*) AS n FROM evals WHERE child_id = ? GROUP BY level").bind(child.id),
  ]);
  const days = await dayStats(db, child.id), rows = await lastAnswers(db, child.id);
  // Mots, calculs et phrases comptés à part. « Seul » : juste du premier coup, sans ampoule. « Avec aide » : juste, avec l'ampoule.
  const total = (...kinds) => sumDays(days.filter((d) => kinds.includes(d.kind)));
  const words = total(WORDS), mults = total(SUMS), phrases = total(PHRASES, HOMOPHONES);
  const evalCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const e of evals.results) evalCounts[e.level] = e.n;
  const nEvals = Object.values(evalCounts).reduce((a, b) => a + b, 0);
  return {
    child,
    sessions_count: sessions.results[0].n,
    sessions_played: played.results[0].n,
    words_played: words.n,
    words_alone: words.alone,
    words_helped: words.helped,
    success_rate: words.n ? words.alone / words.n : null,
    mults_played: mults.n,
    mults_success_rate: mults.n ? mults.alone / mults.n : null,
    phrases_played: phrases.n,
    phrases_success_rate: phrases.n ? phrases.alone / phrases.n : null,
    hardest: hardestWords(rows),
    evals: evalCounts,
    eval_avg: nEvals ? Object.entries(evalCounts).reduce((a, [k, v]) => a + k * v, 0) / nEvals : null,
    ...(await learningStats(db, child, days, rows)),
  };
}

/** Total de plusieurs jours. alone : juste sans l'ampoule. */
function sumDays(days) {
  const x = { n: 0, ok: 0, helped: 0 };
  for (const d of days) { x.n += d.n; x.ok += d.ok; x.helped += d.helped; }
  return { ...x, alone: x.ok - x.helped };
}

// ---------------------------------------------------------------------------
// Statistiques détaillées : types d'erreurs, réussite par tag et dans le temps, boîtes de révision
// ---------------------------------------------------------------------------
const MIRROR_PAIRS = ["bd", "bp", "bq", "dp", "dq", "pq", "un", "mn", "mw", "nu"];
const SOUND_PAIRS = ["fv", "td", "pb", "kg", "cg", "sz", "ch", "cs", "jg", "ei", "eé", "eè", "éè", "aà", "ou", "ao", "ie", "iy", "lr", "mn"];
const pairIn = (list, a, b) => list.includes(a + b) || list.includes(b + a);

/** Classe une réponse fausse : ordre des lettres, lettres miroir, sons proches, lettre en moins ou en trop, autres lettres. */
function errorKinds(want, got) {
  const a = Array.from(want.toLocaleLowerCase("fr-FR")), b = Array.from(got.toLocaleLowerCase("fr-FR"));
  if (a.length !== b.length) {
    if (b.includes("?")) return []; // réponse laissée en route
    const [short, long] = a.length < b.length ? [a, b] : [b, a];
    let k = 0;
    for (const c of long) if (c === short[k]) k++;
    return [k === short.length ? "length" : "other"];
  }
  const diff = a.map((_, i) => i).filter((i) => a[i] !== b[i]);
  if (!diff.length) return [];
  const kinds = new Set();
  const sorted = (arr) => arr.slice().sort().join("");
  if (diff.length >= 2 && sorted(diff.map((i) => a[i])) === sorted(diff.map((i) => b[i]))) kinds.add("order");
  else {
    for (const i of diff) {
      if (b[i] === "?") continue;
      if (pairIn(MIRROR_PAIRS, a[i], b[i])) kinds.add("mirror");
      else if (pairIn(SOUND_PAIRS, a[i], b[i])) kinds.add("sound");
      else kinds.add("other");
    }
  }
  return [...kinds];
}

/** Types d'erreurs d'une réponse ratée : la première réponse comparée au mot, majuscule comprise. */
function mistakesIn(r) {
  const want = Array.from(r.text.normalize("NFC")).map((c, i) => (i === 0 ? c.toLocaleUpperCase("fr-FR") : c)).join("");
  return errorKinds(want, r.answer);
}

/**
 * Les 4 dernières semaines (et les 4 d'avant pour les mots et les calculs) : de quoi écrire le bilan court.
 * rows : réponses aux mots et aux calculs, de la plus récente à la plus ancienne.
 */
async function recentStats(db, child, days, rows) {
  const PERIOD = 28 * 86400000, now = Date.now();
  const [last, feelings] = await db.batch([
    db.prepare("SELECT MAX(created_at) AS at FROM word_results WHERE child_id = ?").bind(child.id),
    db.prepare("SELECT AVG(level) AS avg, COUNT(*) AS n FROM evals WHERE child_id = ? AND created_at > ?").bind(child.id, now - PERIOD),
  ]);
  const f = feelings.results[0];
  const count = () => ({ n: 0, ok: 0, alone: 0 });
  const from = playDay(now - PERIOD), before = playDay(now - 2 * PERIOD);
  const period = (kind, a, b) => { const { n, ok, alone } = sumDays(days.filter((d) => d.kind === kind && d.day > a && (!b || d.day <= b))); return { n, ok, alone }; };
  const both = (kind) => ({ now: period(kind, from), before: period(kind, before, from) });
  const words = both(WORDS), sums = both(SUMS), phrases = period(PHRASES, from), homophones = period(HOMOPHONES, from);
  const errors = Object.fromEntries(["order", "mirror", "sound", "length", "other"].map((k) => [k, { n: 0, examples: [] }]));
  const ops = { add: count(), sub: count() }, tables = new Map(), tags = new Map(), seen = new Map();
  const entry = (map, key, init) => { if (!map.has(key)) map.set(key, init); return map.get(key); };
  const add = (x, r) => { x.n++; if (r.success) { x.ok++; if (!r.hints) x.alone++; } };
  for (const r of rows) {
    if (now - r.created_at > PERIOD) break;
    if (r.item && !r.text) {
      const m = /^(\d+) ([×+−]) /.exec(r.item);
      if (!m) continue;
      if (m[2] !== "×") { add(ops[m[2] === "+" ? "add" : "sub"], r); continue; }
      const x = entry(tables, m[1], { table: +m[1], ...count(), solo: count(), days: new Set() });
      add(x, r);
      // Table sue : sans le niveau « Avec aide » (qui montre le dessin des groupes), et sur plusieurs jours.
      if (r.level !== "help") { add(x.solo, r); x.days.add(new Date(r.created_at).toISOString().slice(0, 10)); }
      continue;
    }
    if (!r.text) continue;
    if (r.answer && !r.success) for (const k of mistakesIn(r)) {
      errors[k].n++;
      if (!errors[k].examples.length) errors[k].examples.push({ text: r.text, answer: r.answer });
    }
    for (const tag of JSON.parse(r.tags || "[]")) {
      const x = entry(tags, tag, { tag, n: 0, ok: 0 });
      x.n++; x.ok += r.success && !r.hints ? 1 : 0;
    }
    // Mots souvent ratés, sauf ceux dont la dernière réponse est juste sans aide.
    const w = entry(seen, r.text, { text: r.text, fails: 0, solved: !!r.success && !r.hints });
    if (!r.success) w.fails++;
  }
  return {
    last_at: last.results[0].at || null, words, sums, errors, ops,
    phrases: { n: phrases.n, ok: phrases.alone }, homophones: { n: homophones.n, ok: homophones.ok },
    tables: [...tables.values()].sort((a, b) => a.table - b.table)
      .map(({ table, n, ok, solo, days }) => ({ table, n, ok, sure: solo.n >= 8 && days.size >= 2 && solo.ok / solo.n >= 0.9 })),
    tags: [...tags.values()],
    missed: [...seen.values()].filter((w) => w.fails >= 3 && !w.solved).sort((a, b) => b.fails - a.fails).slice(0, 3).map((w) => w.text),
    feeling: f.n >= 3 ? f.avg : null,
  };
}

async function learningStats(db, child, days, results) {
  const recent = await recentStats(db, child, days, results);
  // Types d'erreurs (sur la première réponse de chaque mot raté).
  const errors = Object.fromEntries(["order", "mirror", "sound", "length", "other"].map((k) => [k, { n: 0, examples: [] }]));
  let analysed = 0;
  // Réussite par tag, et semaine par semaine (8 dernières semaines).
  const tags = new Map();
  const weeks = new Map(), multWeeks = new Map();
  const weekStart = (t) => { const d = new Date(t); const day = (d.getUTCDay() + 6) % 7; d.setUTCHours(0, 0, 0, 0); return d.getTime() - day * 86400000; };
  const thisWeek = weekStart(Date.parse(playDay(Date.now())));
  const oldest = thisWeek - 7 * 7 * 86400000;
  const tables = new Map();
  const ops = { add: { n: 0, ok: 0 }, sub: { n: 0, ok: 0 } };
  for (const r of results) {
    const mt = r.item && /^(\d+) ([×+−]) (?:\d+|\?)/.exec(r.item);
    if (mt && mt[2] !== "×") {
      const x = ops[mt[2] === "+" ? "add" : "sub"];
      x.n++; x.ok += r.success ? 1 : 0;
    } else if (mt) {
      const x = tables.get(+mt[1]) || { table: +mt[1], n: 0, ok: 0 };
      x.n++; x.ok += r.success ? 1 : 0;
      tables.set(+mt[1], x);
    }
    if (r.text && r.answer && !r.success) {
      const kinds = mistakesIn(r);
      if (kinds.length) analysed++;
      for (const k of kinds) {
        errors[k].n++;
        if (errors[k].examples.length < 3 && !errors[k].examples.some((e) => e.text === r.text)) errors[k].examples.push({ text: r.text, answer: r.answer });
      }
    }
    for (const t of JSON.parse(r.tags || "[]")) {
      const x = tags.get(t) || { tag: t, n: 0, ok: 0 };
      x.n++; x.ok += r.success && !r.hints ? 1 : 0;
      tags.set(t, x);
    }
  }
  // Mots et calculs dans deux suites séparées ; ok : juste du premier coup et sans ampoule.
  for (const d of days) {
    const w = weekStart(Date.parse(d.day)), list = d.kind === SUMS ? multWeeks : d.kind === WORDS ? weeks : null;
    if (!list || w < oldest) continue;
    const x = list.get(w) || { week: w, n: 0, ok: 0, helped: 0 };
    x.n += d.n; x.ok += d.ok - d.helped; x.helped += d.helped;
    list.set(w, x);
  }
  const lastWeeks = (list) => Array.from({ length: 8 }, (_, i) => {
    const w = thisWeek - (7 - i) * 7 * 86400000;
    return list.get(w) || { week: w, n: 0, ok: 0, helped: 0 };
  });
  const [wordBoxes, multBoxes] = await db.batch([
    db.prepare(`SELECT b.box, COUNT(*) AS n, SUM(b.due_at <= ?2) AS due
      FROM word_boxes b JOIN words w ON w.id = b.word_id WHERE b.child_id = ?1 GROUP BY b.box`).bind(child.id, Date.now()),
    db.prepare(`SELECT box, COUNT(*) AS n, SUM(due_at <= ?2) AS due
      FROM word_boxes WHERE child_id = ?1 AND ${MULT_BOXES} GROUP BY box`).bind(child.id, Date.now()),
  ]);
  const boxList = ({ results: rows }) => [1, 2, 3, 4, 5].map((box) => { const r = rows.find((x) => x.box === box); return { box, n: r ? r.n : 0, due: r ? r.due : 0 }; });
  const boxes = boxList(wordBoxes), multBoxList = boxList(multBoxes);
  const due = (list) => list.reduce((a, b) => a + b.due, 0);
  return {
    recent, errors, errors_analysed: analysed,
    by_tag: [...tags.values()].filter((t) => t.n >= 3).sort((a, b) => a.ok / a.n - b.ok / b.n || b.n - a.n).slice(0, 12),
    timeline: lastWeeks(weeks), mult_timeline: lastWeeks(multWeeks),
    boxes, due_today: Math.min(boxes.some((b) => b.box <= FRAGILE_BOX && b.due) ? DAILY_PATH_MAX : DAILY_MAX, due(boxes)),
    mult_boxes: multBoxList, mult_due_today: Math.min(DAILY_MAX, due(multBoxList)),
    by_op: ops,
    by_table: [...tables.values()].sort((a, b) => a.table - b.table),
    stickers: await stickers(db, child.id),
  };
}
