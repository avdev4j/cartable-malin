/* Groups the reads from the database: Cloudflare's free plan limits the number of calls to D1 per request (50),
   and a db.batch() only counts as one, however many reads it holds. */

/**
 * A database to use for answers that make many small reads (one per mission, per step…).
 * Reads started at the same time (Promise.all) go together, and a read already done is not done again.
 * Writes go at once, on their own.
 */
export function batched(db) {
  const seen = new Map();
  let queue = null;
  const flush = async () => {
    const list = queue;
    queue = null;
    try {
      const out = list.length === 1 ? [await list[0].stmt.all()] : await db.batch(list.map((q) => q.stmt));
      list.forEach((q, i) => q.resolve(out[i]));
    } catch (err) { list.forEach((q) => q.reject(err)); }
  };
  const load = (sql, args) => {
    const key = JSON.stringify([sql, args]);
    if (!seen.has(key)) {
      seen.set(key, new Promise((resolve, reject) => {
        if (!queue) { queue = []; setTimeout(flush, 0); }
        queue.push({ stmt: db.prepare(sql).bind(...args), resolve, reject });
      }));
    }
    return seen.get(key);
  };
  const statement = (sql, args) => ({
    bind: (...a) => statement(sql, a),
    // Copies: two missions can receive the same rows.
    all: async () => { const r = await load(sql, args); return { ...r, results: r.results.map((row) => ({ ...row })) }; },
    first: async () => { const [row] = (await load(sql, args)).results; return row ? { ...row } : null; },
    run: () => { seen.clear(); return db.prepare(sql).bind(...args).run(); },
  });
  return { prepare: (sql) => statement(sql, []) };
}
