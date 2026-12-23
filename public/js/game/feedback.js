/* Encouragements, consignes lues et messages sous l'exercice. */
import { confetti } from "../audio.js";
import { t } from "../i18n.js";
import { sayText } from "../say.js";
import { $ } from "../util.js";
import { sayWord } from "./round.js";
import { calm, INSTRUCTIONS, play } from "./state.js";

export function celebrate(n) {
  if (calm()) return;
  cheerMascot();
  confetti(n);
}
export function readFeedback(text, key) {
  if (play && play.settings.read_aloud) sayText(text, key);
}
/** Premier mot : la consigne est lue avant le mot (si « lire à voix haute »). word : lire aussi le mot. */
export function sayFirst(word = true) {
  if (!play) return; // l'enfant a quitté la mission entre-temps
  if (play.settings.read_aloud && !play.saidInstr.has(play.instrKey)) {
    play.saidInstr.add(play.instrKey);
    sayText(INSTRUCTIONS[play.instrKey.replace("instr_", "")], play.instrKey, () => word && setTimeout(sayWord, 200));
  } else if (word) sayWord();
}

// --- Validation ------------------------------------------------------------
export function setFeedback(text, kind) {
  const f = $("feedback");
  f.textContent = text;
  f.className = "feedback" + (kind ? " " + kind : "");
}
const CHEERS = ["Bravo !", "Super !", "Génial !", "Bien joué !", "Trop fort !", "Excellent !", "Tu y es arrivé !", "Champion !"];
export const cheer = () => t(CHEERS[Math.floor(Math.random() * CHEERS.length)]) + " " + ["🎉", "🌟", "✨", "💪", "🚀"][Math.floor(Math.random() * 5)];
function cheerMascot() {
  const m = $("cheer");
  m.textContent = ["🦉", "🐸", "🦄", "🐼", "🦊", "🐙"][Math.floor(Math.random() * 6)];
  m.classList.remove("show");
  void m.offsetWidth;
  m.classList.add("show");
}
