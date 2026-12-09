/**
 * Worker Cartable Malin.
 * - Sert l'app (dossier public/).
 * - API JSON sous /api : comptes parents, enfants, groupes de mots, sessions, enregistrements.
 * - Base Cloudflare D1 (binding DB), schéma créé automatiquement au premier appel.
 */

const SESSION_COOKIE = "cm_session";
const SESSION_DAYS = 90;
const MAX_AUDIO_BYTES = 1024 * 1024; // 1 Mo par enregistrement
const MAX_WORD_LEN = 60;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      await ensureSchema(env);
      return await route(request, url, env, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: "Erreur serveur" }, 500);
    }
  },
};

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// ---------------------------------------------------------------------------
// Schéma
// ---------------------------------------------------------------------------
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) fail(503, "Base de données non configurée");
  const stmts = [
    `CREATE TABLE IF NOT EXISTS parents (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, salt TEXT NOT NULL,
      created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY, parent_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS children (
      id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '🦊',
      created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS lists (
      id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS words (
      id TEXT PRIMARY KEY, list_id TEXT NOT NULL, parent_id TEXT NOT NULL, position INTEGER NOT NULL,
      text TEXT NOT NULL, silent TEXT NOT NULL DEFAULT '[]',
      audio BLOB, audio_type TEXT, audio_v INTEGER NOT NULL DEFAULT 0)`,
    `CREATE INDEX IF NOT EXISTS words_list ON words(list_id, position)`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, child_id TEXT NOT NULL, name TEXT NOT NULL,
      mode TEXT NOT NULL, list_ids TEXT NOT NULL, created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS results (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, list_id TEXT NOT NULL, good INTEGER NOT NULL,
      total INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS results_session ON results(session_id)`,
  ];
  await env.DB.batch(stmts.map((s) => env.DB.prepare(s)));
  schemaReady = true;
}

// ---------------------------------------------------------------------------
// Routage
// ---------------------------------------------------------------------------
async function route(request, url, env, ctx) {
  const m = request.method;
  const p = url.pathname.replace(/\/+$/, "");
  const seg = p.split("/").slice(2); // après /api

  // Comptes
  if (p === "/api/auth/signup" && m === "POST") return signup(request, env);
  if (p === "/api/auth/login" && m === "POST") return login(request, env);
  if (p === "/api/auth/logout" && m === "POST") return logout(request, env);

  const parent = await currentParent(request, env);
  if (!parent) fail(401, "Non connecté");
  const db = env.DB;
  const pid = parent.id;

  if (p === "/api/me" && m === "GET") return json({ email: parent.email });

  // Enfants
  if (seg[0] === "children") {
    if (seg.length === 1 && m === "GET") {
      const { results } = await db.prepare("SELECT id, name, avatar FROM children WHERE parent_id = ? ORDER BY created_at").bind(pid).all();
      return json(results);
    }
    if (seg.length === 1 && m === "POST") {
      const b = await body(request);
      const name = cleanName(b.name, "Le prénom");
      const avatar = cleanAvatar(b.avatar);
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO children (id, parent_id, name, avatar, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, pid, name, avatar, Date.now()).run();
      return json({ id, name, avatar }, 201);
    }
    if (seg.length === 2) {
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      if (m === "PATCH") {
        const b = await body(request);
        if (b.name !== undefined) await db.prepare("UPDATE children SET name = ? WHERE id = ?").bind(cleanName(b.name, "Le prénom"), seg[1]).run();
        if (b.avatar !== undefined) await db.prepare("UPDATE children SET avatar = ? WHERE id = ?").bind(cleanAvatar(b.avatar), seg[1]).run();
        return json({ ok: true });
      }
      if (m === "DELETE") {
        const sessions = await db.prepare("SELECT id FROM sessions WHERE child_id = ?").bind(seg[1]).all();
        const ops = sessions.results.map((s) => db.prepare("DELETE FROM results WHERE session_id = ?").bind(s.id));
        ops.push(db.prepare("DELETE FROM sessions WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM children WHERE id = ?").bind(seg[1]));
        await db.batch(ops);
        return json({ ok: true });
      }
    }
  }

  // Groupes de mots
  if (seg[0] === "lists") {
    if (seg.length === 1 && m === "GET") {
      const { results } = await db.prepare(
        `SELECT l.id, l.name, COUNT(w.id) AS word_count FROM lists l LEFT JOIN words w ON w.list_id = l.id
         WHERE l.parent_id = ? GROUP BY l.id ORDER BY l.created_at DESC`).bind(pid).all();
      return json(results);
    }
    if (seg.length === 1 && m === "POST") {
      const b = await body(request);
      const name = cleanName(b.name, "Le nom du groupe");
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO lists (id, parent_id, name, created_at) VALUES (?, ?, ?, ?)").bind(id, pid, name, Date.now()).run();
      return json({ id, name, words: [] }, 201);
    }
    const list = await db.prepare("SELECT id, name FROM lists WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!list) fail(404, "Groupe introuvable");
    if (seg.length === 2 && m === "GET") return json({ ...list, words: await listWords(db, list.id) });
    if (seg.length === 2 && m === "PATCH") {
      const b = await body(request);
      await db.prepare("UPDATE lists SET name = ? WHERE id = ?").bind(cleanName(b.name, "Le nom du groupe"), list.id).run();
      return json({ ok: true });
    }
    if (seg.length === 2 && m === "DELETE") {
      await db.batch([
        db.prepare("DELETE FROM words WHERE list_id = ?").bind(list.id),
        db.prepare("DELETE FROM lists WHERE id = ?").bind(list.id),
      ]);
      return json({ ok: true });
    }
    if (seg[2] === "words" && seg.length === 3 && m === "POST") {
      const b = await body(request);
      const text = cleanWord(b.text);
      const max = await db.prepare("SELECT COALESCE(MAX(position), -1) AS p FROM words WHERE list_id = ?").bind(list.id).first();
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO words (id, list_id, parent_id, position, text, silent) VALUES (?, ?, ?, ?, ?, '[]')")
        .bind(id, list.id, pid, max.p + 1, text).run();
      return json({ id, text, silent: [], has_audio: false, audio_v: 0 }, 201);
    }
    if (seg[2] === "order" && m === "PUT") {
      const b = await body(request);
      if (!Array.isArray(b.ids)) fail(400, "Ordre invalide");
      await db.batch(b.ids.map((wid, i) => db.prepare("UPDATE words SET position = ? WHERE id = ? AND list_id = ?").bind(i, String(wid), list.id)));
      return json({ ok: true });
    }
  }

  // Mots
  if (seg[0] === "words" && seg[1]) {
    const word = await db.prepare("SELECT id, audio_type, audio_v FROM words WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!word) fail(404, "Mot introuvable");
    if (seg.length === 2 && m === "PATCH") {
      const b = await body(request);
      if (b.text !== undefined) await db.prepare("UPDATE words SET text = ? WHERE id = ?").bind(cleanWord(b.text), word.id).run();
      if (b.silent !== undefined) {
        const silent = Array.isArray(b.silent) ? b.silent.filter((n) => Number.isInteger(n) && n >= 0 && n < 100) : [];
        await db.prepare("UPDATE words SET silent = ? WHERE id = ?").bind(JSON.stringify(silent), word.id).run();
      }
      return json({ ok: true });
    }
    if (seg.length === 2 && m === "DELETE") {
      await db.prepare("DELETE FROM words WHERE id = ?").bind(word.id).run();
      return json({ ok: true });
    }
    if (seg[2] === "audio") {
      if (m === "GET") {
        const row = await db.prepare("SELECT audio, audio_type FROM words WHERE id = ?").bind(word.id).first();
        if (!row || !row.audio) fail(404, "Pas d'enregistrement");
        return withRange(request, new Response(new Uint8Array(row.audio), {
          headers: { "Content-Type": row.audio_type || "audio/mp4", "Cache-Control": "private, max-age=31536000, immutable", "Accept-Ranges": "bytes" },
        }));
      }
      if (m === "PUT") {
        const type = (request.headers.get("Content-Type") || "audio/mp4").split(";")[0].trim();
        if (!type.startsWith("audio/")) fail(400, "Format audio invalide");
        const buf = await request.arrayBuffer();
        if (!buf.byteLength) fail(400, "Enregistrement vide");
        if (buf.byteLength > MAX_AUDIO_BYTES) fail(413, "Enregistrement trop long");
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

  // Sessions
  if (seg[0] === "sessions") {
    if (seg.length === 1 && m === "GET") {
      const { results } = await db.prepare(
        `SELECT s.id, s.child_id, s.name, s.mode, s.list_ids, s.created_at,
           (SELECT COUNT(DISTINCT r.list_id) FROM results r WHERE r.session_id = s.id) AS lists_done
         FROM sessions s WHERE s.parent_id = ? ORDER BY s.created_at DESC`).bind(pid).all();
      return json(results.map((s) => ({ ...s, list_ids: JSON.parse(s.list_ids) })));
    }
    if (seg.length === 1 && m === "POST") {
      const b = await body(request);
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(String(b.child_id || ""), pid).first();
      if (!child) fail(400, "Choisis un enfant");
      const mode = b.mode === "continuous" ? "continuous" : "immediate";
      const ids = Array.isArray(b.list_ids) ? [...new Set(b.list_ids.map(String))] : [];
      if (!ids.length) fail(400, "Choisis au moins un groupe de mots");
      const owned = await db.prepare(`SELECT id FROM lists WHERE parent_id = ? AND id IN (${ids.map(() => "?").join(",")})`).bind(pid, ...ids).all();
      if (owned.results.length !== ids.length) fail(400, "Groupe de mots introuvable");
      const name = (typeof b.name === "string" && b.name.trim()) ? cleanName(b.name, "Le nom") : "Session du " + new Date().toLocaleDateString("fr-FR");
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO sessions (id, parent_id, child_id, name, mode, list_ids, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(id, pid, child.id, name, mode, JSON.stringify(ids), Date.now()).run();
      return json({ id }, 201);
    }
    const s = await db.prepare("SELECT * FROM sessions WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!s) fail(404, "Session introuvable");
    if (seg.length === 2 && m === "GET") {
      const child = await db.prepare("SELECT id, name, avatar FROM children WHERE id = ?").bind(s.child_id).first();
      const ids = JSON.parse(s.list_ids);
      const lists = [];
      for (const lid of ids) {
        const l = await db.prepare("SELECT id, name FROM lists WHERE id = ?").bind(lid).first();
        if (l) lists.push({ ...l, words: await listWords(db, l.id) });
      }
      return json({ id: s.id, name: s.name, mode: s.mode, child, lists });
    }
    if (seg.length === 2 && m === "DELETE") {
      await db.batch([
        db.prepare("DELETE FROM results WHERE session_id = ?").bind(s.id),
        db.prepare("DELETE FROM sessions WHERE id = ?").bind(s.id),
      ]);
      return json({ ok: true });
    }
    if (seg[2] === "results" && m === "POST") {
      const b = await body(request);
      const total = Math.max(0, Math.min(1000, Number(b.total) | 0));
      const good = Math.max(0, Math.min(total, Number(b.good) | 0));
      await db.prepare("INSERT INTO results (id, session_id, list_id, good, total, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), s.id, String(b.list_id || ""), good, total, Date.now()).run();
      return json({ ok: true }, 201);
    }
  }

  // Voix serveur optionnelle (Google Cloud TTS si une clé est configurée)
  if (p === "/api/tts" && m === "GET") return tts(request, url, env, ctx);

  fail(404, "Route inconnue");
}

async function listWords(db, listId) {
  const { results } = await db.prepare(
    "SELECT id, text, silent, audio_v, (audio IS NOT NULL) AS has_audio FROM words WHERE list_id = ? ORDER BY position").bind(listId).all();
  return results.map((w) => ({ id: w.id, text: w.text, silent: JSON.parse(w.silent || "[]"), has_audio: !!w.has_audio, audio_v: w.audio_v }));
}

// ---------------------------------------------------------------------------
// Authentification (PBKDF2 + cookie de session)
// ---------------------------------------------------------------------------
async function signup(request, env) {
  const b = await body(request);
  const email = cleanEmail(b.email);
  const password = String(b.password || "");
  if (password.length < 8) fail(400, "Le mot de passe doit faire au moins 8 caractères");
  const exists = await env.DB.prepare("SELECT id FROM parents WHERE email = ?").bind(email).first();
  if (exists) fail(409, "Un compte existe déjà avec cet e-mail");
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO parents (id, email, pass_hash, salt, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, email, hash, salt, Date.now()).run();
  return startSession(env, id, email, request);
}

async function login(request, env) {
  const b = await body(request);
  const email = cleanEmail(b.email);
  const row = await env.DB.prepare("SELECT id, pass_hash, salt FROM parents WHERE email = ?").bind(email).first();
  const hash = await hashPassword(String(b.password || ""), row ? row.salt : "00");
  if (!row || !timingSafeEqual(hash, row.pass_hash)) fail(401, "E-mail ou mot de passe incorrect");
  return startSession(env, row.id, email, request);
}

async function logout(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

async function startSession(env, parentId, email, request) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Date.now() + SESSION_DAYS * 86400000;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_sessions WHERE expires_at < ?").bind(Date.now()),
    env.DB.prepare("INSERT INTO auth_sessions (token_hash, parent_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), parentId, expires),
  ]);
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json({ email }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`,
  });
}

