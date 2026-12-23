/* Voix : phrases et mots enregistrés par le guide, voix du serveur. */
import { takeAttempt } from "./auth.js";
import { fail, json, log, SECURITY_HEADERS } from "./http.js";

const MAX_AUDIO_BYTES = 1024 * 1024; // 1 Mo par enregistrement
const MAX_AUDIO_TOTAL = 60 * 1024 * 1024; // 60 Mo d'enregistrements par guide (environ 2 000 mots)
/** Base gratuite de Cloudflare (D1) : 500 Mo pour toute l'app. Au-delà de 450 Mo, plus de nouvel enregistrement :
 *  il reste de la place pour les missions et les résultats, qui sont bien plus petits. */
const DB_MAX = 500 * 1024 * 1024;
const DB_VOICES_STOP = 450 * 1024 * 1024;
export const dbFull = (size) => Number(size) > DB_VOICES_STOP;

/** Les phrases fixes que le guide peut enregistrer (le texte est côté app, dans say.js).
 * Une version par langue de l'interface : « bravo » en français, « bravo_en » en anglais. */
const PHRASE_BASE_KEYS = ["instr_spell", "instr_missing", "instr_choose", "instr_syllables", "instr_write", "instr_order", "instr_homophones", "instr_mult", "instr_mult_type", "instr_mult_build", "instr_hole", "instr_hole_type", "instr_mult_fill", "bravo", "almost", "try_other", "hint_wait",
  "end", "choose_mission", "feel_1", "feel_2", "feel_3", "feel_4", "feel_5"];
export const PHRASE_KEYS = [...PHRASE_BASE_KEYS, ...PHRASE_BASE_KEYS.map((k) => k + "_en")];

export async function phraseVersions(db, parentId) {
  const { results } = await db.prepare("SELECT key, v FROM phrases WHERE parent_id = ?").bind(parentId).all();
  return Object.fromEntries(results.map((r) => [r.key, r.v]));
}

export async function phraseAudio(request, db, parentId, key) {
  const row = await db.prepare("SELECT audio, audio_type FROM phrases WHERE parent_id = ? AND key = ?").bind(parentId, key).first();
  if (!row) fail(404, "Pas d'enregistrement");
  return withRange(request, new Response(new Uint8Array(row.audio), {
    headers: audioHeaders(row.audio_type),
  }));
}

