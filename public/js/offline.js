/* Hors connexion, côté enfant.
 * - Avec internet, l'app garde sur l'appareil tout ce qu'il faut pour jouer (GET /api/kid/offline) : profil, missions,
 *   chaque étape des parcours, mission du jour, La Récré et une réserve de mots. Les voix enregistrées sont préchargées.
 * - Sans internet, les écrans de l'enfant lisent cette copie (kidGet).
 * - Ce que l'enfant envoie (résultats, ressenti, réglages, La Récré) passe par une file (kidSend) : envoyé tout de suite
 *   si le réseau répond, sinon gardé et renvoyé plus tard, avec depuis combien de temps il attend (played_ago).
 *   Chaque envoi a un identifiant (send_id) : le serveur ne le compte qu'une fois.
 * Pour l'adulte rien ne change : son tableau de bord reste en ligne. */
import { api, ApiError } from "./api.js";
import { speech } from "./audio.js";
import { t } from "./i18n.js";

const DB_NAME = "cartable-malin";
const STORE = "offline";
/** Temps d'attente d'une réponse avant de passer hors connexion (ms). */
const GET_TIMEOUT = 8000;
const SEND_TIMEOUT = 15000;

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));

// --- Stockage (IndexedDB, en mémoire si le navigateur le refuse) -------------
let dbPromise = null;
const memory = new Map();
function idb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }
  return dbPromise;
}
async function read(key) {
  const db = await idb();
  if (!db) return memory.get(key);
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(memory.get(key));
    } catch (_) { resolve(memory.get(key)); }
  });
}
async function write(key, value) {
  memory.set(key, value);
  const db = await idb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      if (value === undefined) tx.objectStore(STORE).delete(key); else tx.objectStore(STORE).put(value, key);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch (_) { resolve(); }
  });
}

/** Une seule opération à la fois sur la copie et la file (deux envois ne se croisent pas). */
let chain = Promise.resolve();
const locked = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

// --- État du réseau, pour le bandeau ------------------------------------------
let down = false;
const listeners = new Set();
function setDown(v) {
  if (down === v) return;
  down = v;
  listeners.forEach((fn) => { try { fn(down); } catch (_) { /* ignore */ } });
}
/** Vrai quand la dernière demande au serveur n'a pas eu de réponse. */
export const isOffline = () => down;
export function onOfflineChange(fn) { listeners.add(fn); }

// --- Enfant en cours ---------------------------------------------------------
let childId = null;
/**
 * L'enfant connecté sur l'appareil. Si ce n'est plus le même que celui de la copie, la copie est effacée :
 * les missions d'un enfant ne restent pas pour un autre.
 */
export async function setChild(id) {
  childId = id || null;
  if (!childId) return;
  const pack = await read("pack");
  if (pack && pack.child_id !== childId) await locked(clearAll);
}

/** Changements faits sur l'appareil depuis la dernière copie : étapes de parcours, missions finies, réglages, Récré. */
const emptyLocal = () => ({ steps: {}, played: {}, settings: null, apps: {} });
async function local() { return (await read("local")) || emptyLocal(); }
async function updateLocal(fn) { const l = await local(); fn(l); await write("local", l); }

// --- Lire : le serveur d'abord, la copie si le réseau ne répond pas ----------
/**
 * GET d'une route de l'enfant. Sans réseau, la réponse vient de la copie gardée sur l'appareil.
 * Une erreur du serveur (401, 404…) n'est pas masquée par la copie.
 */
export async function kidGet(url) {
  if (navigator.onLine !== false) {
    try {
      const res = await api.get(url, { timeout: GET_TIMEOUT });
      setDown(false);
      return res;
    } catch (err) {
      if (err.status !== 0) throw err;
    }
  }
  setDown(true);
  const res = await fromPack(url);
  if (res === undefined) throw new ApiError(0, t("Pas de connexion internet"));
  return res;
}

const pickRandom = (list, n) => list.map((w) => [Math.random(), w]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);

