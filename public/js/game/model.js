/* Model word: shown before the exercise (build, missing letters, right word out of 3, syllables). */
import { $, displayText } from "../util.js";
import { sayFirst } from "./feedback.js";
import { wordRow } from "./letters.js";
import { manualPace, play, round } from "./state.js";
import { showDemo } from "./tiles.js";

// --- Model word: shown before the exercise (build, missing letters, right word out of 3) ---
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
  // By default, the word stays on the screen until the child taps « C'est bon ».
  // The mission can set a time; at the "I move on myself" pace, the child always decides.
  const secs = Number(play.model_time) || 0;
  if (secs > 0 && !manualPace()) modelTimer = setTimeout(() => { if (round === current) hideModel(); }, secs * 1000);
}
export function hideModel() {
  clearTimeout(modelTimer);
  $("model-wrap").classList.add("hidden");
  $("game-area").classList.remove("hidden");
  setTimeout(showDemo, 600);
}
