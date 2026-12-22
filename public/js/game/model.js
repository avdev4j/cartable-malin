/* Mot modèle : montré avant l'exercice (recomposer, lettres manquantes, bon mot parmi 3, syllabes). */
import { $, displayText } from "../util.js";
import { sayFirst } from "./feedback.js";
import { wordRow } from "./letters.js";
import { manualPace, play, round } from "./state.js";
import { showDemo } from "./tiles.js";

// --- Mot modèle : montré avant l'exercice (recomposer, lettres manquantes, bon mot parmi 3) ---
export let modelTimer = null;
export function showModel() {
  const box = $("model");
  if (round.isSyl) box.replaceChildren(...round.words.map((w) => wordRow(displayText(w.word.text), w.word, null, null, null)));
  else box.replaceChildren(wordRow(round.chars, round.word, null, null, null));
  $("model-wrap").classList.remove("hidden");
  $("game-area").classList.add("hidden");
  sayFirst();
  const current = round;
  clearTimeout(modelTimer);
  // Par défaut, le mot reste affiché jusqu'à ce que l'enfant touche « C'est bon ».
  // La mission peut fixer un temps ; en rythme « je passe moi-même », c'est toujours l'enfant qui décide.
  const secs = Number(play.model_time) || 0;
  if (secs > 0 && !manualPace()) modelTimer = setTimeout(() => { if (round === current) hideModel(); }, secs * 1000);
}
export function hideModel() {
  clearTimeout(modelTimer);
  $("model-wrap").classList.add("hidden");
  $("game-area").classList.remove("hidden");
  setTimeout(showDemo, 600);
}