async function fromPack(url) {
  const pack = await read("pack");
  if (!pack || (childId && pack.child_id !== childId)) return undefined;
  const l = await local();
  const settings = l.settings ? { ...pack.me.settings, ...l.settings } : pack.me.settings;
  const u = new URL(url, location.origin);
  const parts = u.pathname.replace(/^\/api\/kid\//, "").split("/");
  if (parts[0] === "me" && parts.length === 1) return { ...pack.me, settings };
  if (parts[0] === "sessions" && parts.length === 1) {
    return pack.sessions.map((s) => {
      const out = { ...s, plays: (s.plays || 0) + (l.played[s.id] || 0) };
      const st = l.steps[s.id];
      if (s.path && st) out.path = { ...s.path, step: st.next };
      return out;
    });
  }
  if (parts[0] === "sessions" && parts.length === 2) {
    const p = pack.payloads[parts[1]];
    if (!p) return undefined;
    const asked = Number(u.searchParams.get("step")) | 0;
    let data = p.current;
    if (p.steps) {
      const st = l.steps[parts[1]];
      const n = asked || (st ? st.next : 0);
      if (n && p.steps[n]) {
        data = p.steps[n];
        // Étape suivante d'une partie commencée sur l'appareil : même partie que les étapes d'avant.
        if (!asked && st && n > 1 && st.play_id) data = { ...data, path: { ...data.path, play_id: st.play_id } };
      }
    }
    return data.child ? { ...data, child: { ...data.child, settings } } : data;
  }
  if (parts[0] === "apps" && parts.length === 1) return { off: pack.apps.off, progress: { ...pack.apps.progress, ...l.apps } };
  if (parts[0] === "apps" && parts[1] === "words") {
    const w = pack.app_words || { lang: "fr", words: [] };
    return { lang: w.lang, words: pickRandom(w.words, 10) };
  }
  return undefined;
}

// --- Envoyer : tout de suite, ou plus tard -----------------------------------
const responses = new Map();

/**
 * Envoi d'une route de l'enfant. Les envois passent dans l'ordre, l'un après l'autre.
 * Renvoie la réponse du serveur, ou fallback si l'envoi attend le retour du réseau.
 */
export async function kidSend(method, url, body = {}, fallback = { queued: true }) {
  const item = { id: newId(), method, url, body, at: Date.now(), child: childId, late: false };
  await locked(async () => {
    await keepLocally(item);
    const queue = (await read("queue")) || [];
    queue.push(item);
    await write("queue", queue);
  });
  await flush();
  if (responses.has(item.id)) {
    const res = responses.get(item.id);
    responses.delete(item.id);
    return res;
  }
  return fallback;
}

/** Ce qu'un envoi change pour l'enfant est gardé sur l'appareil tout de suite (réglages, jardin de La Récré). */
async function keepLocally(item) {
  const m = /^\/api\/kid\/apps\/([a-z][a-z0-9-]{1,31})$/.exec(item.url);
  if (item.url === "/api/kid/settings") await updateLocal((l) => { l.settings = { ...(l.settings || {}), ...item.body }; });
  else if (m && item.body.data !== undefined) await updateLocal((l) => { l.apps[m[1]] = item.body.data; });
}

/** Envoie ce qui attend dans la file. S'arrête au premier envoi sans réponse : la suite attend son tour. */
export function flush() { return locked(sendQueue); }

async function sendQueue() {
  let queue = (await read("queue")) || [];
  let sentLate = false;
  let held = 0; // réponses refusées pour aujourd'hui (limite du jour du compte), gardées en tête de file
  while (queue.length > held) {
    const item = queue[held];
    if (held && item.url.startsWith("/api/kid/sessions/")) { held++; continue; } // les parties partent dans l'ordre
    // Envoi d'un autre enfant (l'appareil a changé d'enfant sans « Sortir ») : il n'est jamais envoyé sous ce nom.
    if (item.child && childId && item.child !== childId) { queue.splice(held, 1); await write("queue", queue); continue; }
    if (navigator.onLine === false) { setDown(true); return markLate(queue); }
    const body = { ...item.body, send_id: item.id, played_ago: item.late ? Math.max(1, Date.now() - item.at) : 0 };
    try {
      const fn = { POST: api.post, PUT: api.put, PATCH: api.patch }[item.method];
      const res = await fn(item.url, body, { timeout: SEND_TIMEOUT });
      setDown(false);
      if (item.late) sentLate = true;
      else responses.set(item.id, res);
    } catch (err) {
      // Limite du jour : les parties attendent demain, mais les réglages et La Récré passent quand même.
      if (err.status === 429 && item.url.startsWith("/api/kid/sessions/")) {
        setDown(false);
        item.late = true; // noté tout de suite : la page peut être fermée avant la fin de la file
        await write("queue", queue);
        held++;
        continue;
      }
      // Pas de réponse, serveur en panne ou plus connecté : on garde l'envoi pour plus tard.
      if (err.status === 0 || err.status >= 500 || err.status === 401 || err.status === 429) {
        setDown(err.status === 0); // une erreur du serveur n'est pas une coupure d'internet
        return markLate(queue);
      }
      // Refusé pour de bon (mission supprimée entre-temps…) : on ne le renvoie pas.
    }
    queue.splice(held, 1);
    await write("queue", queue);
  }
  if (held) return markLate(queue);
  // Tout est parti : la copie est reprise du serveur, qui sait maintenant ce que l'enfant a fait.
  if (sentLate) await refreshNow();
}

async function markLate(queue) {
  queue.forEach((i) => { i.late = true; });
  await write("queue", queue);
}

/** Nombre d'envois qui attendent le réseau. */
export async function pending() { return ((await read("queue")) || []).length; }

// --- Copie des missions ------------------------------------------------------
/** Copie récente : pas besoin de la reprendre à chaque retour sur l'accueil (moins de lectures dans la base). */
const FRESH_FOR = 2 * 60 * 1000;

/**
 * Reprend la copie des missions depuis le serveur (après avoir envoyé ce qui attendait).
 * sessions : la liste que l'accueil vient de recevoir ; une mission ajoutée ou retirée fait reprendre la copie tout de suite.
 */
export function refresh(sessions = null) {
  return flush().then(() => locked(async () => {
    const pack = await read("pack");
    const same = pack && sessions && pack.sessions.map((s) => s.id).join() === sessions.map((s) => s.id).join();
    if (pack && (!sessions || same) && Math.abs(Date.now() - (pack.saved_at || 0)) < FRESH_FOR) return prefetchVoices(pack);
    await refreshNow();
  }));
}

async function refreshNow() {
  if (navigator.onLine === false) return;
  if ((await read("queue") || []).length) return; // la copie attendra que tout soit envoyé
  let pack;
  try { pack = await api.get("/api/kid/offline", { timeout: 20000 }); } catch (err) {
    if (err.status === 0) setDown(true);
    return;
  }
  setDown(false);
  if (childId && pack.child_id !== childId) return;
  pack.saved_at = Date.now(); // horloge de l'appareil (celle du serveur peut être différente)
  await write("pack", pack);
  await write("local", emptyLocal());
  keepStorage();
  prefetchVoices(pack);
}

/** Les voix enregistrées par l'adulte (mots et phrases) : chargées une fois, gardées par le service worker. */
async function prefetchVoices(pack) {
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return;
  const urls = new Set();
  const addWords = (words, base) => (words || []).forEach((w) => { if (w.has_audio && w.id && w.audio_v) urls.add(`${base}/${w.id}/audio?v=${w.audio_v}`); });
  for (const p of Object.values(pack.payloads || {})) {
    for (const d of [p.current, ...Object.values(p.steps || {})]) {
      if (!d) continue;
      if (d.read) for (const [key, v] of Object.entries(d.read.voices || {})) urls.add(`${d.read.voices_base}/${key}/audio?v=${v}`);
      (d.lists || []).forEach((list) => addWords(list.words, d.words_base || "/api/kid/words"));
    }
  }
  addWords(pack.app_words && pack.app_words.words, "/api/kid/words");
  for (const [key, v] of Object.entries((pack.me && pack.me.phrases) || {})) urls.add(`/api/kid/phrases/${key}/audio?v=${v}`);
  // Seulement celles qui manquent : le cache des voix a pu être vidé, ou mis à jour par une autre page.
  let kept = new Set();
  try { kept = new Set((await (await caches.open("cm-voices")).keys()).map((r) => new URL(r.url).pathname + new URL(r.url).search)); } catch (_) { /* pas de cache */ }
  speech.prefetch([...urls].filter((u) => !kept.has(u)));
}

/** Demande au navigateur de ne pas effacer la copie quand il manque de place. */
let askedPersist = false;
function keepStorage() {
  if (askedPersist) return;
  askedPersist = true;
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (_) { /* tant pis */ }
}

// --- Progrès fait sur l'appareil ---------------------------------------------
/**
 * Fin d'une étape de parcours ou d'une mission, notée sur l'appareil : sans réseau, l'accueil et la mission suivante
 * en tiennent compte. La prochaine copie prise au serveur remplace ces notes.
 */
export async function noteProgress(sessionId, { step = 0, total = 0, playId = null } = {}) {
  await locked(() => updateLocal((l) => {
    if (total && step < total) l.steps[sessionId] = { next: step + 1, play_id: playId };
    else {
      if (total) l.steps[sessionId] = { next: 1, play_id: null };
      l.played[sessionId] = (l.played[sessionId] || 0) + 1;
    }
  }));
}

// --- Sortie de l'enfant --------------------------------------------------------
async function clearAll() {
  await write("pack", undefined);
  await write("local", undefined);
  await write("queue", undefined);
}
/** Le compte dont l'appareil garde les missions d'un enfant, ou rien. */
export const copyOwner = async () => { const pack = await read("pack"); return (pack && pack.me && pack.me.owner) || null; };
/** L'accès de l'enfant a été retiré : ses missions s'effacent, ce qu'il a joué attend qu'il revienne. */
export function dropCopy() { return locked(async () => { await write("pack", undefined); await write("local", undefined); }); }
/** Efface la copie et la file (l'enfant sort : rien ne reste pour le suivant). */
export function clearOffline() { return locked(clearAll); }

// Le réseau revient : on envoie ce qui attendait.
window.addEventListener("online", () => { refresh(); });
