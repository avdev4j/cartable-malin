/* Entrer des mots au clavier : la touche Entrée prend le mot tapé (jamais un autre qui lui ressemble), et une liste collée
   (un mot par ligne, ou séparés par des virgules) s'ajoute d'un coup. */
import { api } from "../api.js";
import { t, tn } from "../i18n.js";
import { askConfirm, isLetter, toast } from "../util.js";
import { langOf, wordKey } from "./state.js";
import { upsertWord } from "./words.js";

/** Une mission garde 200 mots au plus. */
const MAX_LIST = 200;
/** Au-delà, un « mot » est plutôt une phrase : le serveur le refuserait. */
const MAX_LEN = 60;

export const cleanQuery = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim();
const hasLetter = (s) => Array.from(s).some(isLetter);

const ARTICLES = { fr: /^(?:(?:le|la|les|un|une|des)\s+|l')/, en: /^(?:the|an?)\s+/ };
const bare = (key, lang) => key.replace(ARTICLES[lang] || ARTICLES.fr, "");

/** Le mot tapé : le même texte, ou le seul mot qui ne diffère que par son article (« chat » pour « le chat »). */
export function findWord(words, text) {
  const key = wordKey(text);
  const exact = words.find((w) => wordKey(w.text) === key);
  if (exact) return exact;
  const same = words.filter((w) => bare(wordKey(w.text), langOf(w)) === key);
  return same.length === 1 ? same[0] : null;
}

/** Une liste collée ou tapée avec des virgules : ses mots, sans numéros, tirets ni doublons. Null si c'est un seul mot. */
export function splitWords(text) {
  if (!/[\n\r\t,;•]/.test(String(text || "").trim())) return null;
  const seen = new Set();
  const out = [];
  for (const part of String(text).split(/[\n\r\t,;•]+/)) {
    const word = cleanQuery(part.replace(/^\s*(?:[-–—*·]|\d+\s*[.)-])\s*/, "").replace(/[.:]\s*$/, ""));
    if (!word || !hasLetter(word) || seen.has(wordKey(word))) continue;
    seen.add(wordKey(word));
    out.push(word);
  }
  return out;
}

/** Coller une liste dans une case de mot : le navigateur collerait tout à la suite. */
export function onPasteList(input, handle) {
  input.addEventListener("paste", (e) => {
    const list = splitWords(e.clipboardData && e.clipboardData.getData("text"));
    if (!list || list.length < 2) return;
    e.preventDefault();
    handle(list);
  });
}

/** Demande confirmation, puis donne les mots de la liste : ceux qui existent, et les autres créés. */
export async function wordsFromList(list, known, { lang, tags }) {
  const tooLong = list.filter((w) => w.length > MAX_LEN);
  if (tooLong.length) { toast(t("Trop long pour un mot : « {word} »", { word: tooLong[0].slice(0, 40) + "…" }), "bad"); return null; }
  if (list.length > MAX_LIST) { toast(t("Cette liste a {n} mots : {max} au plus à la fois.", { n: list.length, max: MAX_LIST }), "bad"); return null; }
  const found = list.map((text) => ({ text, word: findWord(known, text) }));
  const fresh = found.filter((f) => !f.word).length;
  const ok = await askConfirm(list.join(" · "), {
    title: tn(list.length, "Ajouter {n} mot ?", "Ajouter {n} mots ?") + (fresh ? " " + tn(fresh, "({n} nouveau)", "({n} nouveaux)") : ""), ok: t("Ajouter"),
  });
  if (!ok) return null;
  const out = [];
  for (const f of found) {
    if (!f.word) {
      try { f.word = await api.post("/api/words", { text: f.text, tags, lang }); } catch (err) {
        toast(t("« {word} » n'a pas été ajouté : {reason}", { word: f.text, reason: err.message }), "bad");
        if (err.status === 401) return null;
        break; // compte plein ou réseau coupé : les suivants échoueraient aussi
      }
      upsertWord(f.word);
    }
    if (!out.some((w) => w.id === f.word.id)) out.push(f.word);
  }
  return out;
}
