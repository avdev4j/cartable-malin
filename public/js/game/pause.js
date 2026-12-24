/* Pause: the current set or page is kept on the device to resume it later. */
import { play, run } from "./state.js";

// --- Pause: the current set is kept on the device to resume it later ---
const pauseKey = () => `cm-pause-${play.id}` + (play.path ? `-e${play.path.step}` : "");
export function savePause() {
  if (play && play.kind === "read") return saveReadPause();
  if (!play || !run || !run.firstRun || !run.results.length || run.index >= run.words.length) {
    if (play && run && run.index >= run.words.length) localStorage.removeItem(pauseKey());
    return;
  }
  const results = run.results.map((r) => ({ ...r, word: r.word.id }));
  try {
    localStorage.setItem(pauseKey(), JSON.stringify({ at: Date.now(), listIndex: play.listIndex, playId: play.playId, results,
      // Sums and homophones are drawn at random each time the mission opens: we keep those of this game.
      drawn: play.kind === "mult" || play.kind === "homophones" ? run.list.words : undefined, ways: play.kind === "mult" ? play.mult_steps.join() : undefined }));
  } catch (_) { /* storage full: never mind */ }
}
/** Reading: the page left and the words listened to. Saved on every page, in case the app is closed all of a sudden. */
export function saveReadPause() {
  const r = play.read;
  if (!r.shown) return;
  if (!r.page) return clearPause();
  try {
    localStorage.setItem(pauseKey(), JSON.stringify({ at: Date.now(), playId: play.playId, page: r.page, pages: r.pages.length, chars: r.text.length, heard: [...r.heard] }));
  } catch (_) { /* storage full: never mind */ }
}
/** Homophones: the kept groups are still in the mission (a set does not necessarily have them all). */
const sameGroups = (drawn) => { const now = new Set(play.lists.flatMap((l) => l.words.map((w) => w.tip))); return drawn.every((w) => now.has(w.tip)); };
export function loadPause() {
  try {
    const p = JSON.parse(localStorage.getItem(pauseKey()) || "null");
    if (!p || Date.now() - p.at > 7 * 86400000) return null;
    if (play.kind === "read") {
      // If the guide changed the text or how it is split, the kept page no longer means anything.
      const r = play.read;
      return p.page > 0 && p.page < r.pages.length && p.pages === r.pages.length && p.chars === r.text.length ? p : null;
    }
    const list = play.lists[p.listIndex];
    if (!list) return null;
    // The guide has changed the mission since (number of sums, ways to play, gap): the kept game no longer matches it.
    if (p.drawn && (p.drawn.length !== list.words.length || (play.kind === "homophones" ? !sameGroups(p.drawn) : p.ways !== play.mult_steps.join() || p.drawn.some((w) => !!w.hole) !== list.words.some((w) => !!w.hole)))) return null;
    const byId = new Map((p.drawn || list.words).map((w) => [w.id, w]));
    const results = p.results.map((r) => ({ ...r, word: byId.get(r.word) }));
    if (!results.length || results.some((r) => !r.word) || results.length >= list.words.length) return null;
    return { ...p, results };
  } catch (_) { return null; }
}
export function clearPause() { try { localStorage.removeItem(pauseKey()); } catch (_) { /* ignore */ } }
