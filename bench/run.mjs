// Lancer : npx wrangler dev -c bench/wrangler.jsonc --port 8799 --persist-to bench/state, puis node bench/run.mjs 20
// Scénario : N guides de fond, puis un guide qui fait un parcours type. Affiche lignes lues/écrites par appel.
const B = "http://localhost:8799";
const jar = {};
async function call(who, method, path, body) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": "10.0." + Math.floor(Math.random()*250) + "." + Math.floor(Math.random()*250) };
  if (jar[who]) headers.Cookie = jar[who];
  const res = await fetch(B + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get("set-cookie"); if (sc) jar[who] = sc.split(";")[0];
  const data = await res.json().catch(() => null);
  return { status: res.status, data, r: +res.headers.get("x-rows-read"), w: +res.headers.get("x-rows-written"), q: +res.headers.get("x-queries") };
}
const rows = [];
const log = (label, x) => { rows.push([label, x.status, x.r, x.w, x.q]); return x; };
const BG = Number(process.argv[2] || 20);
for (let g = 0; g < BG; g++) {
  const who = "bg" + g;
  await call(who, "POST", "/api/auth/signup", { email: `bg${g}-${Date.now()}@ex.com`, password: "motdepasse1" });
  const c = await call(who, "POST", "/api/children", { name: "Kid" + g });
  const ws = (await call(who, "GET", "/api/words")).data;
  for (let k = 0; k < 5; k++) await call(who, "POST", "/api/sessions", { child_id: c.data.id, word_ids: ws.slice(k*10, k*10+10).map(w => w.id), name: "M" + k });
  await call(who, "POST", `/api/children/${c.data.id}/access`, {});
}
const me = "main";
log("signup (seed catalogue)", await call(me, "POST", "/api/auth/signup", { email: `main-${Date.now()}@ex.com`, password: "motdepasse1" }));
log("GET /api/me", await call(me, "GET", "/api/me"));
const child = log("POST /api/children", await call(me, "POST", "/api/children", { name: "Léo" })).data;
log("GET /api/children", await call(me, "GET", "/api/children"));
const words = log("GET /api/words", await call(me, "GET", "/api/words")).data;
let sid;
for (let k = 0; k < 5; k++) sid = log("POST /api/sessions", await call(me, "POST", "/api/sessions", { child_id: child.id, word_ids: words.slice(k*10, k*10+10).map(w => w.id), name: "M" + k })).data.id;
log("GET /api/sessions", await call(me, "GET", "/api/sessions"));
log("GET /api/sessions/:id", await call(me, "GET", "/api/sessions/" + sid));
const res = words.slice(40, 50).map((w, i) => ({ word_id: w.id, success: i % 3 !== 0, attempts: 1 + (i % 2), answer: "X" }));
log("POST results (10 mots)", await call(me, "POST", `/api/sessions/${sid}/results`, { list_id: "part-1", play_id: "p1", words: res }));
log("POST eval", await call(me, "POST", `/api/sessions/${sid}/eval`, { level: 4, play_id: "p1" }));
log("GET stats", await call(me, "GET", `/api/children/${child.id}/stats`));
log("GET history", await call(me, "GET", `/api/children/${child.id}/history`));
log("POST words (nouveau)", await call(me, "POST", "/api/words", { text: "zèbrouille" }));
log("PATCH word tags", await call(me, "PATCH", "/api/words/" + words[0].id, { tags: ["test"] }));
log("DELETE word", await call(me, "DELETE", "/api/words/" + words[45].id));
const code = log("POST access", await call(me, "POST", `/api/children/${child.id}/access`, {})).data.access_code;
log("kid login", await call("kid", "POST", "/api/kid/login", { code }));
log("kid me", await call("kid", "GET", "/api/kid/me"));
log("kid sessions", await call("kid", "GET", "/api/kid/sessions"));
log("kid session", await call("kid", "GET", "/api/kid/sessions/" + sid));
log("kid daily", await call("kid", "GET", "/api/kid/sessions/daily"));
log("login", await call("main2", "POST", "/api/auth/login", { email: "nobody@ex.com", password: "motdepasse1" }));
console.log("appel | statut | lignes lues | lignes écrites | requêtes D1");
for (const r of rows) console.log(r.join(" | "));
