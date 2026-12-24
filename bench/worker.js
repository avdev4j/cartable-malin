// Banc de mesure : compte les lignes lues/écrites par D1 pour chaque requête API (en-têtes x-rows-read / x-rows-written).
import app from "../src/index.js";
function wrapDb(db, acc) {
  const add = (meta) => { if (meta) { acc.r += meta.rows_read || 0; acc.w += meta.rows_written || 0; acc.q++; } };
  const wrapStmt = (st) => new Proxy(st, {
    get(t, k) {
      if (k === "bind") return (...a) => wrapStmt(t.bind(...a));
      if (k === "all" || k === "run") return async (...a) => { const r = await t[k](...a); add(r.meta); return r; };
      if (k === "first") return async (col) => { const r = await t.all(); add(r.meta); const row = r.results[0]; return row === undefined ? null : col ? row[col] : row; };
      if (k === "__raw") return t;
      const v = t[k]; return typeof v === "function" ? v.bind(t) : v;
    },
  });
  return new Proxy(db, {
    get(t, k) {
      if (k === "prepare") return (sql) => wrapStmt(t.prepare(sql));
      if (k === "batch") return async (stmts) => { const r = await t.batch(stmts.map((s) => s.__raw || s)); r.forEach((x) => add(x.meta)); acc.q -= Math.max(0, r.length - 1); return r; /* un batch = un seul appel */ };
      const v = t[k]; return typeof v === "function" ? v.bind(t) : v;
    },
  });
}
export default {
  async fetch(req, env, ctx) {
    const acc = { r: 0, w: 0, q: 0 };
    const res = await app.fetch(req, { ...env, DB: wrapDb(env.DB, acc) }, ctx);
    const out = new Response(res.body, res);
    out.headers.set("x-rows-read", acc.r); out.headers.set("x-rows-written", acc.w); out.headers.set("x-queries", acc.q);
    return out;
  },
};
