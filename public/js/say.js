/* Lecture à voix haute des textes écrits pour l'enfant (consignes, encouragements, titres).
 * Les phrases fixes peuvent être enregistrées par le guide : elles sont alors jouées comme des fichiers
 * audio, ce qui marche aussi quand l'iPhone est en mode silencieux (la voix du navigateur, elle, y est coupée). */
import { speech } from "./audio.js";
import { el, plainText } from "./util.js";
import { t, getLang } from "./i18n.js";

/** Phrases fixes que le guide peut enregistrer avec sa voix (clés identiques côté serveur).
 * Le texte est en français ; en anglais, t(text) donne la phrase et la clé prend « _en » (voir phraseKey). */
export const PHRASES = [
  { key: "instr_spell", text: "Écoute le mot, puis range les lettres dans les cases." },
  { key: "instr_missing", text: "Écoute le mot, puis mets les lettres qui manquent." },
  { key: "instr_choose", text: "Écoute le mot, puis touche celui qui est bien écrit." },
  { key: "instr_syllables", text: "Écoute les mots, puis range les syllabes dans les cases." },
  { key: "instr_write", text: "Écoute le mot, puis écris-le avec le clavier." },
  { key: "instr_order", text: "Range les mots pour faire une phrase." },
  { key: "instr_homophones", text: "Lis la phrase, puis touche le mot qui manque." },
  { key: "instr_mult", text: "Trouve le résultat du calcul." },
  { key: "instr_mult_type", text: "Écris le résultat du calcul avec les chiffres." },
  { key: "instr_hole", text: "Trouve le nombre qui manque." },
  { key: "instr_hole_type", text: "Écris le nombre qui manque avec les chiffres." },
  { key: "instr_mult_fill", text: "Remplis le premier groupe, puis copie-le autant de fois qu'il faut." },
  { key: "bravo", text: "Bravo !" },
  { key: "almost", text: "Presque ! Change les lettres marquées." },
  { key: "try_other", text: "Pas tout à fait ! Essaie une autre réponse." },
  { key: "hint_wait", text: "Pose d'abord une lettre toi-même. Ensuite, l'ampoule pourra t'aider." },
  { key: "end", text: "Mission terminée, tu as tout fait ! C'était comment ?" },
  { key: "choose_mission", text: "Choisis une mission." },
  { key: "feel_1", text: "C'était très dur." },
  { key: "feel_2", text: "C'était un peu dur." },
  { key: "feel_3", text: "Ça allait." },
  { key: "feel_4", text: "C'était facile." },
  { key: "feel_5", text: "C'était super facile." },
];

let recorded = {}; // clé -> version de l'enregistrement
let base = "/api/phrases";
/** Enregistrements disponibles (de GET /api/phrases, /api/kid/me ou d'une mission). */
export function setPhrases(map, phrasesBase) {
  recorded = map || {};
  if (phrasesBase) base = phrasesBase;
}
/** Clé de l'enregistrement dans la langue de l'interface : « bravo » en français, « bravo_en » en anglais. */
export const phraseKey = (key) => (getLang() === "fr" ? key : `${key}_${getLang()}`);
export const phraseUrl = (key, v, b = base) => `${b}/${key}/audio?v=${v}`;

/** Lit un texte (sans les emojis) ; avec la voix du guide si la phrase a été enregistrée. */
export function sayText(text, key, onEnd, lang) {
  const k = key && phraseKey(key);
  if (k && recorded[k]) { speech.say(plainText(text) || " ", { audioUrl: phraseUrl(k, recorded[k]), onEnd }); return; }
  const t = plainText(text);
  if (t) speech.say(t, { onEnd, lang }); else onEnd && onEnd();
}

/** Petit bouton haut-parleur qui lit le texte donné (ou renvoyé par la fonction). */
export function sayButton(text, label = null, key = null) {
  return el("button", {
    type: "button", className: "btn-say", "aria-label": label || t("Écouter"), textContent: "🔈",
    onclick: (e) => { e.stopPropagation(); sayText(typeof text === "function" ? text() : text, key); },
  });
}

/** Boutons écrits dans la page : <button class="btn-say" data-say="id-du-texte" data-key="phrase">. */
export function initSayButtons() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button[data-say]");
    if (!b) return;
    const ids = b.dataset.say.split(" ");
    // data-said : ce qu'il faut dire quand le texte écrit ne s'entend pas bien ; data-lang : sa langue, si ce n'est pas celle de l'interface.
    const box = document.getElementById(ids[0]);
    sayText(ids.map((id) => { const x = document.getElementById(id); return x?.dataset.said || x?.textContent || ""; }).join(". "), b.dataset.key || null, null, box?.dataset.lang);
  });
}
