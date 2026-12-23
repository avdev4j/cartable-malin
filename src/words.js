/* Mots du guide, mots de départ partagés et tags. */
import { isSums } from "./sums.js";
import { CATALOG_VERSION, catalogWords } from "../public/js/wordlists.js";
import { audioHeaders, readAudio, withRange } from "./audio.js";
import { body, fail, json } from "./http.js";

const MAX_WORDS = 5000; // mots par guide (le catalogue en apporte un peu plus de 400)
const MAX_WORD_LEN = 60;

/**
 * Deux mots sont le même mot s'ils ne diffèrent que par les majuscules, les espaces ou l'apostrophe.
 * Un mot anglais a sa clé à part (« en:orange » n'est pas « orange ») : le même texte peut exister dans les deux langues.
 */
export function wordKey(text, lang = "fr") {
  const key = String(text || "").normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
  return lang === "en" ? "en:" + key : key;
}
/** Langues possibles pour un mot. */
const WORD_LANGS = ["fr", "en"];
export const cleanLang = (v) => (WORD_LANGS.includes(v) ? v : "fr");

/** Les mots du guide : liste, ajout, tags, lettres muettes, voix. */
export async function wordsRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg.length === 1 && m === "GET") {
    const [{ results }, counts] = await Promise.all([
      db.prepare(
        `SELECT w.id, w.text, w.lang, w.silent, w.tags, w.graphemes, w.audio_v, (w.audio IS NOT NULL) AS has_audio
         FROM words w WHERE w.parent_id = ? ORDER BY w.text COLLATE NOCASE`).bind(pid).all(),
      sessionCounts(db, pid),
    ]);
    for (const w of results) w.session_count = counts.get(w.id) || 0;
    // Doublons créés avant la vérification d'unicité : signalés pour que le parent en supprime un.
    const seen = new Map();
    for (const w of results) { const k = wordKey(w.text, w.lang); seen.set(k, (seen.get(k) || 0) + 1); }
    const out = results.map((w) => ({ ...wordOut(w), duplicate: seen.get(wordKey(w.text, w.lang)) > 1 }));
    const shared = await virtualCatalog(db, parent, new Set(seen.keys()));
    if (!shared.length) return json(out);
    for (const c of shared) out.push({ id: c.id, text: c.text, lang: c.lang, silent: c.silent, graphemes: null, has_audio: false, audio_v: 0, tags: c.tags, session_count: 0, duplicate: false });
    return json(out.sort((a, b) => a.text.localeCompare(b.text, "fr", { sensitivity: "base" })));
  }
  if (seg.length === 1 && m === "POST") {
    const b = await body(request);
    const w = await findOrCreateWord(db, parent, b.text, b.silent, b.tags, cleanLang(b.lang), Number(env.WORD_LIMIT) || MAX_WORDS); // WORD_LIMIT : seulement pour les tests locaux
    return json({ ...(await getWord(db, w.id)), created: w.created }, w.created ? 201 : 200);
  }
  // Ajoute (ou retire) un tag à plusieurs mots d'un coup.
  if (seg[1] === "tags" && seg.length === 2 && m === "POST") {
    const b = await body(request);
    let ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 500) : [];
    const [add] = cleanTags([b.add]);
    const [remove] = cleanTags([b.remove]);
    if (!ids.length || (!add && !remove)) fail(400, "Rien à changer");
    ids = await materialize(db, parent, ids);
    // « +parent_id » : SQLite passe alors par la clé primaire (quelques lignes lues) au lieu de parcourir tous les mots du guide.
    const { results } = await db.prepare("SELECT id, tags FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))")
      .bind(pid, JSON.stringify(ids)).all();
    const ops = results.map((w) => {
      const before = JSON.parse(w.tags || "[]");
      let tags = before;
      if (remove) tags = tags.filter((t) => tagKey(t) !== tagKey(remove));
      if (add) tags = cleanTags([...tags, add]);
      if (tags.join("\n") === before.join("\n")) return null; // déjà fait : rien à écrire
      return db.prepare("UPDATE words SET tags = ? WHERE id = ?").bind(JSON.stringify(tags), w.id);
    }).filter(Boolean);
    if (ops.length) await db.batch(ops);
    return json({ ok: true, count: results.length });
  }
  if (seg[1]) {
    let wordId = seg[1];
    if (isCatalogId(wordId)) {
      // Mot de départ : lire sa voix ou le supprimer ne demande pas de le copier dans le compte.
      const c = catalog().byId.get(wordId);
      const own = c && await db.prepare("SELECT id FROM words WHERE parent_id = ? AND text_key = ?").bind(pid, c.key).first();
      if (own) wordId = own.id;
      else if (c && parent.shared_catalog && !(await hiddenKeys(db, pid, [c.key])).size) {
        if (seg[2] === "audio" && m === "GET") fail(404, "Pas d'enregistrement");
        if (seg.length === 2 && m === "DELETE") {
          await db.batch(hideCatalogKey(db, parent, c.key));
          return json({ ok: true });
        }
        [wordId] = await materialize(db, parent, [wordId]);
      }
    }
    const word = await db.prepare("SELECT id, text_key, lang, audio_type, audio_v FROM words WHERE id = ? AND parent_id = ?").bind(wordId, pid).first();
    if (!word) fail(404, "Mot introuvable");
    if (seg.length === 2 && m === "PATCH") {
      const b = await body(request);
      if (b.text !== undefined) {
        // Changer le texte décale les lettres : on efface les lettres muettes et la découpe en sons.
        const text = cleanWord(b.text);
        const key = wordKey(text, word.lang);
        const dup = await db.prepare("SELECT text FROM words WHERE parent_id = ? AND text_key = ? AND id <> ?").bind(pid, key, word.id).first();
        if (dup) fail(409, `Le mot « ${dup.text} » existe déjà`);
        await db.batch([
          db.prepare("UPDATE words SET text = ?, text_key = ?, silent = '[]', graphemes = NULL WHERE id = ?").bind(text, key, word.id),
          ...(key !== word.text_key ? hideCatalogKey(db, parent, word.text_key) : []),
        ]);
      }
      if (b.silent !== undefined) {
        const silent = Array.isArray(b.silent) ? b.silent.filter((n) => Number.isInteger(n) && n >= 0 && n < 100) : [];
        await db.prepare("UPDATE words SET silent = ? WHERE id = ?").bind(JSON.stringify(silent), word.id).run();
      }
      if (b.graphemes !== undefined) {
        // Lettres reliées à la suivante (sons en blocs) ; null : retour à la découpe automatique.
        const joins = Array.isArray(b.graphemes) ? [...new Set(b.graphemes.filter((n) => Number.isInteger(n) && n >= 0 && n < 100))].sort((x, y) => x - y) : null;
        await db.prepare("UPDATE words SET graphemes = ? WHERE id = ?").bind(joins ? JSON.stringify(joins) : null, word.id).run();
      }
      if (b.tags !== undefined) {
        await db.prepare("UPDATE words SET tags = ? WHERE id = ?").bind(JSON.stringify(cleanTags(b.tags)), word.id).run();
      }
      return json(await getWord(db, word.id));
    }
    if (seg.length === 2 && m === "DELETE") {
      // Le mot est aussi retiré des sessions qui le contenaient.
      const { results: using } = await db.prepare("SELECT id, word_ids FROM sessions WHERE parent_id = ? AND word_ids LIKE ?")
        .bind(pid, `%"${word.id}"%`).all();
      await db.batch([
        db.prepare("DELETE FROM word_boxes WHERE word_id = ?").bind(word.id),
        db.prepare("DELETE FROM words WHERE id = ?").bind(word.id),
        ...hideCatalogKey(db, parent, word.text_key),
        ...using.map((x) => db.prepare("UPDATE sessions SET word_ids = ? WHERE id = ?")
          .bind(JSON.stringify(JSON.parse(x.word_ids).filter((id) => id !== word.id)), x.id)),
      ]);
      return json({ ok: true });
    }
    if (seg[2] === "audio") {
      if (m === "GET") {
        const row = await db.prepare("SELECT audio, audio_type FROM words WHERE id = ?").bind(word.id).first();
        if (!row || !row.audio) fail(404, "Pas d'enregistrement");
        return withRange(request, new Response(new Uint8Array(row.audio), {
          headers: audioHeaders(row.audio_type),
        }));
      }
      if (m === "PUT") {
        const { buf, type } = await readAudio(request, db, pid, { word: word.id });
        const v = (word.audio_v || 0) + 1;
        await db.prepare("UPDATE words SET audio = ?, audio_type = ?, audio_v = ? WHERE id = ?").bind(buf, type, v, word.id).run();
        return json({ ok: true, audio_v: v });
      }
      if (m === "DELETE") {
        await db.prepare("UPDATE words SET audio = NULL, audio_type = NULL WHERE id = ?").bind(word.id).run();
        return json({ ok: true });
      }
    }
  }
  fail(404, "Route inconnue");
}

