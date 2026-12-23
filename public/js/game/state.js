/* Partie en cours, partagée par toutes les activités du jeu. */
import { api } from "../api.js";
import { serverLabel } from "../util.js";

export let play = null;  // { id, name, mode, child, lists, listIndex, onExit }
export const setPlay = (v) => (play = v);
export let run = null;   // groupe en cours : { list, words, index, results, firstRun }
export const setRun = (v) => (run = v);
export let round = null; // mot en cours
export const setRound = (v) => (round = v);
export let chain = null; // tables : le calcul en cours et les façons de jouer déjà faites { word, stage, done: [résultats] }
export const setChain = (v) => (chain = v);

/** Langue d'un mot (pour la voix de secours) : le français tant que les mots n'ont pas de langue. */
export const wordLang = (w) => w.lang || "fr";
export const audioUrl = (w) => (w.has_audio ? `${(play && play.words_base) || "/api/words"}/${w.id}/audio?v=${w.audio_v}` : null);
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/** Envoie les résultats ou le ressenti de la partie en cours. */
export function sendPlay(what, body) {
  const url = `${play.apiBase}/${play.id}/${what}`;
  return play.send ? play.send(url, body) : api.post(url, body);
}

/** Nombre de mauvaises propositions dans « le bon mot parmi 3 », selon le niveau. */
const CHOICE_WRONG = { help: 1, normal: 2, advanced: 3 };
/** Une mission « Le bon mot parmi 3 » seule en propose toujours 3 ; une étape de parcours suit son niveau. */
export const choiceWrong = () => (play.path ? CHOICE_WRONG[play.level] ?? 2 : 2);

/** Types de mission qui utilisent les cases et les tuiles ; les autres proposent 3 réponses. */
export const SLOT_KINDS = ["spell", "missing", "syllables", "order"];
/** L'enfant travaille sur des phrases entières : les remettre en ordre, ou choisir le mot qui manque. */
export const isSentence = () => play.kind === "order" || play.kind === "homophones";
/** Types de mission avec l'ampoule au niveau « avec aide ». */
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

/** Façons de jouer un calcul : les groupes se construisent seulement pour une table (« 7 × 8 = ? »). */
export function stagesOf(word) {
  if (word.op === "x" && !word.hole) return play.mult_steps;
  const stages = play.mult_steps.filter((m) => m !== "build");
  return stages.length ? stages : ["choose"];
}

/** Tables : où en est le calcul en cours (🧺 → 🎯 → ⌨️). Pas de note, juste la façon de jouer du moment. */
export const STAGE_INFO = { build: ["🧺", "Faire les groupes"], choose: ["🎯", "Trouver le résultat"], type: ["⌨️", "Écrire le résultat"] };
/** Nom affiché d'une série : les parties ajoutées par le serveur (« série 1/2 », « étape 2/3 ») sont traduites. */
export const listName = (l) => serverLabel(l.name);

/** Rythme : « auto » passe au mot suivant tout seul, « manual » attend que l'enfant touche « Mot suivant ». */
export const manualPace = () => play && play.settings.pace === "manual";
/** En calcul, l'enfant passe toujours lui-même au suivant : il a le temps de lire la correction. */
export const waitForNext = () => manualPace() || (play && play.kind === "mult");
export const calm = () => play && play.settings.calm;

export const KIND_ICONS = { spell: "🔤", missing: "🧩", choose: "👀", syllables: "🧱", write: "✍️" };
export const STEP_NAMES = { spell: "Recomposer le mot", missing: "Lettres manquantes", choose: "Le bon mot parmi 3", syllables: "Assembler les syllabes", write: "Écrire le mot" };
