/* Schema of the D1 database: created and updated on the first call. */
import { BACKFILL, TABLES } from "./daystats.js";
import { SESSION_DAYS } from "./auth.js";
import { newFamilyCode, newPictureCode } from "./children.js";
import { fail, log } from "./http.js";
import { wordKey } from "./words.js";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
let schemaReady = false;
/** Version of the schema: migrations only run once (instead of at each start of the Worker). */
const SCHEMA_VERSION = 27;

export async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) fail(503, "Base de données non configurée");
  const db = env.DB;
  // A single read when the Worker starts; the meta table is only created on a new database.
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
 * Picture codes: 5 pictures instead of 4 (16^5 combinations instead of 16^4). Old codes keep their 4 pictures
 * and get a 5th one at the end; devices already signed in stay so. Tracked separately (picture_codes key of meta),
 * so as not to mix with the versions of the schema.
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
  const tryRun = async (sql) => { try { await db.prepare(sql).run(); } catch (_) { /* already done */ } };
  if (version < 1) {
    // Basic tables (new database), then columns added over the versions (existing databases).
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
    // Uniqueness key of the words (lowercase with accents, like JavaScript: SQLite can't turn « É » into lowercase).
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
      // Review boxes (Leitner): a word done right moves up a box and comes back later, a missed word goes back to box 1.
      `CREATE TABLE IF NOT EXISTS word_boxes (
        child_id TEXT NOT NULL, word_id TEXT NOT NULL, box INTEGER NOT NULL, due_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        PRIMARY KEY (child_id, word_id))`,
    ]) await tryRun(sql);
  }
  if (version < 3) {
    for (const sql of [
      // Mission types (build, missing letters, right word out of 3, times tables).
      "ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'spell'",
      "ALTER TABLE sessions ADD COLUMN config TEXT NOT NULL DEFAULT '{}'",
      "ALTER TABLE word_results ADD COLUMN item TEXT", // question of an exercise that is not a word (« 3 × 4 »)
      // Cleaning: old groups of words and old results per group (replaced by word_results).
      "DROP TABLE IF EXISTS list_words",
      "DROP TABLE IF EXISTS lists",
      "DROP TABLE IF EXISTS results",
      "ALTER TABLE sessions DROP COLUMN list_ids",
      "CREATE INDEX IF NOT EXISTS word_results_session ON word_results(session_id)",
    ]) await tryRun(sql);
  }
  if (version < 4) {
    for (const sql of [
      // The guide's passkeys, and pending WebAuthn challenges (5 minutes).
      `CREATE TABLE IF NOT EXISTS passkeys (
        id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0,
        transports TEXT NOT NULL DEFAULT '[]', name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER)`,
      "CREATE INDEX IF NOT EXISTS passkeys_parent ON passkeys(parent_id)",
      `CREATE TABLE IF NOT EXISTS webauthn_challenges (
        id TEXT PRIMARY KEY, challenge TEXT NOT NULL, parent_id TEXT, expires_at INTEGER NOT NULL)`,
    ]) await tryRun(sql);
  }
  if (version < 5) {
    // Instructions recorded by the guide (played as audio files: they also work in silent mode on iPhone).
    await tryRun(`CREATE TABLE IF NOT EXISTS phrases (
      parent_id TEXT NOT NULL, key TEXT NOT NULL, audio BLOB NOT NULL, audio_type TEXT NOT NULL, v INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (parent_id, key))`);
  }
  if (version < 6) {
    // Indexes: without them, D1 goes through the whole table (all the guides) and counts each row read in the free quota.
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
      // A child's results from newest to oldest (stats, history): replaces the index on child_id alone.
      "CREATE INDEX IF NOT EXISTS word_results_child_time ON word_results(child_id, created_at)",
      "DROP INDEX IF EXISTS word_results_child",
    ]) await tryRun(sql);
  }
  if (version < 7) {
    for (const sql of [
      // Shared starter words: an account created after this version no longer gets its own copy of the ~400 words.
      "ALTER TABLE parents ADD COLUMN shared_catalog INTEGER NOT NULL DEFAULT 0",
      // Starter words the guide has deleted (or renamed): they are no longer shown to them.
      "CREATE TABLE IF NOT EXISTS catalog_hidden (parent_id TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (parent_id, key))",
    ]) await tryRun(sql);
  }
  if (version < 8) {
    for (const sql of [
      // Account deactivated by the superadmin: no more sign-in, for the guide or their children (nothing is deleted).
      "ALTER TABLE parents ADD COLUMN disabled_at INTEGER",
      // Account created by the superadmin with a temporary password: the guide picks another one at the first sign-in.
      "ALTER TABLE parents ADD COLUMN must_reset INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE parents ADD COLUMN last_login_at INTEGER",
      // The superadmin's global stats per period, without going through the whole table for each week.
      "CREATE INDEX IF NOT EXISTS word_results_time ON word_results(created_at)",
    ]) await tryRun(sql);
  }
  if (version < 9) {
    // Last visit of guides already signed in before v8: their most recent session
    // (opened SESSION_DAYS days before it expires), or failing that the last game of one of their children.
    await tryRun(`UPDATE parents SET last_login_at = COALESCE(
        (SELECT MAX(s.expires_at) - ${SESSION_DAYS * 86400000} FROM auth_sessions s WHERE s.parent_id = parents.id),
        (SELECT MAX(r.created_at) FROM word_results r JOIN children c ON c.id = r.child_id WHERE c.parent_id = parents.id))
      WHERE last_login_at IS NULL`);
  }
  if (version < 10) {
    // Path: number of the step played (empty for a simple mission).
    await tryRun("ALTER TABLE word_results ADD COLUMN step INTEGER");
  }
  if (version < 11) {
    // Language of each word (fr or en). A mission does not mix languages.
    await tryRun("ALTER TABLE words ADD COLUMN lang TEXT NOT NULL DEFAULT 'fr'");
  }
  if (version < 12) {
    // Playtime: game apps to open freely. One row per child and per app: uninstalled or not (the guide's choice),
    // what the child has grown in it (data, short JSON), and two counters for the guide's stats.
    await tryRun(`CREATE TABLE IF NOT EXISTS child_apps (
      child_id TEXT NOT NULL, app_id TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '{}',
      opens INTEGER NOT NULL DEFAULT 0, items INTEGER NOT NULL DEFAULT 0, updated_at INTEGER,
      PRIMARY KEY (child_id, app_id))`);
  }
  if (version < 13) {
    // Sound blocks: split into graphemes corrected by the guide (JSON list of the letters joined to the next one).
    // Empty (NULL): automatic split.
    await tryRun("ALTER TABLE words ADD COLUMN graphemes TEXT");
  }
  if (version < 14) {
    // Playtime rows of children whose account was deleted before the deletion also cleared this table.
    await tryRun("DELETE FROM child_apps WHERE child_id NOT IN (SELECT id FROM children)");
  }
  if (version < 15) {
    // Family code: one per guide, carried by the link and QR code of their children. A child's code is only valid within its family.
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
    // Known devices: a device where the guide has already signed in is not blocked by the attempt limit per email.
    await tryRun(`CREATE TABLE IF NOT EXISTS known_devices (token_hash TEXT NOT NULL, parent_id TEXT NOT NULL, expires_at INTEGER NOT NULL,
      PRIMARY KEY (token_hash, parent_id))`);
    await tryRun("CREATE INDEX IF NOT EXISTS known_devices_parent ON known_devices(parent_id)");
  }
  if (version < 17) {
    // Offline: a game played without internet is sent later. We note it (offline), we keep
    // the last time the child's device fetched its missions (synced_at), and each item carries
    // an id (kid_sends): sent again after a cut, it is not counted twice.
    await tryRun("ALTER TABLE word_results ADD COLUMN offline INTEGER NOT NULL DEFAULT 0");
    await tryRun("ALTER TABLE children ADD COLUMN synced_at INTEGER");
    await tryRun(`CREATE TABLE IF NOT EXISTS kid_sends (child_id TEXT NOT NULL, send_id TEXT NOT NULL, created_at INTEGER NOT NULL,
      PRIMARY KEY (child_id, send_id))`);
  }
  if (version < 18) {
    // Access tokens for an AI assistant (MCP server, /api/mcp). Only the token's fingerprint is kept.
    await tryRun(`CREATE TABLE IF NOT EXISTS api_tokens (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, parent_id TEXT NOT NULL,
      name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER)`);
    await tryRun("CREATE INDEX IF NOT EXISTS api_tokens_parent ON api_tokens(parent_id)");
  }
  if (version < 19) {
    // OAuth for the MCP server: an authorised assistant is a row of api_tokens (kind "oauth") whose access
    // token expires and gets renewed. Clients register themselves (oauth_clients); codes only work once.
    for (const sql of [
      "ALTER TABLE api_tokens ADD COLUMN kind TEXT NOT NULL DEFAULT 'token'",
      "ALTER TABLE api_tokens ADD COLUMN client_id TEXT",
      "ALTER TABLE api_tokens ADD COLUMN expires_at INTEGER",
      "ALTER TABLE api_tokens ADD COLUMN refresh_hash TEXT",
      "ALTER TABLE api_tokens ADD COLUMN refresh_expires_at INTEGER",
      // The previous refresh token: if it comes back, it was copied, and the access is cut.
      "ALTER TABLE api_tokens ADD COLUMN prev_refresh_hash TEXT",
      "CREATE UNIQUE INDEX IF NOT EXISTS api_tokens_refresh ON api_tokens(refresh_hash)",
      `CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, client_name TEXT NOT NULL, parent_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
    ]) await tryRun(sql);
  }
  if (version < 20) {
    // Days played, kept when the guide resets the stats: the child's sticker album is not emptied.
    await tryRun("CREATE TABLE IF NOT EXISTS play_days (child_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (child_id, day))");
  }
  if (version < 21) {
    // Due date: a mission's date (YYYY-MM-DD), or nothing.
    await tryRun("ALTER TABLE sessions ADD COLUMN due_on TEXT");
  }
  if (version < 22) {
    // The guide's voice for texts to read, one per page (key: fingerprint of the page's text).
    await tryRun(`CREATE TABLE IF NOT EXISTS read_voices (
      parent_id TEXT NOT NULL, key TEXT NOT NULL, audio BLOB NOT NULL, audio_type TEXT NOT NULL, v INTEGER NOT NULL,
      PRIMARY KEY (parent_id, key))`);
  }
  if (version < 23) {
    // Cleaning past attempts no longer goes through the whole table.
    await tryRun("CREATE INDEX IF NOT EXISTS attempts_reset ON attempts(reset_at)");
  }
  if (version < 24) {
    // 0: a recovery code was given, and the guide has not yet said they wrote it down. Earlier accounts are not disturbed.
    await tryRun("ALTER TABLE parents ADD COLUMN recovery_noted INTEGER NOT NULL DEFAULT 1");
  }
  if (version < 25) {
    // Mission created for several children: one row per child, with the same group_id. Each has their own progress.
    await tryRun("ALTER TABLE sessions ADD COLUMN group_id TEXT");
    await tryRun("CREATE INDEX IF NOT EXISTS sessions_group ON sessions(group_id) WHERE group_id IS NOT NULL");
  }
  if (version < 26) {
    // Summaries per day and per game. Without tryRun: if the backfill fails, the version does not move and it is done again.
    await db.batch([...TABLES, ...BACKFILL].map((sql) => db.prepare(sql)));
  }
  if (version < 27) {
    // Cleaning forgotten devices, at each sign-in of a guide, no longer goes through those of all the guides.
    await tryRun("CREATE INDEX IF NOT EXISTS known_devices_expires ON known_devices(expires_at)");
  }
}
