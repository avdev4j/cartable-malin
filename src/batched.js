/* Regroupe les lectures dans la base : l'offre gratuite de Cloudflare limite le nombre d'appels à D1 par requête (50),
   et un db.batch() ne compte que pour un, quel que soit le nombre de lectures qu'il contient. */

/**
 * Une base à utiliser pour les réponses qui font beaucoup de petites lectures (une par mission, par étape…).
 * Les lectures lancées en même temps (Promise.all) partent ensemble, et une lecture déjà faite n'est pas refaite.
 * Les écritures partent tout de suite, seules.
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
    // Des copies : deux missions peuvent recevoir les mêmes lignes.
    all: async () => { const r = await load(sql, args); return { ...r, results: r.results.map((row) => ({ ...row })) }; },
    first: async () => { const [row] = (await load(sql, args)).results; return row ? { ...row } : null; },
    run: () => { seen.clear(); return db.prepare(sql).bind(...args).run(); },
  });
  return { prepare: (sql) => statement(sql, []) };
}
