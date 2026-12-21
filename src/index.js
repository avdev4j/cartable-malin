/**
 * Worker Cartable Malin.
 * - Sert l'app (dossier public/).
 * - API JSON sous /api : comptes parents, enfants, mots tagués, sessions, enregistrements.
 * - Base Cloudflare D1 (binding DB), schéma créé automatiquement au premier appel.
 */
import { catalogWords, CATALOG_VERSION } from "../public/js/wordlists.js";
import {
  generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { handleMcp } from "./mcp.js";

const SESSION_COOKIE = "cm_session";
const SESSION_DAYS = 90;
/** Appareil connu : cookie gardé un an, même après la déconnexion. */
const DEVICE_COOKIE = "cm_device";
const DEVICE_DAYS = 365;
const MAX_AUDIO_BYTES = 1024 * 1024; // 1 Mo par enregistrement
const MAX_AUDIO_TOTAL = 60 * 1024 * 1024; // 60 Mo d'enregistrements par guide (environ 2 000 mots)
const MAX_WORDS = 5000; // mots par guide (le catalogue en apporte un peu plus de 400)
const MAX_CHILDREN = 60;
const MAX_SESSIONS = 2000;
const MAX_WORD_LEN = 60;
/** Jetons d'accès pour un assistant IA (serveur MCP) : 10 par guide au plus. */
const MAX_API_TOKENS = 10;
const API_TOKEN_PREFIX = "cm_";
/** OAuth (connecteur claude.ai…) : jeton d'accès d'une heure, renouvelé avec un jeton de renouvellement de 60 jours. */
const OAUTH_ACCESS_PREFIX = "cmo_";
const OAUTH_REFRESH_PREFIX = "cmr_";
const OAUTH_ACCESS_SECONDS = 3600;
const OAUTH_REFRESH_DAYS = 60;
const OAUTH_CODE_MINUTES = 10;
/** Assistants autorisés par OAuth : au-delà, le plus ancien est retiré (chaque nouvelle connexion en crée un). */
const MAX_OAUTH_GRANTS = 10;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Découverte OAuth (RFC 9728 et RFC 8414) : où s'autoriser pour utiliser le serveur MCP.
    if (url.pathname.startsWith("/.well-known/oauth-")) return oauthMetadata(url, env);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      if (crossSite(request, url)) fail(403, "Requête refusée");
      await ensureSchema(env);
      if (url.pathname === "/api/mcp") return await mcp(request, url, env, ctx);
      return await route(request, url, env, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        if (err.status === 429) log("rate_limited", { path: url.pathname });
        return json({ error: err.message }, err.status);
      }
      log("error", { method: request.method, path: url.pathname.replace(/[0-9a-f-]{36}/g, ":id"), message: String(err && err.message), stack: String(err && err.stack).slice(0, 800) });
      return json({ error: "Erreur serveur" }, 500);
    }
  },
};

/**
 * Une requête qui écrit (POST, PUT, PATCH, DELETE) doit venir de l'app elle-même.
 * En plus du cookie SameSite=Lax et du JSON obligatoire : un autre site ne peut rien changer, même par un formulaire.
 */
function crossSite(request, url) {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return true;
  const site = request.headers.get("Sec-Fetch-Site");
  return site === "cross-site" || site === "same-site";
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// ---------------------------------------------------------------------------
// Schéma
// ---------------------------------------------------------------------------
let schemaReady = false;
/** Version du schéma : les migrations ne tournent qu'une fois (au lieu de chaque démarrage du Worker). */
const SCHEMA_VERSION = 20;

async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) fail(503, "Base de données non configurée");
  const db = env.DB;
  // Une seule lecture au démarrage du Worker ; la table meta n'est créée que sur une base neuve.
  let row;
  try {
    row = await db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").first();
  } catch (_) {
    await db.prepare("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
    row = null;
  }
  const version = row ? Number(row.value) : 0;
  if (version < SCHEMA_VERSION) {
    await migrate(db, version);
    await db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(String(SCHEMA_VERSION)).run();
    log("schema_migrated", { from: version, to: SCHEMA_VERSION });
  }
  await upgradePictureCodes(db);
  schemaReady = true;
}

/**
 * Codes en images : 5 images au lieu de 4 (16^5 combinaisons au lieu de 16^4). Les anciens codes gardent leurs 4 images
 * et en reçoivent une 5e à la fin ; les appareils déjà connectés le restent. Suivi à part (clé picture_codes de meta),
 * pour ne pas se mélanger aux versions du schéma.
 */
