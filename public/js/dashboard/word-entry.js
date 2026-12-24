/* Typing words with the keyboard: Enter takes the typed word (never another one that looks like it), and a pasted list
   (one word per line, or separated by commas) is added in one go. */
import { api } from "../api.js";
import { t, tn } from "../i18n.js";
import { askConfirm, el, isLetter, toast } from "../util.js";
import { langOf, wordKey } from "./state.js";
import { upsertWord } from "./words.js";

/** A mission holds 200 words at most. */
export const MAX_LIST = 200;
/** Beyond this, a "word" is more of a sentence: the server would refuse it. */
const MAX_LEN = 60;

export const cleanQuery = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim();
const hasLetter = (s) => Array.from(s).some(isLetter);

const ARTICLES = { fr: /^(?:(?:le|la|les|un|une|des)\s+|l')/, en: /^(?:the|an?)\s+/ };
const bare = (key, lang) => key.replace(ARTICLES[lang] || ARTICLES.fr, "");

export const findExact = (words, text) => words.find((w) => wordKey(w.text) === wordKey(text)) || null;
/** The typed word: the same text, or the only word that differs just by its article (« chat » for « le chat »). */
export function findWord(words, text) {
  const key = wordKey(text);
  const exact = findExact(words, text);
  if (exact) return exact;
  const same = words.filter((w) => bare(wordKey(w.text), langOf(w)) === key);
  return same.length === 1 ? same[0] : null;
}

/** An item of a list, without its number ("1. ", "a) "), its bullet or its quotes. "4-leaf clover" and « 1er » don't change. */
export const cleanItem = (s) => cleanQuery(cleanQuery(s)
  .replace(/^(?:[-–—*·•▪◦‣➢✓✔]\s*|\(?(?:\d+|[a-z])[.)]\s*(?=\p{L}{2}|\p{L}['’])|\d+\s?[/°]\s+)+/iu, "")
  .replace(/^[«"“]\s*(.*?)\s*[»"”]$/, "$1").replace(/\.$/, ""));

/** A list pasted or typed with commas: its words, without duplicates or titles. Null if it is a single word. */
export function splitWords(text) {
  if (!/[\n\r\t,;]/.test(String(text || "").trim())) return null;
  const seen = new Set();
  const out = [];
  for (const part of String(text).split(/[\n\r\t,;]+/)) {
    // « Mots de la semaine : » is a title; a lone "o" is a word processor's bullet.
    if (/:\s*$/.test(part) || part.trim() === "o") continue;
    const word = cleanItem(part);
    if (!hasLetter(word) || seen.has(wordKey(word))) continue;
    seen.add(wordKey(word));
    out.push(word);
  }
  return out;
}

/** Pasting a list into a word box: the browser would paste everything in one run. */
export function onPasteList(input, handle) {
  input.addEventListener("paste", (e) => {
    const list = splitWords(e.clipboardData && e.clipboardData.getData("text"));
    if (!list || list.length < 2) return;
    e.preventDefault();
    handle(list);
  });
}

/** During the adding, a veil: nothing can be typed or saved before the list is complete. */
function busy(total) {
  const text = el("p", { className: "confirm-msg", textContent: t("Ajout des mots…") });
  const card = el("div", { className: "card confirm-box", tabIndex: -1 }, text);
  const veil = el("div", { className: "overlay", role: "status" }, card);
  veil.addEventListener("keydown", (e) => e.preventDefault());
  document.body.append(veil);
  card.focus();
  return { step: (n) => { text.textContent = t("Ajout des mots… {n} sur {total}", { n, total }); }, end: () => veil.remove() };
}

let asking = false;
/**
 * Asks for confirmation, then takes the words of the list: the existing ones, and the others once created.
 * Returns { words, missed }: the words, and the text of those that could not be created (to put back in the box). Null if nothing is done.
 */
export async function wordsFromList(list, find, { lang, tags, max = MAX_LIST }) {
  if (asking) return null; // Enter pressed twice: a single window
  const tooLong = list.find((w) => w.length > MAX_LEN);
  if (tooLong) { toast(t("Trop long pour un mot : « {word} »", { word: tooLong.slice(0, 40) + "…" }), "bad"); return null; }
  if (list.length > max) {
    toast(max < MAX_LIST ? t("Une mission garde {max} mots au plus.", { max: MAX_LIST }) : t("Cette liste a {n} mots : {max} au plus à la fois.", { n: list.length, max }), "bad");
    return null;
  }
  const found = list.map((text) => ({ text, word: find(text) }));
  const fresh = found.filter((f) => !f.word).length;
  asking = true;
  try {
    const ok = await askConfirm(found.map((f) => (f.word ? f.word.text : f.text)).join(" · "), {
      title: tn(list.length, "Ajouter {n} mot ?", "Ajouter {n} mots ?") + (fresh ? " " + tn(fresh, "({n} nouveau)", "({n} nouveaux)") : ""), ok: t("Ajouter"),
    });
    if (!ok) return null;
    const words = [], missed = [];
    const veil = fresh ? busy(list.length) : null;
    try {
      for (const [i, f] of found.entries()) {
        if (veil) veil.step(i + 1);
        // After a failure (account full, network down), the other new words would fail too; the existing ones are added.
        if (!f.word && !missed.length) {
          try { f.word = await api.post("/api/words", { text: f.text, tags, lang }); upsertWord(f.word); } catch (err) {
            if (err.status === 401) return null;
            toast(t("« {word} » n'a pas été ajouté : {reason}", { word: f.text, reason: err.message }), "bad");
          }
        }
        if (!f.word) missed.push(f.text);
        else if (!words.some((w) => w.id === f.word.id)) words.push(f.word);
      }
    } finally { if (veil) veil.end(); }
    return { words, missed };
  } finally { asking = false; }
}
