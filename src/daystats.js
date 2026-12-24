/* Summaries of the answers, written with each game: screens read a few rows instead of the whole history.
 * - day_stats: per child, per day and per type of exercise, how many answers and how many right ones.
 * - plays: one row per game, to count the games of a mission.
 * - play_days: the days played (the sticker album); they stay when the guide resets the stats. */

/** The day of an answer (Paris time, more or less), in SQL and in JavaScript. */
export const PLAY_DAY = "date((created_at + 3600000) / 1000, 'unixepoch')";
export const playDay = (t) => new Date(t + 3600000).toISOString().slice(0, 10);

/** Types of exercise in day_stats. */
export const WORDS = 0, SUMS = 1, PHRASES = 2, HOMOPHONES = 3, READING = 4;
const KIND = `CASE WHEN word_id = 'read' THEN ${READING} WHEN word_id LIKE 'mult:%' OR word_id LIKE 'calc:%' THEN ${SUMS}
  WHEN word_id LIKE 'phrase:h-%' THEN ${HOMOPHONES} WHEN word_id LIKE 'phrase:%' THEN ${PHRASES} ELSE ${WORDS} END`;
// helped: right with the light bulb. hinted: light bulb used. first_try: right on the first try, without the light bulb.
const COUNTS = `COUNT(*), SUM(success), SUM(success = 1 AND hints > 0), SUM(hints > 0),
  SUM(success = 1 AND attempts = 1 AND hints = 0 AND skipped = 0), SUM(skipped)`;
const COLUMNS = "child_id, day, kind, n, ok, helped, hinted, first_try, skipped";

export const TABLES = [
  `CREATE TABLE IF NOT EXISTS day_stats (child_id TEXT NOT NULL, day TEXT NOT NULL, kind INTEGER NOT NULL, n INTEGER NOT NULL, ok INTEGER NOT NULL,
    helped INTEGER NOT NULL, hinted INTEGER NOT NULL, first_try INTEGER NOT NULL, skipped INTEGER NOT NULL,
    PRIMARY KEY (child_id, day, kind)) WITHOUT ROWID`,
  // step: last step played of a path (0: not a path). Empty play_id: very old answers, without a game number.
  `CREATE TABLE IF NOT EXISTS plays (session_id TEXT NOT NULL, child_id TEXT NOT NULL, play_id TEXT NOT NULL, step INTEGER NOT NULL,
    PRIMARY KEY (session_id, child_id, play_id)) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS plays_child ON plays(child_id, session_id)",
];

/** Backfill of the history, when the database is updated. Everything is computed again: running it twice gives the same result. */
export const BACKFILL = [
  `INSERT OR REPLACE INTO day_stats (${COLUMNS}) SELECT child_id, ${PLAY_DAY} AS d, ${KIND} AS k, ${COUNTS} FROM word_results GROUP BY child_id, d, k`,
  `INSERT OR REPLACE INTO plays (session_id, child_id, play_id, step)
    SELECT session_id, child_id, COALESCE(play_id, '') AS p, COALESCE(MAX(step), 0) FROM word_results WHERE session_id IS NOT NULL GROUP BY session_id, child_id, p`,
  `INSERT OR IGNORE INTO play_days (child_id, day) SELECT DISTINCT child_id, ${PLAY_DAY} FROM word_results`,
];

/** To put in the same batch as the answers, after them: ids, the ones just written. */
export function summarize(db, { child, session, playId, step, ids }) {
  const list = JSON.stringify(ids);
  const from = "FROM word_results WHERE id IN (SELECT value FROM json_each(?))";
  return [
    db.prepare(`INSERT INTO day_stats (${COLUMNS}) SELECT child_id, ${PLAY_DAY} AS d, ${KIND} AS k, ${COUNTS} ${from} GROUP BY child_id, d, k
      ON CONFLICT(child_id, day, kind) DO UPDATE SET n = n + excluded.n, ok = ok + excluded.ok, helped = helped + excluded.helped,
        hinted = hinted + excluded.hinted, first_try = first_try + excluded.first_try, skipped = skipped + excluded.skipped`).bind(list),
    db.prepare(`INSERT INTO plays (session_id, child_id, play_id, step) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 ${from})
      ON CONFLICT(session_id, child_id, play_id) DO UPDATE SET step = excluded.step WHERE excluded.step > step`).bind(session, child, playId || "", step || 0, list),
    db.prepare(`INSERT OR IGNORE INTO play_days (child_id, day) SELECT DISTINCT child_id, ${PLAY_DAY} ${from}`).bind(list),
  ];
}

/** How many times a mission (s) was played to the end. A path is finished at its last step, as it is set now. */
export const PLAYS = `(SELECT COUNT(*) FROM plays p WHERE p.session_id = s.id AND p.play_id <> ''
  AND (s.kind != 'path' OR p.step >= json_array_length(json_extract(s.config, '$.steps'))))`;

/** A child's totals per day, from oldest to newest. */
export async function dayStats(db, childId) {
  return (await db.prepare("SELECT day, kind, n, ok, helped FROM day_stats WHERE child_id = ? ORDER BY day").bind(childId).all()).results;
}
