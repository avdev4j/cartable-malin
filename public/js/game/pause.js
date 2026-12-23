/* Pause : la série ou la page en cours est gardée sur l'appareil pour la reprendre plus tard. */
import { play, run } from "./state.js";

// --- Pause : la série en cours est gardée sur l'appareil pour la reprendre plus tard ---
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
      // Les calculs et les homophones sont tirés au hasard à chaque ouverture : on garde ceux de cette partie.
      drawn: play.kind === "mult" || play.kind === "homophones" ? run.list.words : undefined, ways: play.kind === "mult" ? play.mult_steps.join() : undefined }));
  } catch (_) { /* stockage plein : tant pis */ }
}
/** Lecture : la page quittée et les mots écoutés. Enregistré à chaque page, pour le cas où l'app est fermée d'un coup. */
export function saveReadPause() {
  const r = play.read;
  if (!r.shown) return;
  if (!r.page) return clearPause();
  try {
    localStorage.setItem(pauseKey(), JSON.stringify({ at: Date.now(), playId: play.playId, page: r.page, pages: r.pages.length, chars: r.text.length, heard: [...r.heard] }));
  } catch (_) { /* stockage plein : tant pis */ }
}
/** Homophones : les groupes gardés sont encore dans la mission (une série ne les a pas forcément tous). */
const sameGroups = (drawn) => { const now = new Set(play.lists.flatMap((l) => l.words.map((w) => w.tip))); return drawn.every((w) => now.has(w.tip)); };
export function loadPause() {
  try {
    const p = JSON.parse(localStorage.getItem(pauseKey()) || "null");
    if (!p || Date.now() - p.at > 7 * 86400000) return null;
    if (play.kind === "read") {
      // Si le guide a changé le texte ou son découpage, la page gardée ne veut plus rien dire.
      const r = play.read;
      return p.page > 0 && p.page < r.pages.length && p.pages === r.pages.length && p.chars === r.text.length ? p : null;
    }
    const list = play.lists[p.listIndex];
    if (!list) return null;
    // Le guide a changé la mission depuis (nombre de calculs, façons de jouer, trou) : la partie gardée ne lui correspond plus.
    if (p.drawn && (p.drawn.length !== list.words.length || (play.kind === "homophones" ? !sameGroups(p.drawn) : p.ways !== play.mult_steps.join() || p.drawn.some((w) => !!w.hole) !== list.words.some((w) => !!w.hole)))) return null;
    const byId = new Map((p.drawn || list.words).map((w) => [w.id, w]));
    const results = p.results.map((r) => ({ ...r, word: byId.get(r.word) }));
    if (!results.length || results.some((r) => !r.word) || results.length >= list.words.length) return null;
    return { ...p, results };
  } catch (_) { return null; }
}
export function clearPause() { try { localStorage.removeItem(pauseKey()); } catch (_) { /* ignore */ } }
