/* Lecture à voix haute des textes écrits pour l'enfant (consignes, encouragements, titres). */
import { speech } from "./audio.js";
import { el, plainText } from "./util.js";

/** Lit un texte (sans les emojis). */
export function sayText(text) {
  const t = plainText(text);
  if (t) speech.say(t);
}

/** Petit bouton haut-parleur qui lit le texte donné (ou renvoyé par la fonction). */
export function sayButton(text, label = "Écouter") {
  return el("button", {
    type: "button", className: "btn-say", "aria-label": label, textContent: "🔈",
    onclick: (e) => { e.stopPropagation(); sayText(typeof text === "function" ? text() : text); },
  });
}

/** Boutons écrits dans la page : <button class="btn-say" data-say="id-du-texte">. */
export function initSayButtons() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button[data-say]");
    if (!b) return;
    const ids = b.dataset.say.split(" ");
    sayText(ids.map((id) => document.getElementById(id)?.textContent || "").join(". "));
  });
}