/** Les phrases de l'app enregistrées par le guide (consignes, encouragements). */
export async function phrasesRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg.length === 1 && m === "GET") return json(await phraseVersions(db, pid));
  if (!PHRASE_KEYS.includes(seg[1]) || seg[2] !== "audio") fail(404, "Phrase inconnue");
  if (m === "GET") return phraseAudio(request, db, pid, seg[1]);
  if (m === "PUT") {
    const { buf, type } = await readAudio(request, db, pid, { phrase: seg[1] });
    const old = await db.prepare("SELECT v FROM phrases WHERE parent_id = ? AND key = ?").bind(pid, seg[1]).first();
    const v = (old ? old.v : 0) + 1;
    await db.prepare(`INSERT INTO phrases (parent_id, key, audio, audio_type, v) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(parent_id, key) DO UPDATE SET audio = excluded.audio, audio_type = excluded.audio_type, v = excluded.v`)
      .bind(pid, seg[1], buf, type, v).run();
    return json({ ok: true, audio_v: v });
  }
  if (m === "DELETE") {
    await db.prepare("DELETE FROM phrases WHERE parent_id = ? AND key = ?").bind(pid, seg[1]).run();
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

// ---------------------------------------------------------------------------
// Voix serveur optionnelle
// ---------------------------------------------------------------------------
/** Appels à la voix serveur par compte et par jour (seuls ceux qui partent vraiment chez Google comptent). */
const TTS_PER_DAY = 300;

export async function tts(request, url, env, ctx, pid) {
  const text = (url.searchParams.get("text") || "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!text || text.length > 80) fail(400, "Texte vide ou trop long");
  if (!env.GOOGLE_TTS_API_KEY) fail(503, "Aucune voix serveur configurée");
  const lang = url.searchParams.get("lang") === "en" ? "en" : "fr";
  const cacheKey = new Request(`${url.origin}/tts-cache?v=1&text=${encodeURIComponent(text)}` + (lang === "fr" ? "" : "&lang=" + lang));
  const hit = await caches.default.match(cacheKey);
  if (hit) return withRange(request, hit);
  // La voix serveur est payante au-delà d'un quota : un compte ne peut pas la faire tourner sans fin.
  await takeAttempt(env, "tts:" + pid, Number(env.TTS_LIMIT) || TTS_PER_DAY, 1440); // TTS_LIMIT : seulement pour les tests locaux
  const res = await fetch(
    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(env.GOOGLE_TTS_API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: { text }, voice: { languageCode: lang === "en" ? "en-GB" : "fr-FR", ssmlGender: "FEMALE" }, audioConfig: { audioEncoding: "MP3", speakingRate: 0.9 } }),
    });
  if (!res.ok) fail(503, "Synthèse indisponible");
  const { audioContent } = await res.json();
  const bin = atob(audioContent || "");
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const out = new Response(bytes, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable", "Accept-Ranges": "bytes" } });
  ctx.waitUntil(caches.default.put(cacheKey, out.clone()));
  return withRange(request, out);
}

/** Safari demande l'audio par plages (Range) : on y répond pour qu'il accepte de le lire. */
export async function withRange(request, res) {
  const range = request.headers.get("Range");
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m) return res;
  const buf = new Uint8Array(await res.arrayBuffer());
  const size = buf.byteLength;
  const start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const headers = new Headers(res.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  return new Response(buf.slice(start, end + 1), { status: 206, headers });
}

/** En-têtes d'un enregistrement : gardé par l'app seule (sw.js), qui l'efface à la sortie, pas par le navigateur ; jamais lu comme une page web, même si son type était trafiqué. */
export function audioHeaders(type) {
  return { "Content-Type": AUDIO_TYPE.test(type || "") ? type : "audio/mp4", "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes", "Content-Security-Policy": "default-src 'none'; sandbox", ...SECURITY_HEADERS };
}
const AUDIO_TYPE = /^audio\/[a-z0-9.+-]{1,40}$/;

/**
 * Lit un enregistrement envoyé par le guide : type audio, 1 Mo au plus, et quota par compte
 * (la base gratuite de Cloudflare est partagée par tous les guides).
 */
export async function readAudio(request, db, pid, { word, phrase, page }) {
  const type = (request.headers.get("Content-Type") || "audio/mp4").split(";")[0].trim().toLowerCase();
  if (!AUDIO_TYPE.test(type)) fail(400, "Format audio invalide");
  if (Number(request.headers.get("Content-Length")) > MAX_AUDIO_BYTES) fail(413, "Enregistrement trop long");
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) fail(400, "Enregistrement vide");
  if (buf.byteLength > MAX_AUDIO_BYTES) fail(413, "Enregistrement trop long");
  // Place déjà prise, sans compter l'enregistrement qui sera remplacé. D1 donne aussi la taille de toute la base.
  const { results, meta } = await db.prepare(
    `SELECT (SELECT COALESCE((SELECT LENGTH(audio) FROM words WHERE id = ?2), (SELECT LENGTH(audio) FROM phrases WHERE parent_id = ?1 AND key = ?3),
              (SELECT LENGTH(audio) FROM read_voices WHERE parent_id = ?1 AND key = ?4), 0)) AS old,
            (SELECT COALESCE(SUM(LENGTH(audio)), 0) FROM words WHERE parent_id = ?1 AND audio IS NOT NULL AND id <> ?2)
          + (SELECT COALESCE(SUM(LENGTH(audio)), 0) FROM phrases WHERE parent_id = ?1 AND key <> ?3)
          + (SELECT COALESCE(SUM(LENGTH(audio)), 0) FROM read_voices WHERE parent_id = ?1 AND key <> ?4) AS n`)
    .bind(pid, word || "", phrase || "", page || "").all();
  // Base presque pleine : refaire un enregistrement sans prendre plus de place reste possible.
  if (dbFull(meta && meta.size_after) && buf.byteLength > results[0].old) {
    log("db_almost_full", { size: meta.size_after });
    fail(507, "L'app n'a plus de place pour de nouveaux enregistrements. Tout le reste marche comme avant.");
  }
  if (results[0].n + buf.byteLength > MAX_AUDIO_TOTAL) fail(413, "Il n'y a plus de place pour de nouveaux enregistrements. Supprime ceux qui ne servent plus.");
  return { buf, type };
}

// ---------------------------------------------------------------------------
// Place prise par les voix
// ---------------------------------------------------------------------------
const VOICES = "SELECT parent_id, LENGTH(audio) AS size FROM words WHERE audio IS NOT NULL UNION ALL SELECT parent_id, LENGTH(audio) FROM phrases UNION ALL SELECT parent_id, LENGTH(audio) FROM read_voices";

/** Un guide : ce que prennent ses enregistrements, et sa limite. */
export async function voiceSpace(db, pid) {
  const r = await db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS used FROM (${VOICES}) WHERE parent_id = ?`).bind(pid).first();
  return { recordings: r.n, used: r.used, max: MAX_AUDIO_TOTAL };
}

/** Toute l'app, pour l'admin : taille de la base, part des voix, comptes qui en prennent le plus. */
export async function dbSpace(db) {
  const { results, meta } = await db.prepare(
    `SELECT p.id, p.email, COUNT(*) AS recordings, SUM(v.size) AS used, SUM(SUM(v.size)) OVER () AS total
     FROM (${VOICES}) v JOIN parents p ON p.id = v.parent_id GROUP BY p.id ORDER BY used DESC LIMIT 5`).all();
  return { used: (meta && meta.size_after) || 0, max: DB_MAX, stop: DB_VOICES_STOP, voices: results[0] ? results[0].total : 0,
    guides: results.map((g) => ({ id: g.id, email: g.email, recordings: g.recordings, used: g.used })) };
}