// ---------------------------------------------------------------------------
// Mots de départ partagés (comptes avec shared_catalog = 1)
// Les ~400 mots intégrés ne sont pas copiés à l'inscription : ils viennent du code (wordlists.js), avec un
// identifiant « c-… ». Un mot n'est copié dans le compte que quand le guide y touche (tags, lettres muettes,
// voix, mission). Supprimer ou renommer un mot de départ le note dans catalog_hidden.
// ---------------------------------------------------------------------------
/** Empreinte courte et stable d'une clé de mot (FNV-1a sur 2 × 32 bits). */
function keyHash(key) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (const ch of key) {
    const c = ch.codePointAt(0);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
/** Construit une fois par Worker, au premier besoin. */
let catalogCache = null;
export function catalog() {
  if (!catalogCache) {
    const list = catalogWords().map((c) => {
      const key = wordKey(c.text, c.lang);
      return { id: "c-" + keyHash(key), key, text: c.text, lang: c.lang, silent: c.silent, tags: cleanTags(c.tags) };
    });
    catalogCache = { list, byId: new Map(list.map((c) => [c.id, c])), byKey: new Map(list.map((c) => [c.key, c])) };
  }
  return catalogCache;
}
const isCatalogId = (id) => typeof id === "string" && id.startsWith("c-");

async function hiddenKeys(db, pid, keys) {
  const sql = keys ? "SELECT key FROM catalog_hidden WHERE parent_id = ? AND key IN (SELECT value FROM json_each(?))"
    : "SELECT key FROM catalog_hidden WHERE parent_id = ?";
  const st = db.prepare(sql);
  const { results } = await (keys ? st.bind(pid, JSON.stringify(keys)) : st.bind(pid)).all();
  return new Set(results.map((r) => r.key));
}

/** Mots de départ que le guide voit sans les avoir copiés : ni dans son compte, ni cachés. */
export async function virtualCatalog(db, parent, ownKeys) {
  if (!parent.shared_catalog) return [];
  const hidden = await hiddenKeys(db, parent.id);
  return catalog().list.filter((c) => !ownKeys.has(c.key) && !hidden.has(c.key));
}

/** Note qu'un mot de départ ne doit plus être montré au guide (supprimé ou renommé). */
function hideCatalogKey(db, parent, key) {
  return parent.shared_catalog && catalog().byKey.has(key)
    ? [db.prepare("INSERT OR IGNORE INTO catalog_hidden (parent_id, key) VALUES (?, ?)").bind(parent.id, key)] : [];
}

/**
 * Remplace les identifiants « c-… » par ceux des mots du compte, en copiant les mots de départ pas encore copiés.
 * Un mot de départ caché garde son identifiant « c-… » (il sera refusé plus loin comme mot introuvable).
 */
export async function materialize(db, parent, ids, extraTags = {}) {
  const wanted = [...new Set(ids.filter(isCatalogId))].map((id) => catalog().byId.get(id)).filter(Boolean);
  if (!wanted.length || !parent.shared_catalog) return ids;
  const keys = wanted.map((c) => c.key);
  const ownSql = "SELECT id, text_key FROM words WHERE parent_id = ? AND text_key IN (SELECT value FROM json_each(?))";
  const own = new Map((await db.prepare(ownSql).bind(parent.id, JSON.stringify(keys)).all()).results.map((r) => [r.text_key, r.id]));
  const hidden = await hiddenKeys(db, parent.id, keys);
  const missing = wanted.filter((c) => !own.has(c.key) && !hidden.has(c.key));
  if (missing.length) {
    // INSERT … WHERE NOT EXISTS : deux requêtes en même temps ne créent pas deux fois le même mot.
    const ops = missing.map((c) => db.prepare(
      `INSERT INTO words (id, list_id, parent_id, position, text, lang, silent, text_key, tags)
       SELECT ?, '', ?, 0, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM words WHERE parent_id = ? AND text_key = ?)`)
      .bind(crypto.randomUUID(), parent.id, c.text, c.lang, JSON.stringify(c.silent), c.key,
        JSON.stringify(cleanTags([...c.tags, ...(extraTags[c.id] || [])])), parent.id, c.key));
    for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100));
    const again = await db.prepare(ownSql).bind(parent.id, JSON.stringify(missing.map((c) => c.key))).all();
    for (const r of again.results) own.set(r.text_key, r.id);
  }
  return ids.map((id) => (isCatalogId(id) && catalog().byId.has(id) && own.has(catalog().byId.get(id).key) ? own.get(catalog().byId.get(id).key) : id));
}

