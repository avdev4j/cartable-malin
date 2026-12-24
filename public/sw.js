/* Cartable Malin's service worker: the app opens even on an unreliable network.
 * - App files: network first (to get updates), local copy when offline.
 * - Voice recordings (versioned address ?v=), fonts and icons: local copy first.
 * - The rest of the API is never cached here: the missions kept to play without internet are in
 *   IndexedDB (see js/offline.js). */
const CACHE = "cm-v78"; // change it with every release: devices then take the new version
const VOICES = "cm-voices"; // recorded voices, kept from one version to the next
const PRIVACY = "/privacy";
const SHELL = ["/", PRIVACY, "/privacy.js", "/style.css", "/js/main.js", "/js/api.js", "/js/util.js", "/js/audio.js", "/js/due.js", "/js/game.js", "/js/game/choose.js", "/js/game/comfort.js", "/js/game/feedback.js", "/js/game/letters.js", "/js/game/model.js", "/js/game/mult.js", "/js/game/order.js", "/js/game/pause.js", "/js/game/read.js", "/js/game/results.js", "/js/game/round.js", "/js/game/spell.js", "/js/game/state.js", "/js/game/syllables.js", "/js/game/tiles.js", "/js/game/write.js", "/js/graphemes.js",
  "/js/dashboard.js", "/js/dashboard/children.js", "/js/dashboard/draft-store.js", "/js/dashboard/mission-form.js", "/js/dashboard/mission-homophones.js", "/js/dashboard/mission-order.js", "/js/dashboard/mission-read.js", "/js/dashboard/sessions.js", "/js/dashboard/state.js", "/js/dashboard/stats.js", "/js/dashboard/word-entry.js", "/js/dashboard/words.js", "/js/reading.js", "/js/sentence.js", "/js/homophones.js", "/js/ocr.js", "/js/wordlists.js", "/js/account.js", "/js/zip.js", "/js/recordall.js", "/js/learning.js", "/js/summary.js", "/js/passkey.js", "/js/admin.js", "/js/changelog.js", "/js/say.js", "/js/i18n.js", "/js/i18n-en.js", "/js/playtime.js", "/apps/registry.js", "/apps/jardin/app.js", "/apps/shared/engine.js", "/apps/shared/road.js", "/apps/shared/road3d.js", "/apps/shared/vendor/three-0.188.0.min.js", "/apps/shared/rocket.js", "/apps/shared/sources.js", "/apps/course-mots/app.js", "/apps/course-calcul/app.js", "/apps/fusee-mots/app.js", "/apps/fusee-calcul/app.js", "/apps/shared/images.js", "/apps/shared/puzzle.js", "/apps/puzzle-mots/app.js", "/apps/puzzle-calcul/app.js", "/js/offline.js", "/js/vendor/qrcode.js", "/manifest.webmanifest", "/icons/icon-192.png",
  // Fonts: all there from the installation, so that the child can change them without internet.
  "/fonts/andika-latin-400-normal.woff2", "/fonts/andika-latin-700-normal.woff2", "/fonts/fredoka-latin-500-normal.woff2", "/fonts/fredoka-latin-700-normal.woff2",
  "/fonts/lexend-latin-400-normal.woff2", "/fonts/lexend-latin-700-normal.woff2", "/fonts/opendyslexic-latin-400-normal.woff2", "/fonts/opendyslexic-latin-700-normal.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(moveOldVoices().catch(() => {}).then(() => caches.keys()).then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== VOICES).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/** Keeps a voice, and removes the recording it replaces (same address, another number). */
async function keep(cache, url, res) {
  await cache.put(url, res);
  const path = new URL(url).pathname;
  for (const old of await cache.keys()) if (old.url !== url && new URL(old.url).pathname === path) await cache.delete(old);
}

/** The voices kept by an earlier version, in the app's cache, move to their own cache. */
async function moveOldVoices() {
  for (const name of await caches.keys()) {
    if (name === VOICES || name === CACHE) continue; // the brand new cache has no voices
    const from = await caches.open(name);
    for (const req of await from.keys()) {
      if (!/^\/api\/.*\/audio$/.test(new URL(req.url).pathname)) continue;
      const res = await from.match(req);
      if (res) await (await caches.open(VOICES)).put(req.url, res);
    }
  }
}

/**
 * A recorded voice: kept whole in a separate cache, which the app empties when someone signs out or another account arrives.
 * Safari asks for it in pieces (Range): we cut them out of the copy, otherwise it would not play without internet.
 */
async function voice(req) {
  // The cache is opened before the request: if the app deletes it in the meantime, a late answer goes away with the old one.
  const cache = await caches.open(VOICES).catch(() => null);
  let res = cache && await cache.match(req.url).catch(() => null);
  if (!res) {
    res = await fetch(req.url, { credentials: "same-origin", cache: "no-store" }); // without going through the browser's cache
    if (res.status !== 200) return res;
    if (cache) await keep(cache, req.url, res.clone()).catch(() => {}); // device full: the voice still plays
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
  // Reading photos: large files, only loaded by the guide when they scan a page. No local copy.
  if (url.pathname.startsWith("/vendor/")) return;
  // Public documentation: read online only. Kept here, it would take the place of the app's page and fill the child's device with images.
  if (/^\/docs(\/|$)/.test(url.pathname)) return;
  if (url.pathname.startsWith("/api/")) {
    if (/\/audio$/.test(url.pathname) && url.searchParams.has("v")) {
      e.respondWith(voice(req));
    }
    return;
  }
  // Fonts and icons: their name does not change, the local copy is used directly (less waiting on a slow network).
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
  // "no-cache": we always ask the server whether the file has changed, without trusting the browser's HTTP cache
  // (Safari sometimes kept old modules after a release). A page (navigate) can't be copied.
  // Offline, all the app's addresses open the same page; the privacy page (and its old address) has its own copy.
  const key = req.mode !== "navigate" ? req : /^\/(privacy|confidentialite)(\.html)?$/.test(url.pathname) ? PRIVACY : "/";
  const fresh = req.mode === "navigate" ? req : new Request(req, { cache: "no-cache" });
  e.respondWith(fetch(fresh).then((res) => {
    if (res.ok && res.status === 200 && res.type === "basic") {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(key, copy));
    }
    return res;
  }).catch(async () => (await caches.match(key)) || Response.error()));
});
