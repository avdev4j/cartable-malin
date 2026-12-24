/* Reading aloud the texts written for the child (instructions, encouragement, titles).
 * The fixed phrases can be recorded by the guide: they are then played as audio
 * files, which also works when the iPhone is in silent mode (the browser's voice is muted there). */
import { speech } from "./audio.js";
import { el, plainText } from "./util.js";
import { t, getLang } from "./i18n.js";

/** Fixed phrases the guide can record with their voice (same keys on the server side).
 * The text is in French; in English, t(text) gives the phrase and the key takes "_en" (see phraseKey). */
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

let recorded = {}; // key -> version of the recording
let base = "/api/phrases";
/** Available recordings (from GET /api/phrases, /api/kid/me or a mission). */
export function setPhrases(map, phrasesBase) {
  recorded = map || {};
  if (phrasesBase) base = phrasesBase;
}
/** Key of the recording in the interface language: "bravo" in French, "bravo_en" in English. */
export const phraseKey = (key) => (getLang() === "fr" ? key : `${key}_${getLang()}`);
export const phraseUrl = (key, v, b = base) => `${b}/${key}/audio?v=${v}`;

/** Reads a text (without the emojis); with the guide's voice if the phrase was recorded. */
export function sayText(text, key, onEnd, lang) {
  const k = key && phraseKey(key);
  if (k && recorded[k]) { speech.say(plainText(text) || " ", { audioUrl: phraseUrl(k, recorded[k]), onEnd }); return; }
  const t = plainText(text);
  if (t) speech.say(t, { onEnd, lang }); else onEnd && onEnd();
}

/** Small loudspeaker button that reads the given text (or the one returned by the function). */
export function sayButton(text, label = null, key = null) {
  return el("button", {
    type: "button", className: "btn-say", "aria-label": label || t("Écouter"), textContent: "🔈",
    onclick: (e) => { e.stopPropagation(); sayText(typeof text === "function" ? text() : text, key); },
  });
}

/** Buttons written in the page: <button class="btn-say" data-say="id-du-texte" data-key="phrase">. */
export function initSayButtons() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button[data-say]");
    if (!b) return;
    const ids = b.dataset.say.split(" ");
    // data-said: what to say when the written text does not sound right; data-lang: its language, if it is not the interface's.
    const box = document.getElementById(ids[0]);
    sayText(ids.map((id) => { const x = document.getElementById(id); return x?.dataset.said || x?.textContent || ""; }).join(". "), b.dataset.key || null, null, box?.dataset.lang);
  });
}