async function currentParent(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT p.id, p.email FROM auth_sessions s JOIN parents p ON p.id = s.parent_id
     WHERE s.token_hash = ? AND s.expires_at > ?`).bind(await sha256(token), Date.now()).first();
}

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations: 100000 }, key, 256);
  return toHex(new Uint8Array(bits));
}

async function sha256(text) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const toHex = (arr) => [...arr].map((x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => new Uint8Array((hex.match(/../g) || []).map((h) => parseInt(h, 16)));

function getCookie(request, name) {
  const c = request.headers.get("Cookie") || "";
  const m = c.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
async function body(request) {
  try { return await request.json(); } catch (_) { fail(400, "Requête invalide"); }
}
function cleanEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) fail(400, "Adresse e-mail invalide");
  return e;
}
function cleanName(v, label) {
  const s = String(v || "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!s) fail(400, `${label} est obligatoire`);
  return s.slice(0, 60);
}
function cleanWord(v) {
  const s = String(v || "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!s || !/\p{L}/u.test(s)) fail(400, "Le mot doit contenir au moins une lettre");
  if (s.length > MAX_WORD_LEN) fail(400, "Le mot est trop long");
  return s;
}
function cleanAvatar(v) {
  const s = String(v || "🦊").trim();
  return [...s].slice(0, 2).join("") || "🦊";
}

// ---------------------------------------------------------------------------
// Voix serveur optionnelle
// ---------------------------------------------------------------------------
async function tts(request, url, env, ctx) {
  const text = (url.searchParams.get("text") || "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!text || text.length > 80) fail(400, "Texte vide ou trop long");
  if (!env.GOOGLE_TTS_API_KEY) fail(503, "Aucune voix serveur configurée");
  const cacheKey = new Request(`${url.origin}/tts-cache?v=1&text=${encodeURIComponent(text)}`);
  const hit = await caches.default.match(cacheKey);
  if (hit) return withRange(request, hit);
  const res = await fetch(
    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(env.GOOGLE_TTS_API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: { text }, voice: { languageCode: "fr-FR", ssmlGender: "FEMALE" }, audioConfig: { audioEncoding: "MP3", speakingRate: 0.9 } }),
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
async function withRange(request, res) {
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

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}
