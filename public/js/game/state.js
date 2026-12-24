/* Current game, shared by all the game's activities. */
import { api } from "../api.js";
import { serverLabel } from "../util.js";

export let play = null;  // { id, name, mode, child, lists, listIndex, onExit }
export const setPlay = (v) => (play = v);
export let run = null;   // current group: { list, words, index, results, firstRun }
export const setRun = (v) => (run = v);
export let round = null; // current word
export const setRound = (v) => (round = v);
export let chain = null; // tables: the current sum and the ways to play already done { word, stage, done: [results] }
export const setChain = (v) => (chain = v);

/** A word's language (for the fallback voice): French as long as words have no language. */
export const wordLang = (w) => w.lang || "fr";
export const audioUrl = (w) => (w.has_audio ? `${(play && play.words_base) || "/api/words"}/${w.id}/audio?v=${w.audio_v}` : null);
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/** Sends the results or the feelings of the current game. */
export function sendPlay(what, body) {
  const url = `${play.apiBase}/${play.id}/${what}`;
  return play.send ? play.send(url, body) : api.post(url, body);
}

/** Number of wrong suggestions in "the right word out of 3", depending on the level. */
const CHOICE_WRONG = { help: 1, normal: 2, advanced: 3 };
/** A "The right word out of 3" mission on its own always offers 3; a path's step follows its level. */
export const choiceWrong = () => (play.path ? CHOICE_WRONG[play.level] ?? 2 : 2);

/** Mission types that use slots and tiles; the others offer 3 answers. */
export const SLOT_KINDS = ["spell", "missing", "syllables", "order"];
/** The child works on whole sentences: putting them in order, or choosing the missing word. */
export const isSentence = () => play.kind === "order" || play.kind === "homophones";
/** Mission types with the light bulb at the "with help" level. */
export const HINT_KINDS = [...SLOT_KINDS, "write"];

export const INSTRUCTIONS = {
  spell: "Écoute le mot, puis range les lettres dans les cases.",
  missing: "Écoute le mot, puis mets les lettres qui manquent.",
  choose: "Écoute le mot, puis touche celui qui est bien écrit.",
  syllables: "Écoute les mots, puis range les syllabes dans les cases.",
  write: "Écoute le mot, puis écris-le avec le clavier.",
  mult: "Trouve le résultat du calcul.",
  mult_type: "Écris le résultat du calcul avec les chiffres.",
  hole: "Trouve le nombre qui manque.",
  hole_type: "Écris le nombre qui manque avec les chiffres.",
  mult_fill: "Remplis le premier groupe, puis copie-le autant de fois qu'il faut.",
  order: "Range les mots pour faire une phrase.",
  homophones: "Lis la phrase, puis touche le mot qui manque.",
  read: "Lis le texte. Touche un mot pour l'entendre.",
};

/** Ways to play a sum: groups are only built for a table (« 7 × 8 = ? »). */
export function stagesOf(word) {
  if (word.op === "x" && !word.hole) return play.mult_steps;
  const stages = play.mult_steps.filter((m) => m !== "build");
  return stages.length ? stages : ["choose"];
}

/** Tables: where the current sum is (🧺 → 🎯 → ⌨️). No score, just the current way to play. */
export const STAGE_INFO = { build: ["🧺", "Faire les groupes"], choose: ["🎯", "Trouver le résultat"], type: ["⌨️", "Écrire le résultat"] };
/** Displayed name of a set: the parts added by the server (« série 1/2 », « étape 2/3 ») are translated. */
export const listName = (l) => serverLabel(l.name);

/** Pace: "auto" moves on to the next word by itself, "manual" waits for the child to tap "Next word". */
export const manualPace = () => play && play.settings.pace === "manual";
/** In sums, the child always moves on themselves: they have time to read the correction. */
export const waitForNext = () => manualPace() || (play && play.kind === "mult");
export const calm = () => play && play.settings.calm;

export const KIND_ICONS = { spell: "🔤", missing: "🧩", choose: "👀", syllables: "🧱", write: "✍️" };
export const STEP_NAMES = { spell: "Recomposer le mot", missing: "Lettres manquantes", choose: "Le bon mot parmi 3", syllables: "Assembler les syllabes", write: "Écrire le mot" };
