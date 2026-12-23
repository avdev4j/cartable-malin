/* Résumés des réponses, écrits avec chaque partie : les écrans lisent quelques lignes au lieu de tout l'historique.
 * - day_stats : par enfant, par jour et par type d'exercice, combien de réponses et combien de justes.
 * - plays : une ligne par partie, pour compter les parties d'une mission.
 * - play_days : les jours joués (l'album d'autocollants) ; ils restent quand le guide remet les stats à zéro. */

/** Le jour d'une réponse (heure de Paris, à peu près), en SQL et en JavaScript. */
export const PLAY_DAY = "date((created_at + 3600000) / 1000, 'unixepoch')";
export const playDay = (t) => new Date(t + 3600000).toISOString().slice(0, 10);

/** Types d'exercice dans day_stats. */
export const WORDS = 0, SUMS = 1, PHRASES = 2, HOMOPHONES = 3, READING = 4;
const KIND = `CASE WHEN word_id = 'read' THEN ${READING} WHEN word_id LIKE 'mult:%' OR word_id LIKE 'calc:%' THEN ${SUMS}
  WHEN word_id LIKE 'phrase:h-%' THEN ${HOMOPHONES} WHEN word_id LIKE 'phrase:%' THEN ${PHRASES} ELSE ${WORDS} END`;
// helped : juste avec l'ampoule. hinted : ampoule utilisée. first_try : juste du premier coup, sans ampoule.
const COUNTS = `COUNT(*), SUM(success), SUM(success = 1 AND hints > 0), SUM(hints > 0),
  SUM(success = 1 AND attempts = 1 AND hints = 0 AND skipped = 0), SUM(skipped)`;
const COLUMNS = "child_id, day, kind, n, ok, helped, hinted, first_try, skipped";

export const TABLES = [
  `CREATE TABLE IF NOT EXISTS day_stats (child_id TEXT NOT NULL, day TEXT NOT NULL, kind INTEGER NOT NULL, n INTEGER NOT NULL, ok INTEGER NOT NULL,
    helped INTEGER NOT NULL, hinted INTEGER NOT NULL, first_try INTEGER NOT NULL, skipped INTEGER NOT NULL,
    PRIMARY KEY (child_id, day, kind)) WITHOUT ROWID`,
  // done : partie allée au bout (dernière étape d'un parcours). play_id vide : très anciennes réponses, sans numéro de partie.
  `CREATE TABLE IF NOT EXISTS plays (session_id TEXT NOT NULL, child_id TEXT NOT NULL, play_id TEXT NOT NULL, done INTEGER NOT NULL,
    PRIMARY KEY (session_id, child_id, play_id)) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS plays_child ON plays(child_id, session_id)",
];

/** Reprise de l'historique, à la mise à jour de la base. Tout est recalculé : la relancer donne le même résultat. */
export const BACKFILL = [
  `INSERT OR REPLACE INTO day_stats (${COLUMNS}) SELECT child_id, ${PLAY_DAY} AS d, ${KIND} AS k, ${COUNTS} FROM word_results GROUP BY child_id, d, k`,
  `INSERT OR REPLACE INTO plays (session_id, child_id, play_id, done)
    SELECT r.session_id, r.child_id, COALESCE(r.play_id, '') AS p,
      MAX(r.play_id IS NOT NULL AND (s.kind IS NULL OR s.kind != 'path' OR r.step = json_array_length(json_extract(s.config, '$.steps'))))
    FROM word_results r LEFT JOIN sessions s ON s.id = r.session_id WHERE r.session_id IS NOT NULL GROUP BY r.session_id, r.child_id, p`,
  `INSERT OR IGNORE INTO play_days (child_id, day) SELECT DISTINCT child_id, ${PLAY_DAY} FROM word_results`,
];

/** À mettre dans le même envoi que les réponses, après elles : ids, celles qui viennent d'être écrites. */
export function summarize(db, { child, session, playId, done, ids }) {
  const list = JSON.stringify(ids);
  const from = "FROM word_results WHERE id IN (SELECT value FROM json_each(?))";
  return [
    db.prepare(`INSERT INTO day_stats (${COLUMNS}) SELECT child_id, ${PLAY_DAY} AS d, ${KIND} AS k, ${COUNTS} ${from} GROUP BY child_id, d, k
      ON CONFLICT(child_id, day, kind) DO UPDATE SET n = n + excluded.n, ok = ok + excluded.ok, helped = helped + excluded.helped,
        hinted = hinted + excluded.hinted, first_try = first_try + excluded.first_try, skipped = skipped + excluded.skipped`).bind(list),
    db.prepare(`INSERT INTO plays (session_id, child_id, play_id, done) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 ${from})
      ON CONFLICT(session_id, child_id, play_id) DO UPDATE SET done = 1 WHERE excluded.done > done`).bind(session, child, playId || "", done && playId ? 1 : 0, list),
    db.prepare(`INSERT OR IGNORE INTO play_days (child_id, day) SELECT DISTINCT child_id, ${PLAY_DAY} ${from}`).bind(list),
  ];
}

/** Combien de fois une mission (s.id) a été jouée jusqu'au bout. */
export const PLAYS = "(SELECT COUNT(*) FROM plays p WHERE p.session_id = s.id AND p.done = 1)";

/** Les totaux par jour d'un enfant, du plus ancien au plus récent. */
export async function dayStats(db, childId) {
  return (await db.prepare("SELECT day, kind, n, ok, helped FROM day_stats WHERE child_id = ? ORDER BY day").bind(childId).all()).results;
}
