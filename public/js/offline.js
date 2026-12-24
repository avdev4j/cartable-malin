/* Offline, on the child's side.
 * - With internet, the app keeps on the device all that is needed to play (GET /api/kid/offline): profile, missions,
 *   each step of the paths, today's mission, Playtime and a supply of words. Recorded voices are preloaded.
 * - Without internet, the child's screens read this copy (kidGet).
 * - What the child sends (results, feelings, settings, Playtime) goes through a queue (kidSend): sent at once
 *   if the network answers, otherwise kept and sent again later, with how long it has been waiting (played_ago).
 *   Each item has an id (send_id): the server only counts it once.
 * Nothing changes for the adult: their dashboard stays online. */
import { api, ApiError } from "./api.js";
import { speech } from "./audio.js";
import { t } from "./i18n.js";

const DB_NAME = "cartable-malin";
const STORE = "offline";
/** How long to wait for an answer before going offline (ms). */
const GET_TIMEOUT = 8000;
const SEND_TIMEOUT = 15000;

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));

// --- Storage (IndexedDB, in memory if the browser refuses it) -------------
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

/** One operation at a time on the copy and the queue (two sendings never cross). */
let chain = Promise.resolve();
const locked = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

// --- State of the network, for the banner ------------------------------------------
let down = false;
const listeners = new Set();
function setDown(v) {
  if (down === v) return;
  down = v;
  listeners.forEach((fn) => { try { fn(down); } catch (_) { /* ignore */ } });
}
/** True when the last request to the server had no answer. */
export const isOffline = () => down;
export function onOfflineChange(fn) { listeners.add(fn); }

// --- Current child ---------------------------------------------------------
let childId = null;
/**
 * The child signed in on the device. If it is no longer the copy's child, the copy is deleted:
 * one child's missions don't stay for another.
 */
export async function setChild(id) {
  childId = id || null;
  if (!childId) return;
  const pack = await read("pack");
  if (pack && pack.child_id !== childId) await locked(clearAll);
}

/** Changes made on the device since the last copy: path steps, finished missions, settings, Playtime. */
const emptyLocal = () => ({ steps: {}, played: {}, settings: null, apps: {} });
async function local() { return (await read("local")) || emptyLocal(); }
async function updateLocal(fn) { const l = await local(); fn(l); await write("local", l); }

// --- Reading: the server first, the copy if the network does not answer ----------
/**
 * GET of a child route. Without a network, the answer comes from the copy kept on the device.
 * A server error (401, 404…) is not hidden by the copy.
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
        // Next step of a game started on the device: same game as the steps before.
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

// --- Sending: at once, or later -----------------------------------
const responses = new Map();

/**
 * Sending to a child route. Items go in order, one after the other.
 * Returns the server's answer, or fallback if the item is waiting for the network to come back.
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

/** What an item changes for the child is kept on the device at once (settings, Playtime garden). */
async function keepLocally(item) {
  const m = /^\/api\/kid\/apps\/([a-z][a-z0-9-]{1,31})$/.exec(item.url);
  if (item.url === "/api/kid/settings") await updateLocal((l) => { l.settings = { ...(l.settings || {}), ...item.body }; });
  else if (m && item.body.data !== undefined) await updateLocal((l) => { l.apps[m[1]] = item.body.data; });
}

/** Sends what is waiting in the queue. Stops at the first item with no answer: the rest waits its turn. */
export function flush() { return locked(sendQueue); }

async function sendQueue() {
  let queue = (await read("queue")) || [];
  let sentLate = false;
  let held = 0; // answers refused for today (the account's daily limit), kept at the head of the queue
  while (queue.length > held) {
    const item = queue[held];
    if (held && item.url.startsWith("/api/kid/sessions/")) { held++; continue; } // games go out in order
    // Item from another child (the device changed child without signing out): it is never sent under this name.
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
      // Daily limit: games wait for tomorrow, but settings and Playtime still go through.
      if (err.status === 429 && item.url.startsWith("/api/kid/sessions/")) {
        setDown(false);
        item.late = true; // noted at once: the page may be closed before the end of the queue
        await write("queue", queue);
        held++;
        continue;
      }
      // No answer, server down or signed out: we keep the item for later.
      if (err.status === 0 || err.status >= 500 || err.status === 401 || err.status === 429) {
        setDown(err.status === 0); // a server error is not an internet outage
        return markLate(queue);
      }
      // Refused for good (mission deleted in the meantime…): we don't send it again.
    }
    queue.splice(held, 1);
    await write("queue", queue);
  }
  if (held) return markLate(queue);
  // Everything has gone: the copy is taken again from the server, which now knows what the child did.
  if (sentLate) await refreshNow();
}

async function markLate(queue) {
  queue.forEach((i) => { i.late = true; });
  await write("queue", queue);
}

/** Number of items waiting for the network. */
export async function pending() { return ((await read("queue")) || []).length; }

// --- Copy of the missions ------------------------------------------------------
/** Recent copy: no need to take it again each time the home screen comes back (fewer reads in the database). */
const FRESH_FOR = 2 * 60 * 1000;

/**
 * Takes the copy of the missions from the server again (after sending what was waiting).
 * sessions: the list the home screen has just received; a mission added or removed renews the copy at once.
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
  if ((await read("queue") || []).length) return; // the copy will wait until everything is sent
  let pack;
  try { pack = await api.get("/api/kid/offline", { timeout: 20000 }); } catch (err) {
    if (err.status === 0) setDown(true);
    return;
  }
  setDown(false);
  if (childId && pack.child_id !== childId) return;
  pack.saved_at = Date.now(); // the device's clock (the server's may be different)
  await write("pack", pack);
  await write("local", emptyLocal());
  keepStorage();
  prefetchVoices(pack);
}

/** The voices recorded by the adult (words and phrases): loaded once, kept by the service worker. */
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
  // Only the missing ones: the voice cache may have been emptied, or updated by another page.
  let kept = new Set();
  try { kept = new Set((await (await caches.open("cm-voices")).keys()).map((r) => new URL(r.url).pathname + new URL(r.url).search)); } catch (_) { /* no cache */ }
  speech.prefetch([...urls].filter((u) => !kept.has(u)));
}

/** Asks the browser not to delete the copy when space runs short. */
let askedPersist = false;
function keepStorage() {
  if (askedPersist) return;
  askedPersist = true;
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (_) { /* never mind */ }
}

// --- Progress made on the device ---------------------------------------------
/**
 * End of a path step or a mission, noted on the device: without a network, the home screen and the next mission
 * take it into account. The next copy taken from the server replaces these notes.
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

// --- The child signs out --------------------------------------------------------
async function clearAll() {
  await write("pack", undefined);
  await write("local", undefined);
  await write("queue", undefined);
}
/** The account whose child missions the device keeps, or nothing. */
export const copyOwner = async () => { const pack = await read("pack"); return (pack && pack.me && pack.me.owner) || null; };
/** The child's access was removed: their missions are deleted, what they played waits for them to come back. */
export function dropCopy() { return locked(async () => { await write("pack", undefined); await write("local", undefined); }); }
/** Deletes the copy and the queue (the child signs out: nothing stays for the next one). */
export function clearOffline() { return locked(clearAll); }

// The network is back: we send what was waiting.
window.addEventListener("online", () => { refresh(); });
