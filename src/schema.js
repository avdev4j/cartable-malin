/* Schéma de la base D1 : créé et mis à jour au premier appel. */
import { BACKFILL, TABLES } from "./daystats.js";
import { SESSION_DAYS } from "./auth.js";
import { newFamilyCode, newPictureCode } from "./children.js";
import { fail, log } from "./http.js";
import { wordKey } from "./words.js";

// ---------------------------------------------------------------------------
// Schéma
// ---------------------------------------------------------------------------
let schemaReady = false;
/** Version du schéma : les migrations ne tournent qu'une fois (au lieu de chaque démarrage du Worker). */
const SCHEMA_VERSION = 27;

export async function ensureSchema(env) {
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
  if (version < 21) {
    // « À faire pour » : la date d'une mission (AAAA-MM-JJ), ou rien.
    await tryRun("ALTER TABLE sessions ADD COLUMN due_on TEXT");
  }
  if (version < 22) {
    // Voix du guide pour les textes à lire, une par page (key : empreinte du texte de la page).
    await tryRun(`CREATE TABLE IF NOT EXISTS read_voices (
      parent_id TEXT NOT NULL, key TEXT NOT NULL, audio BLOB NOT NULL, audio_type TEXT NOT NULL, v INTEGER NOT NULL,
      PRIMARY KEY (parent_id, key))`);
  }
  if (version < 23) {
    // Le nettoyage des essais passés ne parcourt plus toute la table.
    await tryRun("CREATE INDEX IF NOT EXISTS attempts_reset ON attempts(reset_at)");
  }
  if (version < 24) {
    // 0 : un code de secours a été donné, et le guide n'a pas encore dit qu'il l'a noté. Les comptes d'avant ne sont pas dérangés.
    await tryRun("ALTER TABLE parents ADD COLUMN recovery_noted INTEGER NOT NULL DEFAULT 1");
  }
  if (version < 25) {
    // Mission créée pour plusieurs enfants : une ligne par enfant, avec le même group_id. Chacun a sa progression.
    await tryRun("ALTER TABLE sessions ADD COLUMN group_id TEXT");
    await tryRun("CREATE INDEX IF NOT EXISTS sessions_group ON sessions(group_id) WHERE group_id IS NOT NULL");
  }
  if (version < 26) {
    // Résumés par jour et par partie. Sans tryRun : si la reprise échoue, la version n'avance pas et elle est refaite.
    await db.batch([...TABLES, ...BACKFILL].map((sql) => db.prepare(sql)));
  }
  if (version < 27) {
    // Le nettoyage des appareils oubliés, à chaque connexion d'un guide, ne parcourt plus ceux de tous les guides.
    await tryRun("CREATE INDEX IF NOT EXISTS known_devices_expires ON known_devices(expires_at)");
  }
}
