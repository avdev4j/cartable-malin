/* Service worker de Cartable Malin : l'app s'ouvre même avec un réseau capricieux.
 * - Fichiers de l'app : réseau d'abord (pour recevoir les mises à jour), copie locale si hors ligne.
 * - Enregistrements de voix (adresse versionnée ?v=), polices et icônes : copie locale d'abord.
 * - Le reste de l'API n'est jamais mis en cache ici : les missions gardées pour jouer sans internet sont dans
 *   IndexedDB (voir js/offline.js). */
const CACHE = "cm-v74"; // à changer à chaque mise en ligne : les appareils prennent alors la nouvelle version
const VOICES = "cm-voices"; // les voix enregistrées, gardées d'une version à l\'autre
const PRIVACY = "/confidentialite";
const SHELL = ["/", PRIVACY, "/privacy.js", "/style.css", "/js/main.js", "/js/api.js", "/js/util.js", "/js/audio.js", "/js/due.js", "/js/game.js", "/js/game/choose.js", "/js/game/comfort.js", "/js/game/feedback.js", "/js/game/letters.js", "/js/game/model.js", "/js/game/mult.js", "/js/game/order.js", "/js/game/pause.js", "/js/game/read.js", "/js/game/results.js", "/js/game/round.js", "/js/game/spell.js", "/js/game/state.js", "/js/game/syllables.js", "/js/game/tiles.js", "/js/game/write.js", "/js/graphemes.js",
  "/js/dashboard.js", "/js/dashboard/children.js", "/js/dashboard/draft-store.js", "/js/dashboard/mission-form.js", "/js/dashboard/mission-homophones.js", "/js/dashboard/mission-order.js", "/js/dashboard/mission-read.js", "/js/dashboard/sessions.js", "/js/dashboard/state.js", "/js/dashboard/stats.js", "/js/dashboard/word-entry.js", "/js/dashboard/words.js", "/js/reading.js", "/js/sentence.js", "/js/homophones.js", "/js/ocr.js", "/js/wordlists.js", "/js/account.js", "/js/zip.js", "/js/recordall.js", "/js/learning.js", "/js/summary.js", "/js/passkey.js", "/js/admin.js", "/js/changelog.js", "/js/say.js", "/js/i18n.js", "/js/i18n-en.js", "/js/recre.js", "/apps/registry.js", "/apps/jardin/app.js", "/apps/commun/moteur.js", "/apps/commun/course.js", "/apps/commun/course3d.js", "/apps/commun/vendor/three-0.188.0.min.js", "/apps/commun/fusee.js", "/apps/commun/sources.js", "/apps/course-mots/app.js", "/apps/course-calcul/app.js", "/apps/fusee-mots/app.js", "/apps/fusee-calcul/app.js", "/apps/commun/images.js", "/apps/commun/puzzle.js", "/apps/puzzle-mots/app.js", "/apps/puzzle-calcul/app.js", "/js/offline.js", "/js/vendor/qrcode.js", "/manifest.webmanifest", "/icons/icon-192.png",
  // Polices : toutes là dès l'installation, pour que l'enfant puisse en changer sans internet.
  "/fonts/andika-latin-400-normal.woff2", "/fonts/andika-latin-700-normal.woff2", "/fonts/fredoka-latin-500-normal.woff2", "/fonts/fredoka-latin-700-normal.woff2",
  "/fonts/lexend-latin-400-normal.woff2", "/fonts/lexend-latin-700-normal.woff2", "/fonts/opendyslexic-latin-400-normal.woff2", "/fonts/opendyslexic-latin-700-normal.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(moveOldVoices().catch(() => {}).then(() => caches.keys()).then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== VOICES).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/** Garde une voix, et enlève l'enregistrement qu'elle remplace (même adresse, autre numéro). */
async function keep(cache, url, res) {
  await cache.put(url, res);
  const path = new URL(url).pathname;
  for (const old of await cache.keys()) if (old.url !== url && new URL(old.url).pathname === path) await cache.delete(old);
}

/** Les voix gardées par une version d'avant, dans le cache de l'app, passent dans leur cache. */
async function moveOldVoices() {
  for (const name of await caches.keys()) {
    if (name === VOICES || name === CACHE) continue; // le cache tout neuf n'a pas de voix
    const from = await caches.open(name);
    for (const req of await from.keys()) {
      if (!/^\/api\/.*\/audio$/.test(new URL(req.url).pathname)) continue;
      const res = await from.match(req);
      if (res) await (await caches.open(VOICES)).put(req.url, res);
    }
  }
}

/**
 * Une voix enregistrée : gardée entière dans un cache à part, que l'app vide quand quelqu'un sort ou qu'un autre compte arrive.
 * Safari la demande par morceaux (Range) : on les découpe dans la copie, sinon elle ne se lirait pas sans internet.
 */
async function voice(req) {
  // Le cache est ouvert avant la demande : si l'app l'efface entre-temps, une réponse en retard part avec l'ancien.
  const cache = await caches.open(VOICES).catch(() => null);
  let res = cache && await cache.match(req.url).catch(() => null);
  if (!res) {
    res = await fetch(req.url, { credentials: "same-origin", cache: "no-store" }); // sans passer par le cache du navigateur
    if (res.status !== 200) return res;
    if (cache) await keep(cache, req.url, res.clone()).catch(() => {}); // appareil plein : la voix se lit quand même
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m || (!m[1] && !m[2])) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const headers = new Headers(res.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(buf.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Lecture de photos : gros fichiers, chargés seulement par le guide quand il scanne une page. Pas de copie locale.
  if (url.pathname.startsWith("/vendor/")) return;
  // Public documentation: read online only. Kept here, it would take the place of the app's page and fill the child's device with images.
  if (/^\/docs(\/|$)/.test(url.pathname)) return;
  if (url.pathname.startsWith("/api/")) {
    if (/\/audio$/.test(url.pathname) && url.searchParams.has("v")) {
      e.respondWith(voice(req));
    }
    return;
  }
  // Polices et icônes : leur nom ne change pas, la copie locale sert directement (moins d'attente sur un réseau lent).
  if (url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/icons/")) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.status === 200) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  // « no-cache » : on demande toujours au serveur si le fichier a changé, sans se fier au cache HTTP du navigateur
  // (Safari gardait parfois d'anciens modules après une mise en ligne). Une page (navigate) ne peut pas être recopiée.
  // Hors connexion, toutes les adresses de l'app ouvrent la même page ; la page de confidentialité a sa propre copie.
  const key = req.mode !== "navigate" ? req : /^\/confidentialite(\.html)?$/.test(url.pathname) ? PRIVACY : "/";
  const fresh = req.mode === "navigate" ? req : new Request(req, { cache: "no-cache" });
  e.respondWith(fetch(fresh).then((res) => {
    if (res.ok && res.status === 200 && res.type === "basic") {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(key, copy));
    }
    return res;
  }).catch(async () => (await caches.match(key)) || Response.error()));
});