async function upgradePictureCodes(db) {
  const done = await db.prepare("SELECT value FROM meta WHERE key = 'picture_codes'").first();
  if (done && done.value === "5") return;
  const { results } = await db.prepare("SELECT id, access_code FROM children WHERE access_code GLOB 'IMG[A-Z][A-Z][A-Z][A-Z]'").all();
  for (const c of results) {
    for (let k = 0; k < 20; k++) {
      const code = c.access_code + newPictureCode().slice(-1);
      if (await db.prepare("SELECT id FROM children WHERE access_code = ?").bind(code).first()) continue;
      await db.prepare("UPDATE children SET access_code = ? WHERE id = ?").bind(code, c.id).run();
      break;
    }
  }
  await db.prepare("INSERT INTO meta (key, value) VALUES ('picture_codes', '5') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  if (results.length) log("picture_codes_upgraded", { count: results.length });
}

async function migrate(db, version) {
  const tryRun = async (sql) => { try { await db.prepare(sql).run(); } catch (_) { /* déjà fait */ } };
  if (version < 1) {
    // Tables de base (base neuve), puis colonnes ajoutées au fil des versions (bases existantes).
    await db.batch([
      `CREATE TABLE IF NOT EXISTS parents (
        id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, parent_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS children (
        id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '🦊', created_at INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS words (
        id TEXT PRIMARY KEY, list_id TEXT NOT NULL, parent_id TEXT NOT NULL, position INTEGER NOT NULL,
        text TEXT NOT NULL, silent TEXT NOT NULL DEFAULT '[]', audio BLOB, audio_type TEXT, audio_v INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, child_id TEXT NOT NULL, name TEXT NOT NULL,
        mode TEXT NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS word_results (
        id TEXT PRIMARY KEY, session_id TEXT NOT NULL, child_id TEXT NOT NULL, list_id TEXT NOT NULL,
        word_id TEXT NOT NULL, success INTEGER NOT NULL, attempts INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS word_results_child ON word_results(child_id)`,
      `CREATE TABLE IF NOT EXISTS evals (
        id TEXT PRIMARY KEY, session_id TEXT NOT NULL, child_id TEXT NOT NULL, level INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS evals_child ON evals(child_id)`,
      `CREATE TABLE IF NOT EXISTS kid_sessions (token_hash TEXT PRIMARY KEY, child_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
    ].map((s) => db.prepare(s)));
    for (const sql of [
      "ALTER TABLE children ADD COLUMN settings TEXT NOT NULL DEFAULT '{}'",
      "ALTER TABLE children ADD COLUMN access_code TEXT",
      "ALTER TABLE sessions ADD COLUMN level TEXT NOT NULL DEFAULT 'normal'",
      "ALTER TABLE sessions ADD COLUMN review INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE sessions ADD COLUMN word_ids TEXT NOT NULL DEFAULT '[]'",
      "ALTER TABLE word_results ADD COLUMN play_id TEXT",
      "ALTER TABLE word_results ADD COLUMN answer TEXT",
      "ALTER TABLE word_results ADD COLUMN hints INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE word_results ADD COLUMN session_name TEXT",
      "ALTER TABLE word_results ADD COLUMN list_name TEXT",
      "ALTER TABLE word_results ADD COLUMN mode TEXT",
      "ALTER TABLE word_results ADD COLUMN level TEXT",
      "ALTER TABLE word_results ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE evals ADD COLUMN play_id TEXT",
      "ALTER TABLE words ADD COLUMN text_key TEXT",
      "ALTER TABLE words ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'",
      "ALTER TABLE parents ADD COLUMN catalog_v INTEGER NOT NULL DEFAULT 0",
      "CREATE INDEX IF NOT EXISTS words_key ON words(parent_id, text_key)",
    ]) await tryRun(sql);
    // Clé d'unicité des mots (minuscules avec accents, comme JavaScript : SQLite ne sait pas mettre « É » en minuscule).
    for (;;) {
      const { results } = await db.prepare("SELECT id, text FROM words WHERE text_key IS NULL LIMIT 500").all();
      if (!results.length) break;
      await db.batch(results.map((w) => db.prepare("UPDATE words SET text_key = ? WHERE id = ?").bind(wordKey(w.text), w.id)));
    }
  }
  if (version < 2) {
    for (const sql of [
      "ALTER TABLE parents ADD COLUMN recovery_hash TEXT",
      "CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)",
      "ALTER TABLE sessions ADD COLUMN article INTEGER NOT NULL DEFAULT 0",
      // Boîtes de révision (Leitner) : un mot réussi monte d'une boîte et revient plus tard, un mot raté retourne en boîte 1.
      `CREATE TABLE IF NOT EXISTS word_boxes (
        child_id TEXT NOT NULL, word_id TEXT NOT NULL, box INTEGER NOT NULL, due_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        PRIMARY KEY (child_id, word_id))`,
    ]) await tryRun(sql);
  }
  if (version < 3) {
    for (const sql of [
      // Types de mission (recomposer, lettres manquantes, bon mot parmi 3, tables de multiplication).
      "ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'spell'",
      "ALTER TABLE sessions ADD COLUMN config TEXT NOT NULL DEFAULT '{}'",
      "ALTER TABLE word_results ADD COLUMN item TEXT", // énoncé d'un exercice qui n'est pas un mot (« 3 × 4 »)
      // Nettoyage : anciens groupes de mots et anciens résultats par groupe (remplacés par word_results).
      "DROP TABLE IF EXISTS list_words",
      "DROP TABLE IF EXISTS lists",
      "DROP TABLE IF EXISTS results",
      "ALTER TABLE sessions DROP COLUMN list_ids",
      "CREATE INDEX IF NOT EXISTS word_results_session ON word_results(session_id)",
    ]) await tryRun(sql);
  }
  if (version < 4) {
    for (const sql of [
      // Passkeys du guide, et défis WebAuthn en attente (5 minutes).
      `CREATE TABLE IF NOT EXISTS passkeys (
        id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0,
        transports TEXT NOT NULL DEFAULT '[]', name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER)`,
      "CREATE INDEX IF NOT EXISTS passkeys_parent ON passkeys(parent_id)",
      `CREATE TABLE IF NOT EXISTS webauthn_challenges (
        id TEXT PRIMARY KEY, challenge TEXT NOT NULL, parent_id TEXT, expires_at INTEGER NOT NULL)`,
    ]) await tryRun(sql);
  }
  if (version < 5) {
    // Consignes enregistrées par le guide (jouées comme des fichiers audio : marchent aussi en mode silencieux sur iPhone).
    await tryRun(`CREATE TABLE IF NOT EXISTS phrases (
      parent_id TEXT NOT NULL, key TEXT NOT NULL, audio BLOB NOT NULL, audio_type TEXT NOT NULL, v INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (parent_id, key))`);
  }
  if (version < 6) {
    // Index : sans eux, D1 parcourt toute la table (tous les guides) et compte chaque ligne lue dans le quota gratuit.
    for (const sql of [
      "CREATE INDEX IF NOT EXISTS children_parent ON children(parent_id)",
      "CREATE INDEX IF NOT EXISTS children_code ON children(access_code)",
      "CREATE INDEX IF NOT EXISTS sessions_parent ON sessions(parent_id, created_at)",
      "CREATE INDEX IF NOT EXISTS sessions_child ON sessions(child_id, created_at)",
      "CREATE INDEX IF NOT EXISTS word_boxes_word ON word_boxes(word_id)",
      "CREATE INDEX IF NOT EXISTS auth_sessions_parent ON auth_sessions(parent_id)",
      "CREATE INDEX IF NOT EXISTS auth_sessions_expires ON auth_sessions(expires_at)",
      "CREATE INDEX IF NOT EXISTS kid_sessions_child ON kid_sessions(child_id)",
      "CREATE INDEX IF NOT EXISTS kid_sessions_expires ON kid_sessions(expires_at)",
      // Résultats d'un enfant du plus récent au plus ancien (stats, historique) : remplace l'index sur child_id seul.
      "CREATE INDEX IF NOT EXISTS word_results_child_time ON word_results(child_id, created_at)",
      "DROP INDEX IF EXISTS word_results_child",
    ]) await tryRun(sql);
  }
  if (version < 7) {
    for (const sql of [
      // Mots de départ partagés : un compte créé après cette version ne reçoit plus sa copie des ~400 mots.
      "ALTER TABLE parents ADD COLUMN shared_catalog INTEGER NOT NULL DEFAULT 0",
      // Mots de départ que le guide a supprimés (ou renommés) : ils ne lui sont plus montrés.
      "CREATE TABLE IF NOT EXISTS catalog_hidden (parent_id TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (parent_id, key))",
    ]) await tryRun(sql);
  }
  if (version < 8) {
    for (const sql of [
      // Compte désactivé par le superadmin : plus de connexion, ni pour le guide ni pour ses enfants (rien n'est effacé).
      "ALTER TABLE parents ADD COLUMN disabled_at INTEGER",
      // Compte créé par le superadmin avec un mot de passe provisoire : le guide en choisit un autre à la première connexion.
      "ALTER TABLE parents ADD COLUMN must_reset INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE parents ADD COLUMN last_login_at INTEGER",
      // Stats globales du superadmin par période, sans parcourir toute la table pour chaque semaine.
      "CREATE INDEX IF NOT EXISTS word_results_time ON word_results(created_at)",
    ]) await tryRun(sql);
  }
  if (version < 9) {
    // Dernière visite des guides déjà connectés avant la v8 : leur session la plus récente
    // (ouverte SESSION_DAYS jours avant son expiration), ou à défaut le dernier jeu d'un de leurs enfants.
    await tryRun(`UPDATE parents SET last_login_at = COALESCE(
        (SELECT MAX(s.expires_at) - ${SESSION_DAYS * 86400000} FROM auth_sessions s WHERE s.parent_id = parents.id),
        (SELECT MAX(r.created_at) FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = parents.id))
      WHERE last_login_at IS NULL`);
  }
  if (version < 10) {
    // Parcours : numéro de l'étape jouée (vide pour une mission simple).
    await tryRun("ALTER TABLE word_results ADD COLUMN step INTEGER");
  }
  if (version < 11) {
    // Langue de chaque mot (fr ou en). Une mission ne mélange pas les langues.
    await tryRun("ALTER TABLE words ADD COLUMN lang TEXT NOT NULL DEFAULT 'fr'");
  }
  if (version < 12) {
    // La Récré : applis de jeu en accès libre. Une ligne par enfant et par appli : désinstallée ou non (choix du guide),
    // ce que l'enfant y a fait pousser (data, JSON court), et deux compteurs pour les stats du guide.
    await tryRun(`CREATE TABLE IF NOT EXISTS child_apps (
      child_id TEXT NOT NULL, app_id TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '{}',
      opens INTEGER NOT NULL DEFAULT 0, items INTEGER NOT NULL DEFAULT 0, updated_at INTEGER,
      PRIMARY KEY (child_id, app_id))`);
  }
  if (version < 13) {
    // Sons en blocs : découpe en graphèmes corrigée par le guide (liste JSON des lettres reliées à la suivante).
    // Vide (NULL) : découpe automatique.
    await tryRun("ALTER TABLE words ADD COLUMN graphemes TEXT");
  }
  if (version < 14) {
    // La Récré d'enfants dont le compte a été supprimé avant que la suppression n'efface aussi cette table.
    await tryRun("DELETE FROM child_apps WHERE child_id NOT IN (SELECT id FROM children)");
  }
  if (version < 15) {
    // Code de famille : un par guide, porté par le lien et le QR code de ses enfants. Un code enfant ne vaut que dans sa famille.
    await tryRun("ALTER TABLE parents ADD COLUMN family_code TEXT");
    for (;;) {
      const { results } = await db.prepare("SELECT id FROM parents WHERE family_code IS NULL LIMIT 200").all();
      if (!results.length) break;
      await db.batch(results.map((g) => db.prepare("UPDATE parents SET family_code = ? WHERE id = ?").bind(newFamilyCode(), g.id)));
    }
    await tryRun("CREATE UNIQUE INDEX IF NOT EXISTS parents_family ON parents(family_code)");
    await tryRun("CREATE INDEX IF NOT EXISTS children_parent_code ON children(parent_id, access_code)");
  }
  if (version < 16) {
    // Appareils connus : un appareil où le guide s'est déjà connecté n'est pas bloqué par la limite d'essais par e-mail.
    await tryRun(`CREATE TABLE IF NOT EXISTS known_devices (token_hash TEXT NOT NULL, parent_id TEXT NOT NULL, expires_at INTEGER NOT NULL,
      PRIMARY KEY (token_hash, parent_id))`);
    await tryRun("CREATE INDEX IF NOT EXISTS known_devices_parent ON known_devices(parent_id)");
  }
  if (version < 17) {
    // Hors connexion : une partie jouée sans internet est envoyée plus tard. On le note (offline), on garde
    // la dernière fois que l'appareil de l'enfant a pris ses missions (synced_at), et chaque envoi porte
    // un identifiant (kid_sends) : renvoyé après une coupure, il n'est pas compté deux fois.
    await tryRun("ALTER TABLE word_results ADD COLUMN offline INTEGER NOT NULL DEFAULT 0");
    await tryRun("ALTER TABLE children ADD COLUMN synced_at INTEGER");
    await tryRun(`CREATE TABLE IF NOT EXISTS kid_sends (child_id TEXT NOT NULL, send_id TEXT NOT NULL, created_at INTEGER NOT NULL,
      PRIMARY KEY (child_id, send_id))`);
  }
  if (version < 18) {
    // Jetons d'accès pour un assistant IA (serveur MCP, /api/mcp). Seule l'empreinte du jeton est gardée.
    await tryRun(`CREATE TABLE IF NOT EXISTS api_tokens (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, parent_id TEXT NOT NULL,
      name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER)`);
    await tryRun("CREATE INDEX IF NOT EXISTS api_tokens_parent ON api_tokens(parent_id)");
  }
  if (version < 19) {
    // OAuth pour le serveur MCP : un assistant autorisé est une ligne d'api_tokens (kind « oauth ») dont le jeton
    // d'accès expire et se renouvelle. Les clients s'inscrivent eux-mêmes (oauth_clients) ; les codes ne servent qu'une fois.
    for (const sql of [
      "ALTER TABLE api_tokens ADD COLUMN kind TEXT NOT NULL DEFAULT 'token'",
      "ALTER TABLE api_tokens ADD COLUMN client_id TEXT",
      "ALTER TABLE api_tokens ADD COLUMN expires_at INTEGER",
      "ALTER TABLE api_tokens ADD COLUMN refresh_hash TEXT",
      "ALTER TABLE api_tokens ADD COLUMN refresh_expires_at INTEGER",
      // Le jeton de renouvellement d'avant : s'il revient, c'est qu'il a été copié, et l'accès est coupé.
      "ALTER TABLE api_tokens ADD COLUMN prev_refresh_hash TEXT",
      "CREATE UNIQUE INDEX IF NOT EXISTS api_tokens_refresh ON api_tokens(refresh_hash)",
      `CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, client_name TEXT NOT NULL, parent_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
    ]) await tryRun(sql);
  }
  if (version < 20) {
    // Jours joués gardés quand le guide remet les stats à zéro : l'album d'autocollants de l'enfant ne se vide pas.
    await tryRun("CREATE TABLE IF NOT EXISTS play_days (child_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (child_id, day))");
  }
}

/** Les phrases fixes que le guide peut enregistrer (le texte est côté app, dans say.js).
 * Une version par langue de l'interface : « bravo » en français, « bravo_en » en anglais. */
const PHRASE_BASE_KEYS = ["instr_spell", "instr_missing", "instr_choose", "instr_syllables", "instr_mult", "instr_mult_type", "instr_mult_build", "instr_mult_fill", "bravo", "almost", "try_other", "hint_wait",
  "end", "choose_mission", "feel_1", "feel_2", "feel_3", "feel_4", "feel_5"];
const PHRASE_KEYS = [...PHRASE_BASE_KEYS, ...PHRASE_BASE_KEYS.map((k) => k + "_en")];

async function phraseVersions(db, parentId) {
  const { results } = await db.prepare("SELECT key, v FROM phrases WHERE parent_id = ?").bind(parentId).all();
  return Object.fromEntries(results.map((r) => [r.key, r.v]));
}

async function phraseAudio(request, db, parentId, key) {
  const row = await db.prepare("SELECT audio, audio_type FROM phrases WHERE parent_id = ? AND key = ?").bind(parentId, key).first();
  if (!row) fail(404, "Pas d'enregistrement");
  return withRange(request, new Response(new Uint8Array(row.audio), {
    headers: audioHeaders(row.audio_type),
  }));
}

/** Journal structuré (visible dans Workers Logs). Jamais de donnée personnelle. */
function log(event, data = {}) {
  console.log(JSON.stringify({ event, ...data }));
}

/**
 * Deux mots sont le même mot s'ils ne diffèrent que par les majuscules, les espaces ou l'apostrophe.
 * Un mot anglais a sa clé à part (« en:orange » n'est pas « orange ») : le même texte peut exister dans les deux langues.
 */
function wordKey(text, lang = "fr") {
  const key = String(text || "").normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
  return lang === "en" ? "en:" + key : key;
}
/** Langues possibles pour un mot. */
const WORD_LANGS = ["fr", "en"];
const cleanLang = (v) => (WORD_LANGS.includes(v) ? v : "fr");

// ---------------------------------------------------------------------------
// Routage
// ---------------------------------------------------------------------------
async function route(request, url, env, ctx, viaToken = null) {
  const m = request.method;
  const p = url.pathname.replace(/\/+$/, "");
  const seg = p.split("/").slice(2); // après /api

  // Comptes
  if (p === "/api/auth/signup" && m === "POST") return signup(request, env);
  if (p === "/api/auth/login" && m === "POST") return login(request, env);
  if (p === "/api/auth/logout" && m === "POST") return logout(request, env);
  if (p === "/api/auth/recover" && m === "POST") return recover(request, env);
  if (p === "/api/auth/passkey/options" && m === "POST") return passkeyLoginOptions(request, env);
  if (p === "/api/auth/passkey" && m === "POST") return passkeyLogin(request, env);

  // Accès enfant (cookie séparé, droits limités à ses propres sessions)
  if (p === "/api/kid/login" && m === "POST") return kidLogin(request, env);
  if (p === "/api/kid/logout" && m === "POST") return kidLogout(request, env);
  if (seg[0] === "kid") return kidRoute(request, seg.slice(1), m, env);
  // OAuth : inscription d'un client et échange de jetons (appelés par l'assistant, sans cookie).
  if (p === "/api/oauth/register" && m === "POST") return oauthRegister(request, env);
  if (p === "/api/oauth/token" && m === "POST") return oauthToken(request, env);

  // viaToken : appel du serveur MCP, pour le guide du jeton. Il n'atteint ni le compte (mot de passe, passkeys, jetons…)
  // ni les voix enregistrées : un assistant ne peut pas prendre la main sur le compte.
  if (viaToken && (seg[0] === "account" || seg[0] === "oauth" || seg[0] === "phrases" || seg[0] === "kid" || seg[0] === "auth" || seg[0] === "tts" || seg[2] === "audio")) fail(403, "Réservé à l'app");
  const parent = viaToken || await currentParent(request, env);
  if (!parent) fail(401, "Non connecté");
  const db = env.DB;
  const pid = parent.id;

  // Mot de passe provisoire (compte créé par le superadmin) : rien d'autre tant qu'il n'est pas changé.
  if (parent.must_reset && p !== "/api/me" && p !== "/api/account/first-password") fail(403, "Choisis d'abord ton nouveau mot de passe");
  if (p === "/api/me" && m === "GET") {
    // Les mots intégrés sont mis à disposition de chaque parent (une fois par version du catalogue).
    if (!parent.shared_catalog && (parent.catalog_v || 0) < CATALOG_VERSION) await seedCatalog(db, pid);
    // Dernière visite : une session reste ouverte 90 jours, la connexion seule ne suffit pas.
    // /api/me est appelé à chaque ouverture de l'app ; une écriture par heure au plus.
    if (!parent.last_login_at || Date.now() - parent.last_login_at > 3600000) {
      await db.prepare("UPDATE parents SET last_login_at = ? WHERE id = ?").bind(Date.now(), pid).run();
    }
    // admin_check : aide à vérifier le réglage SUPERADMIN_EMAIL sans jamais révéler sa valeur.
    const adminSet = !!String(env.SUPERADMIN_EMAIL || "").trim();
    return json({ email: parent.email, has_recovery: !!parent.recovery_hash, is_admin: isAdmin(env, parent), must_reset: !!parent.must_reset,
      admin_check: !adminSet ? "absent" : isAdmin(env, parent) ? "toi" : "autre" });
  }
  if (seg[0] === "admin") {
    // Jamais pour un assistant IA (jeton ou OAuth) : il lit des textes écrits par d'autres (e-mails, prénoms) et ne doit
    // pas pouvoir toucher aux autres comptes. L'administration ne se fait que dans l'app.
    if (!isAdmin(env, parent) || viaToken) fail(403, "Réservé à l'administrateur");
    return adminRoute(request, seg.slice(1), m, env, parent);
  }
  if (seg[0] === "account") return accountRoute(request, seg.slice(1), m, env, parent);
  // OAuth : écran « Autoriser cet assistant », avec le compte connecté.
  if (p === "/api/oauth/authorize" && (m === "GET" || m === "POST")) return oauthAuthorize(request, url, env, parent);
  if (seg[0] === "phrases") {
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
  }

  // Enfants
  if (seg[0] === "children") {
    if (seg.length === 1 && m === "GET") {
      const { results } = await db.prepare("SELECT id, name, avatar, settings, access_code FROM children WHERE parent_id = ? ORDER BY created_at").bind(pid).all();
      return json(results.map((c) => ({ ...childOut(c), access_code: c.access_code || null, family_code: parent.family_code })));
    }
    if (seg.length === 1 && m === "POST") {
      const b = await body(request);
      await underQuota(db, "SELECT COUNT(*) AS n FROM children WHERE parent_id = ?", pid, MAX_CHILDREN, "Tu ne peux pas ajouter plus de 60 enfants");
      const name = cleanName(b.name, "Le prénom");
      const avatar = cleanAvatar(b.avatar);
      const id = crypto.randomUUID();
      // Réglages de départ facultatifs (sinon ceux par défaut).
      const settings = cleanSettings(b.settings);
      await db.prepare("INSERT INTO children (id, parent_id, name, avatar, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, pid, name, avatar, JSON.stringify(settings), Date.now()).run();
      return json({ id, name, avatar, settings, access_code: null }, 201);
    }
    if (seg.length === 3 && seg[2] === "history" && m === "GET") {
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      return json(await childHistory(db, child.id));
    }
    if (seg.length === 3 && seg[2] === "access" && (m === "POST" || m === "DELETE")) {
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      // Nouveau code (l'ancien ne marche plus, et les appareils connectés sont déconnectés) ou suppression.
      let code = null;
      if (m === "POST") {
        const b = await body(request).catch(() => ({}));
        if (b && b.pictures) {
          // Code en images : 4 images parmi 16, plus facile qu'un code à recopier pour un enfant dys.
          for (let i = 0; i < 20 && !code; i++) {
            const c = newPictureCode();
            if (!(await db.prepare("SELECT id FROM children WHERE parent_id = ? AND access_code = ?").bind(pid, c).first())) code = c;
          }
          if (!code) fail(503, "Réessaie dans un instant");
        } else if (b && b.code) {
          code = cleanAccessCode(b.code);
          // « IMG… » : forme des codes en images, tirés au hasard par le serveur. Un code choisi ne peut pas la prendre.
          if (code.startsWith("IMG")) fail(400, "Choisis un code qui ne commence pas par IMG");
          // Un code n'est unique que dans la famille : la réponse « déjà utilisé » ne dit rien des autres guides.
          const taken = await db.prepare("SELECT id FROM children WHERE parent_id = ? AND access_code = ? AND id <> ?").bind(pid, code, child.id).first();
          if (taken) fail(409, "Ce code est déjà utilisé, choisis-en un autre");
        } else {
          code = newAccessCode();
        }
      }
      await db.batch([
        db.prepare("UPDATE children SET access_code = ? WHERE id = ?").bind(code, child.id),
        db.prepare("DELETE FROM kid_sessions WHERE child_id = ?").bind(child.id),
      ]);
      return json({ access_code: code, family_code: parent.family_code });
    }
    if (seg.length === 3 && seg[2] === "stats" && m === "DELETE") {
      // Remise à zéro : résultats, historique et ressentis. Les sessions, mots, réglages et autocollants restent.
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      await db.batch([
        db.prepare(`INSERT OR IGNORE INTO play_days (child_id, day) SELECT DISTINCT child_id, ${PLAY_DAY} FROM word_results WHERE child_id = ?`).bind(child.id),
        db.prepare("DELETE FROM word_results WHERE child_id = ?").bind(child.id),
        db.prepare("DELETE FROM evals WHERE child_id = ?").bind(child.id),
        db.prepare("DELETE FROM word_boxes WHERE child_id = ?").bind(child.id),
        // La Récré : les compteurs repartent de zéro ; le jardin et les applis désinstallées restent.
        db.prepare("UPDATE child_apps SET opens = 0, items = 0 WHERE child_id = ?").bind(child.id),
      ]);
      return json({ ok: true });
    }
    if (seg.length === 3 && seg[2] === "advance" && m === "POST") {
      // Pour tester la mission du jour : les révisions de l'enfant avancent d'un jour (ou plus).
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      const b = await body(request);
      const days = Math.max(1, Math.min(30, Number(b.days) | 0 || 1));
      await db.prepare("UPDATE word_boxes SET due_at = due_at - ? WHERE child_id = ?").bind(days * 86400000, child.id).run();
      return json({ ok: true, days });
    }
    if (DAILY[seg[2]]) {
      // Mission du jour (mots ou calculs) jouée depuis l'espace du guide.
      const child = await db.prepare("SELECT id, parent_id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      const s = await DAILY[seg[2]](db, child);
      if (seg.length === 3 && m === "GET") return json(await sessionPayload(db, s, "/api/words", stepParam(request)));
      if (seg[3] === "results" && m === "POST") return saveResults(db, s, await body(request));
      if (seg[3] === "eval" && m === "POST") return saveEval(db, s, await body(request));
    }
    if (seg[2] === "apps") {
      // La Récré vue par le guide : applis désinstallées pour cet enfant et ce qu'il y a fait.
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      if (seg.length === 3 && m === "GET") return json(await childApps(db, child.id));
      if (seg.length === 4 && m === "PUT") {
        const app = cleanAppId(seg[3]);
        const b = await body(request);
        await ensureAppRow(db, child.id, app);
        await db.prepare("UPDATE child_apps SET off = ? WHERE child_id = ? AND app_id = ?").bind(b && b.off ? 1 : 0, child.id, app).run();
        return json({ ok: true });
      }
    }
    if (seg.length === 3 && seg[2] === "stats" && m === "GET") {
      const child = await db.prepare("SELECT id, name, avatar, synced_at FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      return json(await childStats(db, child));
    }
    if (seg.length === 2) {
      const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
      if (!child) fail(404, "Enfant introuvable");
      if (m === "PATCH") {
        const b = await body(request);
        if (b.name !== undefined) await db.prepare("UPDATE children SET name = ? WHERE id = ?").bind(cleanName(b.name, "Le prénom"), seg[1]).run();
        if (b.avatar !== undefined) await db.prepare("UPDATE children SET avatar = ? WHERE id = ?").bind(cleanAvatar(b.avatar), seg[1]).run();
        if (b.settings !== undefined) await db.prepare("UPDATE children SET settings = ? WHERE id = ?").bind(JSON.stringify(cleanSettings(b.settings)), seg[1]).run();
        return json({ ok: true });
      }
      if (m === "DELETE") {
        const sessions = await db.prepare("SELECT id FROM sessions WHERE child_id = ?").bind(seg[1]).all();
        const ops = [db.prepare("DELETE FROM word_boxes WHERE child_id = ?").bind(seg[1])];
        ops.push(db.prepare("DELETE FROM sessions WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM word_results WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM evals WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM play_days WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM kid_sessions WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM child_apps WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM kid_sends WHERE child_id = ?").bind(seg[1]));
        ops.push(db.prepare("DELETE FROM children WHERE id = ?").bind(seg[1]));
        await db.batch(ops);
        return json({ ok: true });
      }
    }
  }

  // Groupes de mots
  // Les groupes de mots ont été remplacés par des mots tagués (les anciennes tables restent, inutilisées).

  if (seg[0] === "words" && seg.length === 1 && m === "GET") {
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
  if (seg[0] === "words" && seg.length === 1 && m === "POST") {
    const b = await body(request);
    const w = await findOrCreateWord(db, parent, b.text, b.silent, b.tags, cleanLang(b.lang), Number(env.WORD_LIMIT) || MAX_WORDS); // WORD_LIMIT : seulement pour les tests locaux
    return json({ ...(await getWord(db, w.id)), created: w.created }, w.created ? 201 : 200);
  }
  // Ajoute (ou retire) un tag à plusieurs mots d'un coup.
  if (seg[0] === "words" && seg[1] === "tags" && seg.length === 2 && m === "POST") {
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
      let tags = JSON.parse(w.tags || "[]");
      if (remove) tags = tags.filter((t) => tagKey(t) !== tagKey(remove));
      if (add) tags = cleanTags([...tags, add]);
      return db.prepare("UPDATE words SET tags = ? WHERE id = ?").bind(JSON.stringify(tags), w.id);
    });
    if (ops.length) await db.batch(ops);
    return json({ ok: true, count: ops.length });
  }
  if (seg[0] === "words" && seg[1]) {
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

  // Sessions
  if (seg[0] === "sessions") {
    if (seg.length === 1 && m === "GET") {
      const { results } = await db.prepare(
        `SELECT s.id, s.child_id, s.name, s.mode, s.level, s.review, s.article, s.kind, s.config, s.word_ids, s.created_at,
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
      await db.prepare("INSERT INTO sessions (id, parent_id, child_id, name, mode, level, review, article, kind, config, word_ids, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, pid, v.child_id, v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.config), JSON.stringify(v.word_ids), Date.now()).run();
      return json({ id }, 201);
    }
    const s = await db.prepare("SELECT * FROM sessions WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!s) fail(404, "Mission introuvable");
    if (seg.length === 2 && m === "GET") return json(await sessionPayload(db, s, "/api/words", stepParam(request)));
    if (seg.length === 2 && m === "PATCH") {
      const v = await validSession(db, parent, await body(request));
      await db.prepare("UPDATE sessions SET child_id = ?, name = ?, mode = ?, level = ?, review = ?, article = ?, kind = ?, config = ?, word_ids = ? WHERE id = ?")
        .bind(v.child_id, v.name, v.mode, v.level, v.review, v.article, v.kind, JSON.stringify(v.config), JSON.stringify(v.word_ids), s.id).run();
      return json({ ok: true });
    }
    if (seg.length === 2 && m === "DELETE") {
      // Les résultats par mot et les ressentis sont gardés pour les statistiques de l'enfant.
      await db.prepare("DELETE FROM sessions WHERE id = ?").bind(s.id).run();
      return json({ ok: true });
    }
    if (seg[2] === "results" && m === "POST") return saveResults(db, s, await body(request));
    if (seg[2] === "eval" && m === "POST") return saveEval(db, s, await body(request));
  }

  // Voix serveur optionnelle (Google Cloud TTS si une clé est configurée)
  if (p === "/api/tts" && m === "GET") return tts(request, url, env, ctx, pid);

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
const STEP_KINDS = ["choose", "syllables", "missing", "spell"];
const MAX_STEPS = 4;
/** Une partie de parcours est finie quand elle a des résultats à la dernière étape. */
const FINISHED = "(s.kind != 'path' OR r.step = json_array_length(json_extract(s.config, '$.steps')))";

/** Étapes d'une mission : celles d'un parcours, ou null pour une mission simple. */
function pathSteps(s) {
  if (Array.isArray(s.steps)) return s.steps.length > 1 ? s.steps : null; // mission du jour
  if (s.kind !== "path") return null;
  try { const st = JSON.parse(s.config || "{}").steps; return Array.isArray(st) && st.length ? st : null; } catch (_) { return null; }
}

/** Le numéro d'étape demandé (?step=2), ou 0. */
const stepParam = (request) => Number(new URL(request.url).searchParams.get("step")) | 0;

/** ~ minuit à Paris (2 h UTC) : le dernier passé, pas celui à venir (entre 0 h et 2 h UTC, ce serait demain). */
const startOfDay = (t) => { const d = new Date(t); d.setUTCHours(2, 0, 0, 0); return d.getTime() > t ? d.getTime() - 86400000 : d.getTime(); };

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
async function pathInfo(db, s) {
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

function stepSession(s, steps, n) {
  const st = steps[n - 1];
  return { ...s, kind: st.kind, level: st.level || s.level, word_ids: st.word_ids ? JSON.stringify(st.word_ids) : s.word_ids };
}

/** Contenu d'une mission ; pour un parcours, celui d'une étape (demandée, ou celle où en est l'enfant). */
async function sessionPayload(db, s, wordsBase = "/api/words", step = 0) {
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

async function saveResults(db, s, b) {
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
  const now = playedAt(b);
  const offline = playedOffline(b) ? 1 : 0;
  const listId = String(b.list_id || "").slice(0, 64);
  const playId = String(b.play_id || "").slice(0, 64) || null;
  const ops = [];
  const sticker = await stickers(db, s.child_id);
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
    const mult = /^mult:(\d{1,2})x(\d{1,2})$/.exec(String(w.word_id || ""));
    if (mult) {
      // Exercice qui n'est pas un mot : l'énoncé est gardé tel quel.
      ops.push(db.prepare(
        `INSERT INTO word_results (id, session_id, child_id, list_id, word_id, success, attempts, created_at,
           play_id, answer, hints, session_name, list_name, mode, level, skipped, item, offline)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), s.id, s.child_id, listId, mult[0], w.success ? 1 : 0,
          Math.max(1, Math.min(99, Number(w.attempts) | 0)), now + i, playId,
          typeof w.answer === "string" ? w.answer.slice(0, 20) : null, 0, s.name, String(b.list_name || "").slice(0, 60),
          s.mode, s.level, w.skipped ? 1 : 0, `${mult[1]} × ${mult[2]}`, offline));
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
    const sent = [...new Set(words.map((w) => String(w.word_id || "")).filter((id) => id && !id.startsWith("mult:")))].slice(0, 200);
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

// ---------------------------------------------------------------------------
// Types de mission, tables de multiplication, autocollants
// ---------------------------------------------------------------------------
const KINDS = ["spell", "missing", "choose", "syllables", "mult", "path", "read"];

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
function multPair(id) {
  const m = /^mult:([1-9]\d?)x([1-9]\d?)$/.exec(String(id || ""));
  return m && +m[1] <= 12 && +m[2] <= 12 ? [+m[1], +m[2]] : null;
}

/** Le jour d'une réponse (heure de Paris, à peu près), en SQL. */
const PLAY_DAY = "date((created_at + 3600000) / 1000, 'unixepoch')";
/** Jours où l'enfant a joué, y compris avant une remise à zéro (play_days) : un autocollant par jour. */
async function stickers(db, childId) {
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
const DAILY_MAX = 10;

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
    if (!multPair(w.word_id)) continue;
    const seen = worst.get(w.word_id);
    if (!seen || rank(w) < rank(seen)) worst.set(w.word_id, w);
  }
  return [...worst.values()];
}

/** Dans word_boxes, un calcul est rangé sous son identifiant (« mult:7x8 »), un mot sous le sien. */
const MULT_BOXES = "word_id >= 'mult:' AND word_id < 'mult;'";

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
async function knownWords(db, child) {
  const { results } = await db.prepare(
    `SELECT w.text FROM word_boxes b JOIN words w ON w.id = b.word_id
     WHERE b.child_id = ? AND w.parent_id = ? AND b.box >= 4 ORDER BY b.updated_at DESC LIMIT 200`)
    .bind(child.id, child.parent_id).all();
  return results.map((r) => r.text);
}

/** Mots encore fragiles (boîtes 1 et 2) : dans la mission du jour, ils passent par les étapes avec aides. */
const FRAGILE_BOX = 2;
/** Mission du jour en 3 étapes : moins de mots, pour que la séance reste courte. */
const DAILY_PATH_MAX = 8;

/**
 * La mission du jour : une mission virtuelle, faite des mots à revoir aujourd'hui.
 * S'il y a des mots fragiles, c'est un parcours : le bon mot parmi 3 et lettres manquantes pour eux,
 * puis tous les mots à recomposer en entier.
 */
async function dailySession(db, child) {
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
 * Les façons de jouer sont celles de la dernière mission de tables de l'enfant.
 */
async function dailyMultSession(db, child) {
  const { results } = await db.prepare(
    `SELECT word_id FROM word_boxes WHERE child_id = ? AND ${MULT_BOXES} AND due_at <= ? ORDER BY box, due_at LIMIT ?`)
    .bind(child.id, Date.now(), DAILY_MAX).all();
  const items = results.map((r) => multPair(r.word_id)).filter(Boolean);
  const last = items.length
    ? await db.prepare("SELECT config FROM sessions WHERE child_id = ? AND kind = 'mult' ORDER BY created_at DESC LIMIT 1").bind(child.id).first() : null;
  const { mult_mode, mult_steps, mult_order } = JSON.parse((last && last.config) || "{}");
  return {
    id: "daily-mult", daily: true, parent_id: child.parent_id, child_id: child.id, name: "Calculs du jour", mode: "immediate",
    kind: "mult", level: "normal", review: 0, article: 0, word_ids: "[]", steps: [],
    config: JSON.stringify({ items, mult_mode, mult_steps, mult_order }),
  };
}

/** Missions virtuelles, par identifiant : les mots à revoir et les calculs à revoir. */
const DAILY = Object.assign(Object.create(null), { daily: dailySession, "daily-mult": dailyMultSession });

async function saveEval(db, s, b) {
  const level = Number(b.level);
  if (!Number.isInteger(level) || level < 1 || level > 5) fail(400, "Niveau invalide");
  await db.prepare("INSERT INTO evals (id, session_id, child_id, level, created_at, play_id) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), s.id, s.child_id, level, playedAt(b), String(b.play_id || "").slice(0, 64) || null).run();
  return json({ ok: true }, 201);
}

/** Historique des sessions jouées par un enfant : une entrée par partie (play_id). */
async function childHistory(db, childId) {
  const { results } = await db.prepare(
    `SELECT r.play_id, r.session_id, r.session_name, r.list_id, r.list_name, r.mode, r.level, r.success, r.attempts,
       r.answer, r.hints, r.skipped, r.created_at, r.item, r.word_id, r.offline, w.text, w.silent, s.name AS current_name
     FROM word_results r LEFT JOIN words w ON w.id = r.word_id LEFT JOIN sessions s ON s.id = r.session_id
     WHERE r.child_id = ? ORDER BY r.created_at DESC LIMIT 1000`).bind(childId).all();
  const evals = await db.prepare("SELECT play_id, session_id, level, created_at FROM evals WHERE child_id = ? ORDER BY created_at DESC LIMIT 300").bind(childId).all();
  const plays = new Map();
  for (const r of results) {
    // Anciennes réponses sans play_id : on regroupe par session et par jour.
    const key = r.play_id || `${r.session_id}:${new Date(r.created_at).toISOString().slice(0, 10)}`;
    if (!plays.has(key)) {
      plays.set(key, {
        id: key, session_id: r.session_id, session_name: r.current_name || r.session_name || "Mission supprimée",
        mode: r.mode, level: r.level, started_at: r.created_at, ended_at: r.created_at, groups: new Map(), feeling: null, offline: false,
      });
    }
    const p = plays.get(key);
    if (r.offline) p.offline = true;
    p.started_at = Math.min(p.started_at, r.created_at);
    p.ended_at = Math.max(p.ended_at, r.created_at);
    const gk = r.list_id;
    if (!p.groups.has(gk)) p.groups.set(gk, { list_id: r.list_id, name: r.list_name || (r.list_id === "review" ? "Mots à revoir" : "Série"), words: [], at: r.created_at });
    p.groups.get(gk).words.push({
      text: r.text || r.item || "(mot supprimé)", item: !!r.item, read: r.word_id === "read", silent: JSON.parse(r.silent || "[]"), success: !!r.success,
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
function catalog() {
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
async function virtualCatalog(db, parent, ownKeys) {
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
async function materialize(db, parent, ids, extraTags = {}) {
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
async function ownWordIds(db, pid, words) {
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
async function seedCatalog(db, pid) {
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
async function liveWordIds(db, parentId, sessions) {
  const wanted = new Set();
  for (const s of sessions) {
    if (s.kind === "mult") continue;
    try { for (const id of JSON.parse(s.word_ids || "[]")) wanted.add(String(id)); } catch (_) { /* mission abîmée */ }
  }
  if (!wanted.size) return new Set();
  const { results } = await db.prepare("SELECT id FROM words WHERE +parent_id = ? AND id IN (SELECT value FROM json_each(?))")
    .bind(parentId, JSON.stringify([...wanted])).all();
  return new Set(results.map((r) => r.id));
}


const SETTINGS_DEFAULTS = {
  font: "andika",          // andika | opendyslexic | lexend
  size: "normal",          // normal | large | xlarge
  theme: "cream",          // cream | pastel | white | contrast
  sounds: true,            // petits sons du jeu
  mirror_colors: true,     // b/d/p/q… en couleur
  syllables: true,         // syllabes colorées
  graphemes: false,        // sons en blocs : arc sous « ou », « ch »…, son de la mission en couleur
  spacing: false,          // lettres plus espacées
  pace: "auto",            // auto : mot suivant tout seul | manual : l'enfant touche « Mot suivant »
  calm: false,             // mode calme : ni confettis, ni son d'erreur, moins d'animations
  read_aloud: false,       // consignes et encouragements lus à voix haute
  lowercase: false,        // mots tout en minuscules (pas de majuscule au début)
  short_series: false,     // séries de 5 mots au lieu de 10 (pauses plus fréquentes)
  lang: null,              // langue de l'interface de l'enfant : fr | en (null : celle de l'appareil)
};
function cleanSettings(v) {
  const o = typeof v === "object" && v ? v : {};
  const pick = (k, allowed) => (allowed.includes(o[k]) ? o[k] : SETTINGS_DEFAULTS[k]);
  const bool = (k) => (typeof o[k] === "boolean" ? o[k] : SETTINGS_DEFAULTS[k]);
  return {
    font: pick("font", ["andika", "opendyslexic", "lexend"]),
    size: pick("size", ["normal", "large", "xlarge"]),
    theme: pick("theme", ["cream", "pastel", "white", "contrast"]),
    sounds: bool("sounds"),
    mirror_colors: bool("mirror_colors"),
    syllables: bool("syllables"),
    graphemes: bool("graphemes"),
    spacing: bool("spacing"),
    pace: pick("pace", ["auto", "manual"]),
    calm: bool("calm"),
    read_aloud: bool("read_aloud"),
    lowercase: bool("lowercase"),
    short_series: bool("short_series"),
    lang: pick("lang", ["fr", "en"]),
  };
}
function childOut(c) {
  let settings = {};
  try { settings = JSON.parse(c.settings || "{}"); } catch (_) { /* défauts */ }
  return { id: c.id, name: c.name, avatar: c.avatar, settings: cleanSettings(settings) };
}

function wordOut(w) {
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

/** Limites par compte : la base gratuite est partagée, un seul compte ne doit pas pouvoir la remplir. */
async function underQuota(db, sql, pid, max, message) {
  const row = await db.prepare(sql).bind(pid).first();
  if (row && row.n >= max) fail(409, message);
}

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
      const steps = raw.map((st) => ({ kind: st.kind, level: ["help", "normal", "advanced"].includes(st.level) ? st.level : "normal" }));
      if (steps.length < 2) fail(400, "Un parcours a au moins 2 étapes");
      config.steps = steps;
    }
  }
  const name = (typeof b.name === "string" && b.name.trim()) ? cleanName(b.name, "Le nom") : "Mission du " + new Date().toLocaleDateString("fr-FR");
  const level = ["help", "normal", "advanced"].includes(b.level) ? b.level : "normal";
  const article = b.article === true || b.article === 1 ? 1 : 0;
  return { child_id: child.id, mode, word_ids: ids, name, level, review: 0, article, kind, config };
}

async function childStats(db, child) {
  const [sessions, played, totals, hardest, evals] = await db.batch([
    db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE child_id = ?").bind(child.id),
    db.prepare("SELECT COUNT(DISTINCT session_id) AS n FROM word_results WHERE child_id = ?").bind(child.id),
    db.prepare(`SELECT word_id LIKE 'mult:%' AS mult, COUNT(*) AS n, SUM(success) AS ok, SUM(success = 1 AND hints > 0) AS helped
      FROM word_results WHERE child_id = ? AND word_id <> 'read' GROUP BY 1`).bind(child.id),
    db.prepare(
      `SELECT w.id, w.text, w.silent, COUNT(*) AS tries, SUM(1 - r.success) AS fails, AVG(r.attempts) AS avg_attempts
       FROM word_results r JOIN words w ON w.id = r.word_id
       WHERE r.child_id = ? GROUP BY w.id HAVING fails > 0
       ORDER BY (CAST(fails AS REAL) / tries) DESC, fails DESC, avg_attempts DESC LIMIT 8`).bind(child.id),
    db.prepare("SELECT level, COUNT(*) AS n FROM evals WHERE child_id = ? GROUP BY level").bind(child.id),
  ]);
  // Mots et calculs comptés à part. « Seul » : juste du premier coup, sans ampoule. « Avec aide » : juste, avec l'ampoule.
  const total = (mult) => {
    const { n, ok, helped } = totals.results.find((x) => x.mult === mult) || { n: 0, ok: 0, helped: 0 };
    return { n, alone: ok - helped, helped };
  };
  const words = total(0), mults = total(1);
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
    hardest: hardest.results.map((h) => ({
      id: h.id, text: h.text, silent: JSON.parse(h.silent || "[]"), tries: h.tries, fails: h.fails,
      avg_attempts: Math.round(h.avg_attempts * 10) / 10,
    })),
    evals: evalCounts,
    eval_avg: nEvals ? Object.entries(evalCounts).reduce((a, [k, v]) => a + k * v, 0) / nEvals : null,
    ...(await learningStats(db, child)),
  };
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

async function learningStats(db, child) {
  const { results } = await db.prepare(
    `SELECT r.success, r.hints, r.answer, r.skipped, r.created_at, r.item, w.text, w.tags FROM word_results r LEFT JOIN words w ON w.id = r.word_id
     WHERE r.child_id = ? AND r.word_id <> 'read' ORDER BY r.created_at DESC LIMIT 3000`).bind(child.id).all();
  // Types d'erreurs (sur la première réponse de chaque mot raté).
  const errors = Object.fromEntries(["order", "mirror", "sound", "length", "other"].map((k) => [k, { n: 0, examples: [] }]));
  let analysed = 0;
  // Réussite par tag, et semaine par semaine (8 dernières semaines).
  const tags = new Map();
  const weeks = new Map(), multWeeks = new Map();
  const weekStart = (t) => { const d = new Date(t); const day = (d.getUTCDay() + 6) % 7; d.setUTCHours(0, 0, 0, 0); return d.getTime() - day * 86400000; };
  const oldest = weekStart(Date.now()) - 7 * 7 * 86400000;
  const tables = new Map();
  for (const r of results) {
    const mt = r.item && /^(\d+) × (\d+)$/.exec(r.item);
    if (mt) {
      const x = tables.get(+mt[1]) || { table: +mt[1], n: 0, ok: 0 };
      x.n++; x.ok += r.success ? 1 : 0;
      tables.set(+mt[1], x);
    }
    if (r.text && r.answer && !r.success) {
      const want = Array.from(r.text.normalize("NFC")).map((c, i) => (i === 0 ? c.toLocaleUpperCase("fr-FR") : c)).join("");
      const kinds = errorKinds(want, r.answer);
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
    if (r.created_at >= oldest) {
      // Mots et calculs dans deux suites séparées ; ok : juste du premier coup et sans ampoule.
      const w = weekStart(r.created_at), list = mt ? multWeeks : weeks;
      const x = list.get(w) || { week: w, n: 0, ok: 0, helped: 0 };
      x.n++;
      if (r.success) x[r.hints ? "helped" : "ok"]++;
      list.set(w, x);
    }
  }
  const lastWeeks = (list) => Array.from({ length: 8 }, (_, i) => {
    const w = weekStart(Date.now()) - (7 - i) * 7 * 86400000;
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
    errors, errors_analysed: analysed,
    by_tag: [...tags.values()].filter((t) => t.n >= 3).sort((a, b) => a.ok / a.n - b.ok / b.n || b.n - a.n).slice(0, 12),
    timeline: lastWeeks(weeks), mult_timeline: lastWeeks(multWeeks),
    boxes, due_today: Math.min(boxes.some((b) => b.box <= FRAGILE_BOX && b.due) ? DAILY_PATH_MAX : DAILY_MAX, due(boxes)),
    mult_boxes: multBoxList, mult_due_today: Math.min(DAILY_MAX, due(multBoxList)),
    by_table: [...tables.values()].sort((a, b) => a.table - b.table),
    stickers: await stickers(db, child.id),
  };
}

// ---------------------------------------------------------------------------
// Accès enfant
// ---------------------------------------------------------------------------
const KID_COOKIE = "cm_kid";
const KID_DAYS = 365;
const CODE_ALPHABET = "ABCDEFGHJKMNPRSTUVWXYZ23456789"; // sans lettres ni chiffres qu'on confond

/** n caractères de CODE_ALPHABET, tous aussi probables : les octets au-delà d'un multiple de 30 sont retirés. */
function randomCode(n) {
  const size = CODE_ALPHABET.length, limit = 256 - (256 % size);
  let out = "";
  while (out.length < n) {
    for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) {
      if (b < limit && out.length < n) out += CODE_ALPHABET[b % size];
    }
  }
  return out;
}

function newAccessCode() {
  return randomCode(8);
}

const PICTURE_ALPHABET = "ABCDEFGHJKMNPRST"; // une lettre par image (16 images côté app)
/** Code en images : « IMG » suivi de 5 lettres, une par image touchée. */
const PICTURE_COUNT = 5;
function newPictureCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(PICTURE_COUNT));
  return "IMG" + [...bytes].map((b) => PICTURE_ALPHABET[b % 16]).join("");
}

/** Code choisi par le parent : 6 à 20 lettres ou chiffres, sans accents ni espaces, en majuscules. */
function cleanAccessCode(v) {
  const code = normCode(v);
  if (code.length < 6) fail(400, "Le code doit faire au moins 6 lettres ou chiffres");
  if (code.length > 20) fail(400, "Le code doit faire au plus 20 caractères");
  return code;
}
const normCode = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Code de famille : 10 caractères au hasard, un par guide. Il désigne la famille, le code de l'enfant fait le reste. */
const FAMILY_LEN = 10;
function newFamilyCode() {
  return randomCode(FAMILY_LEN);
}

/**
 * Connexion enfant : le code de famille (dans le lien ou le QR code du guide, gardé ensuite par l'appareil) puis le code
 * de l'enfant. Les faux codes sont comptés par adresse et par famille : deviner un code en images sans connaître la
 * famille ne mène à rien, et personne ne peut bloquer les enfants des autres familles.
 */
async function kidLogin(request, env) {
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

async function kidLogout(request, env) {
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
    `SELECT s.id, s.name, s.mode, s.level, s.kind, s.config, s.word_ids, s.created_at,
       (SELECT COUNT(DISTINCT r.play_id) FROM word_results r WHERE r.session_id = s.id AND ${FINISHED}) AS plays
     FROM sessions s WHERE s.child_id = ? ORDER BY s.created_at DESC`).bind(kid.id).all();
  const live = await liveWordIds(db, kid.parent_id, results);
  const ds = await dailySession(db, kid);
  const due = JSON.parse(ds.word_ids).length;
  const daily = due ? [{ id: "daily", daily: true, name: "Mission du jour", mode: "immediate", word_count: due, plays: 0, path: await pathInfo(db, ds) }] : [];
  const mults = JSON.parse((await dailyMultSession(db, kid)).config).items.length;
  if (mults) daily.push({ id: "daily-mult", daily: true, kind: "mult", name: "Calculs du jour", mode: "immediate", word_count: mults, plays: 0, path: null });
  const out = [];
  for (const s of results) {
    const n = s.kind === "mult" ? JSON.parse(s.config || "{}").count || 10 : s.kind === "read" ? 1 : JSON.parse(s.word_ids || "[]").filter((id) => live.has(id)).length;
    if (!n) continue;
    out.push({ id: s.id, name: s.name, mode: s.mode, level: s.level, kind: s.kind, created_at: s.created_at, plays: s.plays, word_count: n,
      path: await pathInfo(db, { ...s, child_id: kid.id, parent_id: kid.parent_id }) });
  }
  return daily.concat(out);
}

/** Profil de l'enfant tel que son accueil le montre. */
async function kidMe(db, kid) {
  return { ...childOut(kid), stickers: await stickers(db, kid.id), known: await knownWords(db, kid), phrases: await phraseVersions(db, kid.parent_id) };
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
  for (const item of sessions) {
    const s = item.daily ? await DAILY[item.id](db, kid)
      : await db.prepare("SELECT * FROM sessions WHERE id = ? AND child_id = ?").bind(item.id, kid.id).first();
    if (!s) continue;
    const steps = pathSteps(s);
    const out = { current: await sessionPayload(db, s, "/api/kid/words") };
    if (steps) {
      out.steps = {};
      for (let n = 1; n <= steps.length; n++) out.steps[n] = await sessionPayload(db, s, "/api/kid/words", n);
    }
    payloads[item.id] = out;
  }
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
function playedAt(b) {
  const ago = Number(b && b.played_ago);
  return Number.isFinite(ago) && ago > 0 ? Date.now() - Math.min(ago, MAX_OFFLINE_AGE) : Date.now();
}
const playedOffline = (b) => Number(b && b.played_ago) > 0;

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
async function kidRoute(request, seg, m, env) {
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
  if (seg[0] === "sessions" && seg.length === 1 && m === "GET") return json(await kidSessions(db, kid));
  if (seg[0] === "offline" && seg.length === 1 && m === "GET") return json(await offlinePack(db, kid));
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

function cleanAppId(v) {
  const id = String(v || "");
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(id)) fail(400, "Appli inconnue");
  return id;
}

async function ensureAppRow(db, childId, app) {
  const row = await db.prepare("SELECT off FROM child_apps WHERE child_id = ? AND app_id = ?").bind(childId, app).first();
  if (row) return row;
  await underQuota(db, "SELECT COUNT(*) AS n FROM child_apps WHERE child_id = ?", childId, MAX_APPS_PER_CHILD, "Trop d'applis pour cet enfant");
  await db.prepare("INSERT OR IGNORE INTO child_apps (child_id, app_id) VALUES (?, ?)").bind(childId, app).run();
  return { off: 0 };
}

async function childApps(db, childId) {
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

// ---------------------------------------------------------------------------
// Authentification (PBKDF2 + cookie de session)
// ---------------------------------------------------------------------------
async function signup(request, env) {
  const b = await body(request);
  const ipKey = await limitKey("signup", clientIp(request));
  const email = cleanEmail(b.email);
  const password = cleanPassword(b.password);
  // Compte les créations, pas seulement les échecs (SIGNUP_LIMIT : seulement pour les tests locaux).
  await takeAttempt(env, ipKey, Number(env.SIGNUP_LIMIT) || 10, 60);
  // L'e-mail du superadmin ne s'inscrit pas depuis l'app : sinon, tant que son compte n'existe pas (ou après l'avoir
  // supprimé), n'importe qui pourrait le créer et devenir superadmin. Même réponse qu'un e-mail déjà pris.
  // ALLOW_ADMIN_SIGNUP : seulement pour les tests locaux.
  const adminEmail = isAdmin(env, { email }) && env.ALLOW_ADMIN_SIGNUP !== "1";
  const exists = adminEmail || await env.DB.prepare("SELECT id FROM parents WHERE email = ?").bind(email).first();
  if (exists) {
    await giveBackAttempt(env, ipKey);
    fail(409, "Un compte existe déjà avec cet e-mail");
  }
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  const recovery = newRecoveryCode();
  await env.DB.prepare("INSERT INTO parents (id, email, pass_hash, salt, created_at, recovery_hash, catalog_v, shared_catalog, family_code) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)")
    .bind(id, email, hash, salt, Date.now(), await sha256(normCode(recovery)), CATALOG_VERSION, newFamilyCode()).run();
  return startSession(env, id, email, request, { recovery_code: recovery });
}

async function login(request, env) {
  const b = await body(request);
  const email = cleanEmail(b.email);
  const ipKey = await limitKey("login", clientIp(request));
  const mailKey = await limitKey("login-mail", email);
  await takeAttempt(env, ipKey, 20);
  const row = await env.DB.prepare("SELECT id, pass_hash, salt, disabled_at, must_reset FROM parents WHERE email = ?").bind(email).first();
  // Sur un appareil où ce compte s'est déjà connecté, seule la limite par adresse compte : quelqu'un qui tape de faux
  // mots de passe avec l'e-mail du guide ne peut bloquer que les nouveaux appareils.
  if (!(row && (await isKnownDevice(request, env, row.id)))) await takeAttempt(env, mailKey, 10);
  const hash = await hashPassword(String(b.password || ""), row ? row.salt : "00");
  if (!row || !timingSafeEqual(hash, row.pass_hash)) fail(401, "E-mail ou mot de passe incorrect");
  await giveBackAttempt(env, ipKey);
  await env.DB.prepare("DELETE FROM attempts WHERE key = ?").bind(mailKey).run();
  if (row.disabled_at) fail(403, DISABLED_MESSAGE); // dit seulement à qui a le bon mot de passe
  return startSession(env, row.id, email, request, row.must_reset ? { must_reset: true } : {});
}

/** Mot de passe oublié : le code de secours (donné à l'inscription) permet d'en choisir un nouveau. */
async function recover(request, env) {
  const b = await body(request);
  const email = cleanEmail(b.email);
  const ipKey = await limitKey("recover", clientIp(request));
  const password = cleanPassword(b.password);
  // Limite par adresse seulement. Une limite par e-mail laisserait n'importe qui bloquer la récupération d'un compte
  // avec quelques faux codes, et le code de secours (16 caractères au hasard) ne se devine pas.
  await takeAttempt(env, ipKey, 5);
  const row = await env.DB.prepare("SELECT id, recovery_hash, disabled_at FROM parents WHERE email = ?").bind(email).first();
  const given = await sha256(normCode(b.code));
  if (!row || !row.recovery_hash || !timingSafeEqual(given, row.recovery_hash)) fail(401, "E-mail ou code de secours incorrect");
  await giveBackAttempt(env, ipKey);
  if (row.disabled_at) fail(403, DISABLED_MESSAGE);
  // Le code ne sert qu'une fois : on en donne un nouveau, et on déconnecte tous les appareils.
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const recovery = newRecoveryCode();
  await env.DB.batch([
    env.DB.prepare("UPDATE parents SET pass_hash = ?, salt = ?, recovery_hash = ?, must_reset = 0 WHERE id = ?")
      .bind(await hashPassword(password, salt), salt, await sha256(normCode(recovery)), row.id),
    env.DB.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(row.id),
    env.DB.prepare("DELETE FROM known_devices WHERE parent_id = ?").bind(row.id),
    // Les passkeys aussi : une passkey ajoutée par quelqu'un d'autre ne doit pas survivre à la récupération du compte.
    env.DB.prepare("DELETE FROM passkeys WHERE parent_id = ?").bind(row.id),
    // Les jetons d'assistant IA aussi, pour la même raison.
    env.DB.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(row.id),
  ]);
  return startSession(env, row.id, email, request, { recovery_code: recovery });
}

const DISABLED_MESSAGE = "Ce compte est désactivé. Contacte l'administrateur de Cartable Malin.";

/** Code de secours : 16 caractères faciles à recopier, par blocs de 4. */
function newRecoveryCode() {
  return randomCode(16).match(/.{4}/g).join("-");
}

function cleanPassword(v) {
  const password = String(v || "");
  if (password.length < 8) fail(400, "Le mot de passe doit faire au moins 8 caractères");
  if (password.length > 200) fail(400, "Le mot de passe est trop long");
  return password;
}

/**
 * Mot de passe redemandé à un guide déjà connecté (code de secours, mot de passe, passkey, suppression du compte).
 * Les essais sont comptés par compte : sur un appareil resté connecté, on ne peut pas essayer des mots de passe en boucle.
 */
async function checkPassword(env, parentId, password) {
  const key = "pw:" + parentId;
  await takeAttempt(env, key, 10);
  const row = await env.DB.prepare("SELECT pass_hash, salt FROM parents WHERE id = ?").bind(parentId).first();
  const hash = await hashPassword(String(password || ""), row.salt);
  if (!timingSafeEqual(hash, row.pass_hash)) fail(403, "Mot de passe incorrect");
  await giveBackAttempt(env, key);
}

// ---------------------------------------------------------------------------
// Limite des essais (contre les attaques par force brute)
// ---------------------------------------------------------------------------
const LIMIT_WINDOW_MIN = 15;
/** Adresse du client. En IPv6, une box reçoit tout un bloc (/64) : on compte les essais par bloc, sinon il suffirait de changer d'adresse. */
function clientIp(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const parts = head ? head.split(":") : [];
  const after = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const full = tail !== undefined ? [...parts, ...Array(Math.max(0, 8 - parts.length - after.length)).fill("0"), ...after] : parts;
  return full.slice(0, 4).map((x) => (x || "0").toLowerCase().replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
/** On ne garde pas l'IP ni l'e-mail en clair : seulement une empreinte. */
const limitKey = async (kind, value) => kind + ":" + (await sha256(kind + "|" + value)).slice(0, 32);

async function checkLimit(env, key, max) {
  const row = await env.DB.prepare("SELECT count, reset_at FROM attempts WHERE key = ?").bind(key).first();
  const now = Date.now();
  if (row && row.reset_at > now && row.count >= max) {
    const min = Math.max(1, Math.ceil((row.reset_at - now) / 60000));
    fail(429, `Trop d'essais. Réessaie dans ${min} minute${min > 1 ? "s" : ""}.`);
  }
}

/**
 * Compte un essai AVANT de vérifier le mot de passe ou le code, en une seule requête : des essais envoyés tous en même
 * temps ne passent pas avant d'être comptés. Au-delà de max dans la fenêtre : refusé. Un essai réussi est rendu
 * (giveBackAttempt), pour que seules les erreurs comptent.
 */
async function takeAttempt(env, key, max, windowMin = LIMIT_WINDOW_MIN) {
  const now = Date.now();
  const [, res] = await env.DB.batch([
    env.DB.prepare("DELETE FROM attempts WHERE reset_at < ?").bind(now - 86400000),
    env.DB.prepare(
      `INSERT INTO attempts (key, count, reset_at) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN reset_at < ?3 THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END
       RETURNING count, reset_at`).bind(key, now + windowMin * 60000, now),
  ]);
  const row = res.results[0];
  if (row && row.count > max) {
    const min = Math.max(1, Math.ceil((row.reset_at - now) / 60000));
    fail(429, `Trop d'essais. Réessaie dans ${min} minute${min > 1 ? "s" : ""}.`);
  }
}

/** Rend un essai compté par takeAttempt (il a réussi). */
async function giveBackAttempt(env, ...keys) {
  await env.DB.batch(keys.map((k) => env.DB.prepare("UPDATE attempts SET count = MAX(0, count - 1) WHERE key = ?").bind(k)));
}

// ---------------------------------------------------------------------------
// Compte parent : code de secours, mot de passe, export et suppression (RGPD)
// ---------------------------------------------------------------------------
async function accountRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg[0] === "passkeys") return passkeyRoute(request, seg.slice(1), m, env, parent);
  if (seg[0] === "tokens") return tokensRoute(request, seg.slice(1), m, env, parent);
  if (seg[0] === "recovery" && m === "POST") {
    const b = await body(request);
    await checkPassword(env, pid, b.password);
    const recovery = newRecoveryCode();
    await db.prepare("UPDATE parents SET recovery_hash = ? WHERE id = ?").bind(await sha256(normCode(recovery)), pid).run();
    return json({ recovery_code: recovery });
  }
  if (seg[0] === "first-password" && m === "POST") {
    // Première connexion avec le mot de passe provisoire : le guide choisit le sien, et reçoit son code de secours.
    if (!parent.must_reset) fail(400, "Ton mot de passe est déjà choisi");
    const b = await body(request);
    const password = cleanPassword(b.new_password);
    const row = await db.prepare("SELECT pass_hash, salt FROM parents WHERE id = ?").bind(pid).first();
    if (timingSafeEqual(await hashPassword(password, row.salt), row.pass_hash)) fail(400, "Choisis un mot de passe différent du mot de passe provisoire");
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const recovery = newRecoveryCode();
    const keep = await sha256(getCookie(request, SESSION_COOKIE) || "");
    await db.batch([
      db.prepare("UPDATE parents SET pass_hash = ?, salt = ?, recovery_hash = ?, must_reset = 0 WHERE id = ?")
        .bind(await hashPassword(password, salt), salt, await sha256(normCode(recovery)), pid),
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ? AND token_hash <> ?").bind(pid, keep),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ? AND token_hash <> ?").bind(pid, await deviceHash(request)),
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(pid),
    ]);
    return json({ ok: true, recovery_code: recovery });
  }
  if (seg[0] === "password" && m === "POST") {
    const b = await body(request);
    await checkPassword(env, pid, b.password);
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const keep = await sha256(getCookie(request, SESSION_COOKIE) || "");
    await db.batch([
      db.prepare("UPDATE parents SET pass_hash = ?, salt = ? WHERE id = ?").bind(await hashPassword(cleanPassword(b.new_password), salt), salt, pid),
      // Les autres appareils sont déconnectés et oubliés (celui-ci reste connecté et connu).
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ? AND token_hash <> ?").bind(pid, keep),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ? AND token_hash <> ?").bind(pid, await deviceHash(request)),
      // Les assistants IA aussi (jetons et accès OAuth) : un accès pris par quelqu'un d'autre ne survit pas au changement.
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(pid),
    ]);
    return json({ ok: true });
  }
  if (seg[0] === "voices" && m === "GET") return json(await exportVoices(db, pid));
  if (seg[0] === "export" && m === "GET") {
    const all = async (sql) => (await db.prepare(sql).bind(pid).all()).results;
    const parse = (text) => { try { return JSON.parse(text || "{}"); } catch (_) { return {}; } };
    const children = await all("SELECT id, name, avatar, settings, created_at FROM children WHERE parent_id = ?");
    const data = {
      exported_at: new Date().toISOString(),
      account: { email: parent.email },
      children: children.map((c) => ({ ...c, settings: JSON.parse(c.settings || "{}") })),
      words: (await all("SELECT id, text, lang, silent, tags, graphemes, (audio IS NOT NULL) AS has_audio FROM words WHERE parent_id = ? ORDER BY text"))
        .map((w) => ({ ...w, silent: JSON.parse(w.silent || "[]"), tags: JSON.parse(w.tags || "[]"), graphemes: w.graphemes ? JSON.parse(w.graphemes) : null, has_audio: !!w.has_audio }))
        .concat(await exportCatalog(db, parent)),
      missions: (await all("SELECT id, child_id, name, kind, mode, level, article, review, word_ids, config, created_at FROM sessions WHERE parent_id = ?"))
        .map((s) => ({ ...s, article: !!s.article, word_ids: JSON.parse(s.word_ids || "[]"), config: parse(s.config) })),
      results: await all(`SELECT r.child_id, r.session_id AS mission_id, r.session_name AS mission, r.play_id, r.step, r.mode, r.level, r.word_id, r.item,
          r.success, r.attempts, r.hints, r.skipped, r.answer, r.offline, r.created_at
        FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = ? ORDER BY r.created_at`),
      feelings: await all(`SELECT e.child_id, e.level, e.created_at FROM evals e JOIN children c ON c.id = e.child_id WHERE c.parent_id = ? ORDER BY e.created_at`),
      // word_id : un mot, ou un calcul (« mult:7x8 »).
      review_boxes: await all(`SELECT b.child_id, b.word_id, b.box, b.due_at, b.updated_at FROM word_boxes b JOIN children c ON c.id = b.child_id WHERE c.parent_id = ?`),
      playtime: (await all(`SELECT a.child_id, a.app_id, a.off, a.opens, a.items, a.data, a.updated_at FROM child_apps a JOIN children c ON c.id = a.child_id WHERE c.parent_id = ?`))
        .map((a) => ({ ...a, off: !!a.off, data: parse(a.data) })),
      // Jours joués avant une remise à zéro des stats (ceux d'après se lisent dans results).
      earlier_play_days: await all(`SELECT d.child_id, d.day FROM play_days d JOIN children c ON c.id = d.child_id WHERE c.parent_id = ? ORDER BY d.day`),
      // Les enregistrements eux-mêmes se téléchargent à part (Mon compte), sous ces noms de fichiers.
      voices: (await exportVoices(db, pid)).map(({ url, ...v }) => v),
    };
    return json(data, 200, { "Content-Disposition": `attachment; filename="cartable-malin-${new Date().toISOString().slice(0, 10)}.json"` });
  }
  if (seg.length === 0 && m === "DELETE") {
    const b = await body(request);
    await checkPassword(env, pid, b.password);
    await deleteGuide(db, pid);
    return json({ ok: true }, 200, { "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }
  fail(404, "Route inconnue");
}

/** Les voix enregistrées par le guide (mots et phrases de l'app) : nom de fichier et adresse, sans le son. */
async function exportVoices(db, pid) {
  const ext = (type) => ({ "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav" }[type] || "audio");
  const [words, phrases] = await db.batch([
    db.prepare("SELECT id, text, audio_type, audio_v FROM words WHERE parent_id = ? AND audio IS NOT NULL ORDER BY text").bind(pid),
    db.prepare("SELECT key, audio_type, v FROM phrases WHERE parent_id = ? ORDER BY key").bind(pid),
  ]);
  return [
    ...words.results.map((w) => ({ word_id: w.id, text: w.text, file: `mots/${w.text.replace(/[^\p{L}\p{N}' -]/gu, "_")}-${w.id.slice(0, 8)}.${ext(w.audio_type)}`, url: `/api/words/${w.id}/audio?v=${w.audio_v}` })),
    ...phrases.results.map((p) => ({ phrase: p.key, file: `phrases/${p.key}.${ext(p.audio_type)}`, url: `/api/phrases/${p.key}/audio?v=${p.v}` })),
  ];
}

/** Mots de départ que le guide voit sans les avoir modifiés : exportés comme les autres (identifiant « c-… »). */
async function exportCatalog(db, parent) {
  const { results } = await db.prepare("SELECT text_key FROM words WHERE parent_id = ?").bind(parent.id).all();
  return (await virtualCatalog(db, parent, new Set(results.map((r) => r.text_key))))
    .map((c) => ({ id: c.id, text: c.text, silent: c.silent, tags: c.tags, has_audio: false }));
}

/** Efface un guide et tout ce qui lui appartient (enfants, mots, missions, résultats, passkeys). */
async function deleteGuide(db, pid) {
    const kids = `SELECT id FROM children WHERE parent_id = ?1`;
    await db.batch([
      db.prepare(`DELETE FROM word_results WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM evals WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM play_days WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM kid_sessions WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM word_boxes WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM child_apps WHERE child_id IN (${kids})`).bind(pid),
      db.prepare(`DELETE FROM kid_sends WHERE child_id IN (${kids})`).bind(pid),
      db.prepare("DELETE FROM webauthn_challenges WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM sessions WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM words WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM children WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM passkeys WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM phrases WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM catalog_hidden WHERE parent_id = ?").bind(pid),
      db.prepare("DELETE FROM parents WHERE id = ?").bind(pid),
    ]);
}

// ---------------------------------------------------------------------------
// Superadmin : un seul compte, celui dont l'e-mail est dans le secret Cloudflare SUPERADMIN_EMAIL.
// Personne ne peut le devenir depuis l'app.
// ---------------------------------------------------------------------------
function isAdmin(env, parent) {
  const admin = String(env.SUPERADMIN_EMAIL || "").trim().toLowerCase();
  return !!admin && String(parent.email || "").trim().toLowerCase() === admin;
}

const ADMIN_PAGE = 50;
const WEEK_MS = 7 * 86400000;
async function adminRoute(request, seg, m, env, admin) {
  const db = env.DB;
  if (seg[0] === "stats" && seg.length === 1 && m === "GET") return json(await adminStats(db, null));
  if (seg[0] === "guides" && seg.length === 1 && m === "POST") {
    // Compte créé pour quelqu'un : mot de passe provisoire, à changer à la première connexion.
    const b = await body(request);
    const email = cleanEmail(b.email);
    const password = cleanPassword(b.password);
    if (await db.prepare("SELECT id FROM parents WHERE email = ?").bind(email).first()) fail(409, "Un compte existe déjà avec cet e-mail");
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO parents (id, email, pass_hash, salt, created_at, catalog_v, shared_catalog, must_reset, family_code) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)")
      .bind(id, email, await hashPassword(password, salt), salt, Date.now(), CATALOG_VERSION, newFamilyCode()).run();
    log("admin_create_guide", { guide: id });
    return json({ id, email }, 201);
  }
  if (seg[0] === "guides" && seg.length === 1 && m === "GET") {
    // Par pages de 50, avec une recherche par e-mail ; les totaux portent sur tous les guides.
    const url = new URL(request.url);
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
    const like = "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const total = (await db.prepare("SELECT COUNT(*) AS n FROM parents WHERE email LIKE ? ESCAPE '\\'").bind(like).first()).n;
    const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE));
    const page = Math.min(pages, Math.max(1, Number(url.searchParams.get("page")) | 0 || 1));
    const totals = await db.prepare(
      `SELECT (SELECT COUNT(*) FROM parents) AS guides, (SELECT COUNT(*) FROM children) AS children,
         (SELECT COUNT(*) FROM sessions) AS missions, (SELECT COUNT(*) FROM word_results) AS words_played`).first();
    const { results } = await db.prepare(
      `SELECT p.id, p.email, p.created_at, p.last_login_at, p.disabled_at, p.must_reset, (p.recovery_hash IS NOT NULL) AS has_recovery,
         (SELECT COUNT(*) FROM children c WHERE c.parent_id = p.id) AS children,
         (SELECT COUNT(*) FROM sessions s WHERE s.parent_id = p.id) AS missions,
         (SELECT COUNT(*) FROM passkeys k WHERE k.parent_id = p.id) AS passkeys,
         (SELECT COUNT(*) FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = p.id) AS words_played,
         (SELECT MAX(r.created_at) FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = p.id) AS last_played
       FROM parents p WHERE p.email LIKE ? ESCAPE '\\' ORDER BY p.created_at DESC LIMIT ? OFFSET ?`)
      .bind(like, ADMIN_PAGE, (page - 1) * ADMIN_PAGE).all();
    return json({ guides: results.map((g) => adminGuideOut(env, g)), total, page, pages, totals });
  }
  const guide = seg[0] === "guides" && seg[1] ? await db.prepare("SELECT id, email FROM parents WHERE id = ?").bind(seg[1]).first() : null;
  if (seg[0] === "guides" && !guide) fail(404, "Guide introuvable");
  if (guide && seg.length === 2 && m === "GET") {
    // Fiche d'un guide : son compte, ses enfants et ses stats.
    const g = await db.prepare(
      `SELECT p.id, p.email, p.created_at, p.last_login_at, p.disabled_at, p.must_reset, (p.recovery_hash IS NOT NULL) AS has_recovery,
         (SELECT COUNT(*) FROM passkeys k WHERE k.parent_id = p.id) AS passkeys,
         (SELECT COUNT(*) FROM words w WHERE w.parent_id = p.id) AS words,
         (SELECT COUNT(*) FROM words w WHERE w.parent_id = p.id AND w.audio IS NOT NULL) AS recordings,
         (SELECT COUNT(*) FROM phrases f WHERE f.parent_id = p.id) AS phrases
       FROM parents p WHERE p.id = ?`).bind(guide.id).first();
    const { results: children } = await db.prepare(
      `SELECT c.id, c.name, c.avatar, c.settings, c.created_at, (c.access_code IS NOT NULL) AS has_access,
         (SELECT COUNT(*) FROM sessions s WHERE s.child_id = c.id) AS missions,
         (SELECT COUNT(*) FROM word_results r WHERE r.child_id = c.id) AS words_played,
         (SELECT COALESCE(SUM(r.success), 0) FROM word_results r WHERE r.child_id = c.id) AS words_ok,
         (SELECT MAX(r.created_at) FROM word_results r WHERE r.child_id = c.id) AS last_played,
         (SELECT COUNT(*) FROM evals e WHERE e.child_id = c.id) AS feelings,
         (SELECT AVG(e.level) FROM evals e WHERE e.child_id = c.id) AS feeling_avg
       FROM children c WHERE c.parent_id = ? ORDER BY c.created_at`).bind(guide.id).all();
    return json({
      guide: { ...adminGuideOut(env, g), words: g.words, recordings: g.recordings, phrases: g.phrases },
      children: children.map((c) => ({
        id: c.id, name: c.name, avatar: c.avatar, created_at: c.created_at,
        has_access: !!c.has_access, missions: c.missions, words_played: c.words_played,
        success_rate: c.words_played ? c.words_ok / c.words_played : null, last_played: c.last_played,
        feelings: c.feelings, feeling_avg: c.feeling_avg,
      })),
      stats: await adminStats(db, guide.id),
    });
  }
  if (guide && seg[2] === "recovery" && m === "POST") {
    // Guide bloqué : un nouveau code de secours, à lui transmettre ; ses appareils sont déconnectés.
    const recovery = newRecoveryCode();
    await db.batch([
      db.prepare("UPDATE parents SET recovery_hash = ? WHERE id = ?").bind(await sha256(normCode(recovery)), guide.id),
      db.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(guide.id),
      db.prepare("DELETE FROM known_devices WHERE parent_id = ?").bind(guide.id),
      db.prepare("DELETE FROM api_tokens WHERE parent_id = ?").bind(guide.id),
    ]);
    log("admin_recovery", { guide: guide.id });
    return json({ recovery_code: recovery });
  }
  if (guide && (seg[2] === "disable" || seg[2] === "enable") && seg.length === 3 && m === "POST") {
    // Désactiver garde tout (enfants, mots, résultats) mais coupe l'accès du guide et de ses enfants.
    if (guide.id === admin.id) fail(400, "Tu ne peux pas désactiver ton propre compte");
    const off = seg[2] === "disable";
    const kids = "SELECT id FROM children WHERE parent_id = ?";
    await db.batch([
      db.prepare("UPDATE parents SET disabled_at = ? WHERE id = ?").bind(off ? Date.now() : null, guide.id),
      ...(off ? [
        db.prepare("DELETE FROM auth_sessions WHERE parent_id = ?").bind(guide.id),
        db.prepare(`DELETE FROM kid_sessions WHERE child_id IN (${kids})`).bind(guide.id),
      ] : []),
    ]);
    log(off ? "admin_disable_guide" : "admin_enable_guide", { guide: guide.id });
    return json({ ok: true, disabled: off });
  }
  if (guide && seg.length === 2 && m === "DELETE") {
    if (guide.id === admin.id) fail(400, "Pour supprimer ton propre compte, passe par Mon compte");
    await deleteGuide(db, guide.id);
    log("admin_delete_guide", { guide: guide.id });
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

function adminGuideOut(env, g) {
  const { disabled_at, must_reset, has_recovery, ...rest } = g;
  return { ...rest, has_recovery: !!has_recovery, disabled: !!disabled_at, disabled_at: disabled_at || null, must_reset: !!must_reset, is_admin: isAdmin(env, g) };
}

/**
 * Stats du superadmin : de toute l'app (pid null) ou d'un seul guide. Uniquement des comptes, jamais de mot ni de réponse.
 * Réussite = mot réussi ; du premier coup = réussi au premier essai, sans ampoule.
 */
async function adminStats(db, pid) {
  const now = Date.now();
  const kids = pid ? " AND child_id IN (SELECT id FROM children WHERE parent_id = ?2)" : "";
  const bind = (stmt) => (pid ? stmt.bind(now, pid) : stmt.bind(now));
  const q = (sql) => bind(db.prepare(sql));
  const [results, weeks, active, kinds, feelings, missions, guides] = await db.batch([
    q(`SELECT COUNT(*) AS n, COALESCE(SUM(success), 0) AS ok,
         COALESCE(SUM(CASE WHEN success = 1 AND attempts = 1 AND hints = 0 AND skipped = 0 THEN 1 ELSE 0 END), 0) AS first_try,
         COALESCE(SUM(CASE WHEN hints > 0 THEN 1 ELSE 0 END), 0) AS with_hints, COALESCE(SUM(skipped), 0) AS skipped,
         COUNT(DISTINCT play_id) AS plays
       FROM word_results WHERE ?1 > 0${kids}`),
    q(`SELECT CAST((?1 - created_at) / ${WEEK_MS} AS INTEGER) AS w, COUNT(*) AS n, COALESCE(SUM(success), 0) AS ok,
         COUNT(DISTINCT child_id) AS children
       FROM word_results WHERE created_at > ?1 - ${8 * WEEK_MS}${kids} GROUP BY w`),
    q(`SELECT COUNT(DISTINCT CASE WHEN created_at > ?1 - ${WEEK_MS} THEN child_id END) AS children_7,
         COUNT(DISTINCT child_id) AS children_30
       FROM word_results WHERE created_at > ?1 - ${30 * 86400000}${kids}`),
    q(`SELECT kind, COUNT(*) AS n FROM sessions WHERE ?1 > 0${pid ? " AND parent_id = ?2" : ""} GROUP BY kind`),
    q(`SELECT level, COUNT(*) AS n FROM evals WHERE ?1 > 0${kids} GROUP BY level`),
    q(`SELECT (SELECT COUNT(*) FROM children WHERE ?1 > 0${pid ? " AND parent_id = ?2" : ""}) AS children,
         (SELECT COUNT(*) FROM sessions WHERE ?1 > 0${pid ? " AND parent_id = ?2" : ""}) AS missions`),
    pid ? db.prepare("SELECT 0 AS none") : bind(db.prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(disabled_at IS NOT NULL), 0) AS disabled, COALESCE(SUM(must_reset), 0) AS waiting,
         COALESCE(SUM(created_at > ?1 - ${30 * 86400000}), 0) AS new_30,
         COALESCE(SUM(last_login_at > ?1 - ${WEEK_MS}), 0) AS login_7, COALESCE(SUM(last_login_at > ?1 - ${30 * 86400000}), 0) AS login_30
       FROM parents`)),
  ]);
  const r = results.results[0];
  const a = active.results[0];
  const byWeek = Object.fromEntries(weeks.results.map((w) => [w.w, w]));
  const feel = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const f of feelings.results) if (feel[f.level] !== undefined) feel[f.level] = f.n;
  return {
    children: missions.results[0].children,
    missions: missions.results[0].missions,
    words_played: r.n,
    plays: r.plays,
    success_rate: r.n ? r.ok / r.n : null,
    first_try_rate: r.n ? r.first_try / r.n : null,
    hints_rate: r.n ? r.with_hints / r.n : null,
    skipped: r.skipped,
    children_active_7: a.children_7,
    children_active_30: a.children_30,
    kinds: Object.fromEntries(kinds.results.map((k) => [k.kind, k.n])),
    feelings: feel,
    // Semaines glissantes de 7 jours, la plus ancienne d'abord (la dernière finit maintenant).
    weeks: Array.from({ length: 8 }, (_, i) => {
      const w = byWeek[7 - i] || { n: 0, ok: 0, children: 0 };
      return { start: now - (8 - i) * WEEK_MS, words: w.n, success_rate: w.n ? w.ok / w.n : null, children: w.children };
    }),
    ...(pid ? {} : { guides: guides.results[0] }),
  };
}

// ---------------------------------------------------------------------------
// Passkeys (WebAuthn) : se connecter sans mot de passe, avec l'empreinte, le visage ou le code de l'appareil
// ---------------------------------------------------------------------------
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (str) => Uint8Array.from(atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4)), (c) => c.charCodeAt(0));
const rp = (request) => { const u = new URL(request.url); return { id: u.hostname, origin: u.origin }; };

async function saveChallenge(env, challenge, parentId) {
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM webauthn_challenges WHERE expires_at < ?").bind(Date.now()),
    env.DB.prepare("INSERT INTO webauthn_challenges (id, challenge, parent_id, expires_at) VALUES (?, ?, ?, ?)").bind(id, challenge, parentId, Date.now() + 5 * 60000),
  ]);
  return id;
}
/** Un défi ne sert qu'une fois. */
async function takeChallenge(env, id, parentId) {
  // Lu et effacé en une seule requête : deux requêtes en même temps ne peuvent pas utiliser le même défi.
  const row = await env.DB.prepare("DELETE FROM webauthn_challenges WHERE id = ? RETURNING challenge, parent_id, expires_at").bind(String(id || "")).first();
  if (!row || row.expires_at < Date.now() || (row.parent_id || null) !== (parentId || null)) fail(400, "La demande a expiré, réessaie");
  return row.challenge;
}

async function passkeyRoute(request, seg, m, env, parent) {
  const db = env.DB;
  if (seg.length === 0 && m === "GET") {
    const { results } = await db.prepare("SELECT id, name, created_at, last_used_at FROM passkeys WHERE parent_id = ? ORDER BY created_at").bind(parent.id).all();
    return json(results);
  }
  if (seg[0] === "options" && m === "POST") {
    // Le mot de passe est redemandé : avec une session volée (appareil resté ouvert), on ne peut pas ajouter sa passkey
    // pour garder l'accès après un changement de mot de passe.
    await checkPassword(env, parent.id, (await body(request)).password);
    const { results } = await db.prepare("SELECT id, transports FROM passkeys WHERE parent_id = ?").bind(parent.id).all();
    const { id: rpID } = rp(request);
    const options = await generateRegistrationOptions({
      rpName: "Cartable Malin", rpID, userName: parent.email, userDisplayName: parent.email,
      userID: new TextEncoder().encode(parent.id), attestationType: "none",
      excludeCredentials: results.map((k) => ({ id: k.id, transports: JSON.parse(k.transports || "[]") })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    return json({ options, challenge_id: await saveChallenge(env, options.challenge, parent.id) });
  }
  if (seg.length === 0 && m === "POST") {
    const b = await body(request);
    const expectedChallenge = await takeChallenge(env, b.challenge_id, parent.id);
    const { id: rpID, origin } = rp(request);
    let v;
    try {
      v = await verifyRegistrationResponse({ response: b.response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    } catch (err) {
      log("passkey_register_failed", { message: String(err && err.message) });
      fail(400, "La passkey n'a pas pu être vérifiée");
    }
    if (!v.verified) fail(400, "La passkey n'a pas pu être vérifiée");
    const c = v.registrationInfo.credential;
    const name = String(b.name || "").trim().slice(0, 40) || "Passkey du " + new Date().toLocaleDateString("fr-FR");
    const owner = await db.prepare("SELECT parent_id FROM passkeys WHERE id = ?").bind(c.id).first();
    if (owner && owner.parent_id !== parent.id) fail(409, "Cette passkey est déjà liée à un autre compte");
    await db.prepare("INSERT OR REPLACE INTO passkeys (id, parent_id, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(c.id, parent.id, b64url(c.publicKey), c.counter || 0, JSON.stringify(c.transports || []), name, Date.now()).run();
    return json({ id: c.id, name }, 201);
  }
  if (seg[0] && seg.length === 1 && m === "DELETE") {
    await db.prepare("DELETE FROM passkeys WHERE id = ? AND parent_id = ?").bind(seg[0], parent.id).run();
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

async function passkeyLoginOptions(request, env) {
  const ipKey = await limitKey("login", clientIp(request));
  await checkLimit(env, ipKey, 20);
  // Chaque demande garde un défi 5 minutes : comptées à part, pour qu'on ne puisse pas en créer sans fin.
  await takeAttempt(env, await limitKey("passkey-options", clientIp(request)), 30);
  const { id: rpID } = rp(request);
  // Passkeys « découvrables » : l'appareil propose lui-même les comptes, pas besoin de taper l'e-mail.
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  return json({ options, challenge_id: await saveChallenge(env, options.challenge, null) });
}

async function passkeyLogin(request, env) {
  const b = await body(request);
  const ipKey = await limitKey("login", clientIp(request));
  await takeAttempt(env, ipKey, 20);
  const expectedChallenge = await takeChallenge(env, b.challenge_id, null);
  const credId = String(b.response && b.response.id || "");
  const key = await env.DB.prepare(
    "SELECT k.id, k.public_key, k.counter, k.transports, k.parent_id, p.email, p.disabled_at, p.must_reset FROM passkeys k JOIN parents p ON p.id = k.parent_id WHERE k.id = ?").bind(credId).first();
  if (!key) fail(401, "Cette passkey n'est pas (ou plus) liée à un compte");
  const { id: rpID, origin } = rp(request);
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: b.response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: key.id, publicKey: fromB64url(key.public_key), counter: key.counter, transports: JSON.parse(key.transports || "[]") },
    });
  } catch (err) {
    log("passkey_login_failed", { message: String(err && err.message) });
    v = { verified: false };
  }
  if (!v.verified) fail(401, "La passkey n'a pas pu être vérifiée");
  await giveBackAttempt(env, ipKey);
  if (key.disabled_at) fail(403, DISABLED_MESSAGE);
  await env.DB.prepare("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?").bind(v.authenticationInfo.newCounter || 0, Date.now(), key.id).run();
  return startSession(env, key.parent_id, key.email, request, key.must_reset ? { must_reset: true } : {});
}

async function logout(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}

async function startSession(env, parentId, email, request, extra = {}) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  const expires = now + SESSION_DAYS * 86400000;
  // Appareil connu : on garde le jeton de l'appareil s'il en a un (plusieurs comptes peuvent partager un appareil).
  const device = validToken(getCookie(request, DEVICE_COOKIE)) || toHex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_sessions WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM known_devices WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO auth_sessions (token_hash, parent_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), parentId, expires),
    env.DB.prepare(`INSERT INTO known_devices (token_hash, parent_id, expires_at) VALUES (?, ?, ?)
      ON CONFLICT(token_hash, parent_id) DO UPDATE SET expires_at = excluded.expires_at`).bind(await sha256(device), parentId, now + DEVICE_DAYS * 86400000),
    env.DB.prepare("UPDATE parents SET last_login_at = ? WHERE id = ?").bind(now, parentId),
  ]);
  await seedCatalog(env.DB, parentId); // mots intégrés prêts dès la connexion
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json({ email, ...extra }, 200, [
    ["Set-Cookie", `${SESSION_COOKIE}=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`],
    ["Set-Cookie", `${DEVICE_COOKIE}=${device}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${DEVICE_DAYS * 86400}`],
  ]);
}

/** Jeton d'appareil bien formé (64 caractères hexadécimaux), sinon null. */
const validToken = (t) => (t && /^[0-9a-f]{64}$/.test(t) ? t : null);

/** Empreinte du jeton d'appareil envoyé (chaîne vide s'il n'y en a pas). */
async function deviceHash(request) {
  const t = validToken(getCookie(request, DEVICE_COOKIE));
  return t ? sha256(t) : "";
}

/** Cet appareil s'est-il déjà connecté à ce compte (dans l'année, et depuis le dernier changement de mot de passe) ? */
async function isKnownDevice(request, env, parentId) {
  const hash = await deviceHash(request);
  if (!hash) return false;
  return !!(await env.DB.prepare("SELECT 1 FROM known_devices WHERE token_hash = ? AND parent_id = ? AND expires_at > ?")
    .bind(hash, parentId, Date.now()).first());
}

// ---------------------------------------------------------------------------
// Serveur MCP : un assistant IA gère le compte d'un guide avec un jeton (Authorization: Bearer cm_…)
// ---------------------------------------------------------------------------
const PARENT_COLUMNS = "p.id, p.email, p.catalog_v, p.recovery_hash, p.shared_catalog, p.must_reset, p.last_login_at, p.family_code";

/** Le guide du jeton envoyé, s'il est valide et que le compte n'est pas désactivé. */
async function tokenParent(request, env) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
  if (!m || !(m[1].startsWith(API_TOKEN_PREFIX) || m[1].startsWith(OAUTH_ACCESS_PREFIX)) || m[1].length > 100) return null;
  const row = await env.DB.prepare(
    `SELECT ${PARENT_COLUMNS}, t.id AS token_id, t.last_used_at AS token_used FROM api_tokens t JOIN parents p ON p.id = t.parent_id
     WHERE t.token_hash = ? AND (t.expires_at IS NULL OR t.expires_at > ?) AND p.disabled_at IS NULL`).bind(await sha256(m[1]), Date.now()).first();
  if (!row) return null;
  // Dernière utilisation : une écriture par heure au plus.
  if (!row.token_used || Date.now() - row.token_used > 3600000) {
    await env.DB.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").bind(Date.now(), row.token_id).run();
  }
  const { token_id, token_used, ...parent } = row;
  return parent;
}

async function mcp(request, url, env, ctx) {
  const parent = await tokenParent(request, env);
  if (!parent) {
    // Le pointeur resource_metadata lance la connexion OAuth chez les clients qui la gèrent (connecteurs claude.ai).
    return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Jeton manquant ou invalide : crée-en un dans Mon compte" } }, 401,
      { "WWW-Authenticate": `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/api/mcp"` });
  }
  // Chaque outil passe par les routes de l'app, avec les mêmes vérifications qu'à l'écran.
  const api = async (method, path, data) => {
    const init = { method, headers: {} };
    if (data !== undefined) { init.body = JSON.stringify(data); init.headers["Content-Type"] = "application/json"; }
    const req = new Request(new URL(path, url.origin), init);
    const res = await route(req, new URL(req.url), env, ctx, parent);
    return res.json();
  };
  return handleMcp(request, { api }, json);
}

/** Jetons d'accès du guide pour un assistant IA. Le jeton n'est montré qu'une fois, à sa création. */
async function tokensRoute(request, seg, m, env, parent) {
  const db = env.DB;
  if (seg.length === 0 && m === "GET") {
    const { results } = await db.prepare("SELECT id, name, kind, created_at, last_used_at FROM api_tokens WHERE parent_id = ? ORDER BY created_at DESC").bind(parent.id).all();
    return json(results);
  }
  if (seg.length === 0 && m === "POST") {
    const b = await body(request);
    await checkPassword(env, parent.id, b.password);
    await underQuota(db, "SELECT COUNT(*) AS n FROM api_tokens WHERE parent_id = ? AND kind = 'token'", parent.id, MAX_API_TOKENS, "Tu as déjà 10 accès : retires-en un pour en créer un autre");
    const name = typeof b.name === "string" && b.name.trim() ? cleanName(b.name, "Le nom").slice(0, 40) : "Assistant IA";
    const token = API_TOKEN_PREFIX + toHex(crypto.getRandomValues(new Uint8Array(32)));
    const id = crypto.randomUUID();
    const now = Date.now();
    await db.prepare("INSERT INTO api_tokens (id, token_hash, parent_id, name, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, await sha256(token), parent.id, name, now).run();
    log("api_token_created", { guide: parent.id });
    return json({ id, name, kind: "token", created_at: now, last_used_at: null, token }, 201);
  }
  if (seg.length === 1 && m === "DELETE") {
    await db.prepare("DELETE FROM api_tokens WHERE id = ? AND parent_id = ?").bind(seg[0], parent.id).run();
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

// ---------------------------------------------------------------------------
// OAuth 2.1 pour le serveur MCP (connecteurs claude.ai, Claude Desktop…) : code d'autorisation avec PKCE (S256),
// clients publics inscrits tout seuls (RFC 7591). Le guide se connecte dans l'app et accepte, avec son mot de passe,
// sur l'écran « Autoriser un assistant IA » (page /oauth/authorize).
// ---------------------------------------------------------------------------
const MCP_PATH = "/api/mcp";

function oauthMetadata(url, env) {
  const o = url.origin;
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (url.pathname === "/.well-known/oauth-protected-resource" || url.pathname === "/.well-known/oauth-protected-resource" + MCP_PATH) {
    return json({ resource: o + MCP_PATH, authorization_servers: [o], scopes_supported: ["mcp"], bearer_methods_supported: ["header"], resource_name: "Cartable Malin" }, 200, cors);
  }
  if (url.pathname === "/.well-known/oauth-authorization-server") {
    return json({
      issuer: o,
      authorization_endpoint: o + "/oauth/authorize",
      token_endpoint: o + "/api/oauth/token",
      registration_endpoint: o + "/api/oauth/register",
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["mcp"],
      // Pas de client_id_metadata_document_supported : les clients passent par l'inscription (registration_endpoint),
      // qui ne dépend d'aucun site extérieur.
      authorization_response_iss_parameter_supported: true,
    }, 200, cors);
  }
  return json({ error: "Introuvable" }, 404);
}

/** Erreur OAuth (RFC 6749) : { error, error_description }. */
const oauthError = (error, description, status = 400) => json({ error, error_description: description }, status);

const isLoopback = (u) => u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]");

/** Adresse de retour acceptable pour un client : https, une adresse locale (http://localhost), ou un schéma d'appli. */
function cleanRedirectUri(v) {
  let u;
  try { u = new URL(String(v || "")); } catch (_) { return null; }
  if (String(v).length > 500 || u.hash) return null;
  if (u.protocol === "https:" || isLoopback(u)) return u.href;
  if (["http:", "javascript:", "data:", "file:", "blob:", "about:", "vbscript:"].includes(u.protocol)) return null;
  return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol) ? u.href : null;
}

/** L'adresse demandée est-elle une de celles du client ? Une adresse locale vaut pour tous les ports (RFC 8252). */
function redirectAllowed(uris, asked) {
  const a = cleanRedirectUri(asked);
  if (!a) return false;
  const au = new URL(a);
  return uris.some((r) => {
    if (r === a) return true;
    let ru;
    try { ru = new URL(r); } catch (_) { return false; }
    return isLoopback(ru) && isLoopback(au) && ru.hostname === au.hostname && ru.pathname === au.pathname && ru.search === au.search;
  });
}

/**
 * Nom d'un client, tel que l'écran d'autorisation le montre. N'importe qui peut inscrire un client : le nom ne garde que
 * des lettres, des chiffres, des espaces et des tirets, pour ne pas imiter un domaine (« Claude (claude.ai) »).
 */
const OAUTH_CLIENT_DAYS = 30;
function cleanClientName(v) {
  return String(v || "").normalize("NFC").replace(/[^\p{L}\p{N} '-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "Assistant IA";
}

/** Le client et ses adresses de retour, s'il est inscrit chez nous. */
async function oauthClient(env, clientId) {
  const id = String(clientId || "");
  if (!id || id.length > 100) return null;
  const row = await env.DB.prepare("SELECT client_id, name, redirect_uris FROM oauth_clients WHERE client_id = ?").bind(id).first();
  return row ? { client_id: row.client_id, name: cleanClientName(row.name), redirect_uris: JSON.parse(row.redirect_uris) } : null;
}

/** Inscription d'un client (RFC 7591) : clients publics seulement, avec PKCE. */
async function oauthRegister(request, env) {
  await takeAttempt(env, await limitKey("oauth-register", clientIp(request)), 30, 60);
  const b = await body(request);
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.slice(0, 5).map(cleanRedirectUri) : [];
  if (!uris.length || uris.some((u) => !u)) return oauthError("invalid_redirect_uri", "Adresse de retour invalide");
  if (b.token_endpoint_auth_method && b.token_endpoint_auth_method !== "none") return oauthError("invalid_client_metadata", "Seuls les clients publics (PKCE) sont acceptés");
  const name = cleanClientName(b.client_name);
  const id = "cmc_" + toHex(crypto.getRandomValues(new Uint8Array(16)));
  const now = Date.now();
  await env.DB.batch([
    // Les clients inscrits depuis plus de 30 jours et qu'aucun guide n'a autorisés sont effacés : la table ne grossit pas sans fin.
    env.DB.prepare("DELETE FROM oauth_clients WHERE created_at < ? AND client_id NOT IN (SELECT client_id FROM api_tokens WHERE client_id IS NOT NULL)")
      .bind(now - OAUTH_CLIENT_DAYS * 86400000),
    env.DB.prepare("INSERT INTO oauth_clients (client_id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)").bind(id, name, JSON.stringify(uris), now),
  ]);
  return json({
    client_id: id, client_id_issued_at: Math.floor(now / 1000), client_name: name, redirect_uris: uris,
    token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
  }, 201);
}

/** Vérifie une demande d'autorisation (paramètres de /oauth/authorize). */
async function oauthRequest(env, origin, q) {
  const client = await oauthClient(env, q.client_id);
  if (!client) fail(400, "Assistant inconnu : relance la connexion depuis ton assistant");
  if (!redirectAllowed(client.redirect_uris, q.redirect_uri)) fail(400, "Adresse de retour refusée pour cet assistant");
  if (q.response_type !== "code") fail(400, "Demande d'autorisation invalide");
  if (q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(String(q.code_challenge || ""))) fail(400, "Demande d'autorisation invalide");
  // resource (RFC 8707) : ce serveur MCP, avec ou sans barre finale.
  if (q.resource && ![origin + MCP_PATH, origin + MCP_PATH + "/", origin, origin + "/"].includes(String(q.resource))) fail(400, "Demande d'autorisation invalide");
  return client;
}

/** Écran d'autorisation : GET dit qui demande, POST donne la réponse du guide (l'adresse où renvoyer le navigateur). Accepter demande le mot de passe. */
async function oauthAuthorize(request, url, env, parent) {
  const q = request.method === "GET" ? Object.fromEntries(url.searchParams) : await body(request);
  const client = await oauthRequest(env, url.origin, q);
  const back = new URL(q.redirect_uri);
  if (request.method === "GET") {
    // redirect_host : là où part le navigateur après la réponse. C'est la seule chose vérifiée sur l'assistant.
    return json({ client_name: client.name, redirect_host: back.host || back.protocol, redirect_local: isLoopback(back), email: parent.email });
  }
  if (q.state !== undefined) back.searchParams.set("state", String(q.state));
  back.searchParams.set("iss", url.origin);
  if (q.approve !== true) {
    back.searchParams.set("error", "access_denied");
    return json({ redirect: back.href });
  }
  // Le mot de passe est redemandé, comme pour créer un jeton : une session restée ouverte ne suffit pas à donner l'accès.
  await checkPassword(env, parent.id, q.password);
  const code = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_codes WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO oauth_codes (code_hash, client_id, client_name, parent_id, redirect_uri, challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(await sha256(code), client.client_id, client.name, parent.id, String(q.redirect_uri), String(q.code_challenge), now + OAUTH_CODE_MINUTES * 60000),
  ]);
  log("oauth_authorized", { guide: parent.id });
  back.searchParams.set("code", code);
  return json({ redirect: back.href });
}

/** SHA-256 en base64url (PKCE S256). */
async function pkceHash(verifier) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Nouveaux jetons pour un assistant autorisé. */
function oauthTokens() {
  return {
    access: OAUTH_ACCESS_PREFIX + toHex(crypto.getRandomValues(new Uint8Array(32))),
    refresh: OAUTH_REFRESH_PREFIX + toHex(crypto.getRandomValues(new Uint8Array(32))),
  };
}
const tokenReply = (t) => json({ access_token: t.access, token_type: "Bearer", expires_in: OAUTH_ACCESS_SECONDS, refresh_token: t.refresh, scope: "mcp" });

/** Échange d'un code contre des jetons, ou renouvellement (le jeton de renouvellement change à chaque fois ; un ancien qui revient coupe l'accès). */
async function oauthToken(request, env) {
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  let b;
  if (type === "application/x-www-form-urlencoded") b = Object.fromEntries(new URLSearchParams(await request.text()));
  else if (type === "application/json") b = await body(request);
  else return oauthError("invalid_request", "Format de requête non pris en charge");
  const db = env.DB;
  const now = Date.now();
  if (b.grant_type === "authorization_code") {
    // Le code ne sert qu'une fois : il est effacé en même temps qu'il est lu.
    const code = await db.prepare("DELETE FROM oauth_codes WHERE code_hash = ? RETURNING *").bind(await sha256(String(b.code || ""))).first();
    if (!code || code.expires_at < now) return oauthError("invalid_grant", "Code invalide ou expiré");
    if (code.client_id !== String(b.client_id || "") || code.redirect_uri !== String(b.redirect_uri || "")) return oauthError("invalid_grant", "Code invalide");
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(String(b.code_verifier || "")) || (await pkceHash(b.code_verifier)) !== code.challenge) return oauthError("invalid_grant", "Vérification PKCE échouée");
    const guide = await db.prepare("SELECT id FROM parents WHERE id = ? AND disabled_at IS NULL").bind(code.parent_id).first();
    if (!guide) return oauthError("invalid_grant", "Compte indisponible");
    const t = oauthTokens();
    const { results: grants } = await db.prepare("SELECT id FROM api_tokens WHERE parent_id = ? AND kind = 'oauth' ORDER BY created_at DESC").bind(guide.id).all();
    await db.batch([
      // Au-delà de 10 assistants autorisés, les plus anciens sont retirés.
      ...grants.slice(MAX_OAUTH_GRANTS - 1).map((g) => db.prepare("DELETE FROM api_tokens WHERE id = ?").bind(g.id)),
      db.prepare(`INSERT INTO api_tokens (id, token_hash, parent_id, name, created_at, kind, client_id, expires_at, refresh_hash, refresh_expires_at)
        VALUES (?, ?, ?, ?, ?, 'oauth', ?, ?, ?, ?)`).bind(crypto.randomUUID(), await sha256(t.access), guide.id, code.client_name, now, code.client_id,
        now + OAUTH_ACCESS_SECONDS * 1000, await sha256(t.refresh), now + OAUTH_REFRESH_DAYS * 86400000),
    ]);
    return tokenReply(t);
  }
  if (b.grant_type === "refresh_token") {
    const given = await sha256(String(b.refresh_token || ""));
    const row = await db.prepare(
      `SELECT t.id, t.client_id, t.refresh_expires_at FROM api_tokens t JOIN parents p ON p.id = t.parent_id
       WHERE t.refresh_hash = ? AND t.kind = 'oauth' AND p.disabled_at IS NULL`).bind(given).first();
    if (!row) {
      // Un jeton déjà remplacé qui revient : il a été copié (par quelqu'un d'autre, ou c'est l'assistant qui s'est fait
      // doubler). On ne sait pas lequel des deux est le bon : l'accès est retiré, le guide autorisera de nouveau.
      const reused = await db.prepare("DELETE FROM api_tokens WHERE prev_refresh_hash = ? AND kind = 'oauth' RETURNING parent_id").bind(given).first();
      if (reused) log("oauth_refresh_reused", { guide: reused.parent_id });
      return oauthError("invalid_grant", "Jeton de renouvellement invalide ou expiré");
    }
    if (row.refresh_expires_at < now || String(b.client_id || "") !== row.client_id) return oauthError("invalid_grant", "Jeton de renouvellement invalide ou expiré");
    const t = oauthTokens();
    // « AND refresh_hash = ? » : deux renouvellements envoyés en même temps avec le même jeton ne passent pas tous les deux.
    const done = await db.prepare("UPDATE api_tokens SET token_hash = ?, expires_at = ?, refresh_hash = ?, refresh_expires_at = ?, prev_refresh_hash = ? WHERE id = ? AND refresh_hash = ?")
      .bind(await sha256(t.access), now + OAUTH_ACCESS_SECONDS * 1000, await sha256(t.refresh), now + OAUTH_REFRESH_DAYS * 86400000, given, row.id, given).run();
    if (!done.meta.changes) return oauthError("invalid_grant", "Jeton de renouvellement invalide ou expiré");
    return tokenReply(t);
  }
  return oauthError("unsupported_grant_type", "Type de demande non pris en charge");
}

async function currentParent(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT p.id, p.email, p.catalog_v, p.recovery_hash, p.shared_catalog, p.must_reset, p.last_login_at, p.family_code FROM auth_sessions s JOIN parents p ON p.id = s.parent_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND p.disabled_at IS NULL`).bind(await sha256(token), Date.now()).first();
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
  // Seul du JSON est accepté (empêche un formulaire d'un autre site d'écrire ici).
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") fail(415, "Format de requête non pris en charge");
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
/** Appels à la voix serveur par compte et par jour (seuls ceux qui partent vraiment chez Google comptent). */
const TTS_PER_DAY = 300;

async function tts(request, url, env, ctx, pid) {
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

/** En-têtes d'un enregistrement : jamais lu comme une page web, même si son type était trafiqué. */
function audioHeaders(type) {
  return { "Content-Type": AUDIO_TYPE.test(type || "") ? type : "audio/mp4", "Cache-Control": "private, max-age=31536000, immutable",
    "Accept-Ranges": "bytes", "Content-Security-Policy": "default-src 'none'; sandbox", ...SECURITY_HEADERS };
}
const AUDIO_TYPE = /^audio\/[a-z0-9.+-]{1,40}$/;

/**
 * Lit un enregistrement envoyé par le guide : type audio, 1 Mo au plus, et quota par compte
 * (la base gratuite de Cloudflare est partagée par tous les guides).
 */
async function readAudio(request, db, pid, { word, phrase }) {
  const type = (request.headers.get("Content-Type") || "audio/mp4").split(";")[0].trim().toLowerCase();
  if (!AUDIO_TYPE.test(type)) fail(400, "Format audio invalide");
  if (Number(request.headers.get("Content-Length")) > MAX_AUDIO_BYTES) fail(413, "Enregistrement trop long");
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) fail(400, "Enregistrement vide");
  if (buf.byteLength > MAX_AUDIO_BYTES) fail(413, "Enregistrement trop long");
  // Place déjà prise, sans compter l'enregistrement qui sera remplacé.
  const used = await db.prepare(
    `SELECT (SELECT COALESCE(SUM(LENGTH(audio)), 0) FROM words WHERE parent_id = ?1 AND audio IS NOT NULL AND id <> ?2)
          + (SELECT COALESCE(SUM(LENGTH(audio)), 0) FROM phrases WHERE parent_id = ?1 AND key <> ?3) AS n`)
    .bind(pid, word || "", phrase || "").first();
  if ((used ? used.n : 0) + buf.byteLength > MAX_AUDIO_TOTAL) fail(413, "Il n'y a plus de place pour de nouveaux enregistrements. Supprime ceux qui ne servent plus.");
  return { buf, type };
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
};

function json(data, status = 200, extra = {}) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS });
  // extra : objet simple, ou liste de paires quand il faut plusieurs Set-Cookie.
  for (const [k, v] of Array.isArray(extra) ? extra : Object.entries(extra)) headers.append(k, v);
  return new Response(JSON.stringify(data), { status, headers });
}