/** Résultats envoyés avec un identifiant de départ « c-… » : rattachés au mot du compte qui porte ce texte. */
export async function ownWordIds(db, pid, words) {
  const keys = [...new Set(words.map((w) => catalog().byId.get(String(w && w.word_id || ""))).filter(Boolean).map((c) => c.key))];
  if (!keys.length) return words;
  const { results } = await db.prepare("SELECT id, text_key FROM words WHERE parent_id = ? AND text_key IN (SELECT value FROM json_each(?))")
    .bind(pid, JSON.stringify(keys)).all();
  const byKey = new Map(results.map((r) => [r.text_key, r.id]));
  return words.map((w) => {
    const c = catalog().byId.get(String(w && w.word_id || ""));
    return c && byKey.has(c.key) ? { ...w, word_id: byKey.get(c.key) } : w;
  });
}

/** Ajoute les mots intégrés au compte : nouveaux mots créés, mots existants complétés avec les tags. */
export async function seedCatalog(db, pid) {
  // Comptes récents : les mots de départ ne sont pas copiés (voir catalogFor), rien à faire.
  const p = await db.prepare("SELECT shared_catalog FROM parents WHERE id = ?").bind(pid).first();
  if (!p || p.shared_catalog) return;
  // Un seul appel fait le travail, même si deux requêtes arrivent en même temps.
  const claim = await db.prepare("UPDATE parents SET catalog_v = ? WHERE id = ? AND catalog_v < ?").bind(CATALOG_VERSION, pid, CATALOG_VERSION).run();
  if (!claim.meta || !claim.meta.changes) return;
  const { results } = await db.prepare("SELECT id, text_key, tags FROM words WHERE parent_id = ?").bind(pid).all();
  const mine = new Map(results.map((w) => [w.text_key, w]));
  const ops = [];
  for (const c of catalogWords()) {
    const key = wordKey(c.text, c.lang);
    const have = mine.get(key);
    if (have) {
      const merged = cleanTags([...JSON.parse(have.tags || "[]"), ...c.tags]);
      ops.push(db.prepare("UPDATE words SET tags = ? WHERE id = ?").bind(JSON.stringify(merged), have.id));
    } else {
      ops.push(db.prepare("INSERT INTO words (id, list_id, parent_id, position, text, lang, silent, text_key, tags) VALUES (?, '', ?, 0, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), pid, c.text, c.lang, JSON.stringify(c.silent), key, JSON.stringify(cleanTags(c.tags))));
    }
  }
  try {
    for (let i = 0; i < ops.length; i += 100) await db.batch(ops.slice(i, i + 100));
  } catch (err) {
    await db.prepare("UPDATE parents SET catalog_v = 0 WHERE id = ?").bind(pid).run(); // on réessaiera
    throw err;
  }
}

/** Mots encore présents parmi ceux des missions données : on ne lit que ces mots-là, pas tous ceux du guide. */
export async function liveWordIds(db, parentId, sessions) {
  const wanted = new Set();
  for (const s of sessions) {
    if (isSums(s.kind)) continue;
    try { for (const id of JSON.parse(s.word_ids || "[]")) wanted.add(String(id)); } catch (_) { /* mission abîmée */ }
  }
  if (!wanted.size) return new Set();
  const { results } = await db.prepare("SELECT id FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))")
    .bind(parentId, JSON.stringify([...wanted])).all();
  return new Set(results.map((r) => r.id));
}

export function wordOut(w) {
  const out = { id: w.id, text: w.text, lang: w.lang || "fr", silent: JSON.parse(w.silent || "[]"), has_audio: !!w.has_audio, audio_v: w.audio_v };
  if (w.tags !== undefined) out.tags = JSON.parse(w.tags || "[]");
  if (w.graphemes !== undefined) out.graphemes = w.graphemes ? JSON.parse(w.graphemes) : null;
  if (w.session_count !== undefined) out.session_count = w.session_count;
  return out;
}

/** Tags d'un mot (« animaux », « CP », « son oi »…) : 30 caractères au plus, sans doublon (majuscules ignorées). */
const tagKey = (t) => String(t || "").normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
function cleanTags(v) {
  const out = [];
  for (const raw of Array.isArray(v) ? v : []) {
    const t = String(raw || "").normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 30);
    if (t && !out.some((x) => tagKey(x) === tagKey(t))) out.push(t);
  }
  return out.slice(0, 20);
}

async function getWord(db, id) {
  const w = await db.prepare(
    `SELECT id, parent_id, text, lang, silent, tags, graphemes, audio_v, (audio IS NOT NULL) AS has_audio FROM words WHERE id = ?`).bind(id).first();
  const { results } = await db.prepare("SELECT word_ids FROM sessions WHERE parent_id = ? AND word_ids LIKE ?")
    .bind(w.parent_id, `%"${w.id}"%`).all();
  w.session_count = results.length;
  return wordOut(w);
}

/** Nombre de missions qui utilisent chaque mot du guide : une lecture des missions du guide, comptée ici. */
async function sessionCounts(db, pid) {
  const { results } = await db.prepare("SELECT word_ids FROM sessions WHERE parent_id = ?").bind(pid).all();
  const counts = new Map();
  for (const s of results) {
    let ids = [];
    try { ids = JSON.parse(s.word_ids || "[]"); } catch (_) { /* mission abîmée : ignorée */ }
    for (const id of new Set(ids)) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

/** Un même mot (sans tenir compte des majuscules ni des espaces) n'est créé qu'une fois. */
async function findOrCreateWord(db, parent, rawText, rawSilent, rawTags, lang = "fr", maxWords = MAX_WORDS) {
  const pid = parent.id;
  const text = cleanWord(rawText);
  const key = wordKey(text, lang);
  const tags = cleanTags(rawTags);
  const c = catalog().byKey.get(key);
  if (c && parent.shared_catalog) {
    // Mot de départ que le guide voit déjà : on le copie dans son compte, avec les nouveaux tags.
    const [id] = await materialize(db, parent, [c.id], { [c.id]: tags });
    if (id !== c.id) {
      const own = await db.prepare("SELECT id, tags FROM words WHERE id = ?").bind(id).first();
      const merged = cleanTags([...JSON.parse(own.tags || "[]"), ...tags]);
      if (JSON.stringify(merged) !== own.tags) await db.prepare("UPDATE words SET tags = ? WHERE id = ?").bind(JSON.stringify(merged), id).run();
      return { id, created: false };
    }
  }
  const existing = await db.prepare("SELECT id, tags FROM words WHERE parent_id = ? AND text_key = ?").bind(pid, key).first();
  if (existing) {
    // Mot déjà là : on lui ajoute seulement les nouveaux tags.
    if (tags.length) {
      const merged = cleanTags([...JSON.parse(existing.tags || "[]"), ...tags]);
      await db.prepare("UPDATE words SET tags = ? WHERE id = ?").bind(JSON.stringify(merged), existing.id).run();
    }
    return { id: existing.id, created: false };
  }
  const n = Array.from(text).length;
  const silent = Array.isArray(rawSilent) ? [...new Set(rawSilent.filter((i) => Number.isInteger(i) && i >= 0 && i < n))] : [];
  const id = crypto.randomUUID();
  // Le compte et l'ajout se font dans la même requête : des envois en rafale ne peuvent pas dépasser la limite.
  const res = await db.prepare(
    `INSERT INTO words (id, list_id, parent_id, position, text, lang, silent, text_key, tags)
     SELECT ?, '', ?, 0, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM words WHERE parent_id = ?) < ?`)
    .bind(id, pid, text, lang, JSON.stringify(silent), key, JSON.stringify(tags), pid, maxWords).run();
  if (!res.meta || !res.meta.changes) fail(409, `Tu as atteint la limite de ${String(maxWords).replace(/\B(?=(\d{3})+$)/g, " ")} mots. Supprime ceux qui ne servent plus pour en ajouter d'autres.`);
  return { id, created: true };
}
function cleanWord(v) {
  const s = String(v || "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!s || !/\p{L}/u.test(s)) fail(400, "Le mot doit contenir au moins une lettre");
  if (s.length > MAX_WORD_LEN) fail(400, "Le mot est trop long");
  return s;
}
