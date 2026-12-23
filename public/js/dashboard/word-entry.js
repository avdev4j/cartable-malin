/* Entrer des mots au clavier : la touche Entrée prend le mot tapé (jamais un autre qui lui ressemble), et une liste collée
   (un mot par ligne, ou séparés par des virgules) s'ajoute d'un coup. */
import { api } from "../api.js";
import { t, tn } from "../i18n.js";
import { askConfirm, el, isLetter, toast } from "../util.js";
import { langOf, wordKey } from "./state.js";
import { upsertWord } from "./words.js";

/** Une mission garde 200 mots au plus. */
export const MAX_LIST = 200;
/** Au-delà, un « mot » est plutôt une phrase : le serveur le refuserait. */
const MAX_LEN = 60;

export const cleanQuery = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim();
const hasLetter = (s) => Array.from(s).some(isLetter);

const ARTICLES = { fr: /^(?:(?:le|la|les|un|une|des)\s+|l')/, en: /^(?:the|an?)\s+/ };
const bare = (key, lang) => key.replace(ARTICLES[lang] || ARTICLES.fr, "");

export const findExact = (words, text) => words.find((w) => wordKey(w.text) === wordKey(text)) || null;
/** Le mot tapé : le même texte, ou le seul mot qui ne diffère que par son article (« chat » pour « le chat »). */
export function findWord(words, text) {
  const key = wordKey(text);
  const exact = findExact(words, text);
  if (exact) return exact;
  const same = words.filter((w) => bare(wordKey(w.text), langOf(w)) === key);
  return same.length === 1 ? same[0] : null;
}

/** Un élément d'une liste, sans son numéro (« 1. », « a) »), sa puce ni ses guillemets. « 4-leaf clover » et « 1er » ne changent pas. */
export const cleanItem = (s) => cleanQuery(cleanQuery(s)
  .replace(/^(?:[-–—*·•▪◦‣➢✓✔]\s*|\(?(?:\d+|[a-z])[.)]\s*(?=\p{L}{2}|\p{L}['’])|\d+\s?[/°]\s+)+/iu, "")
  .replace(/^[«"“]\s*(.*?)\s*[»"”]$/, "$1").replace(/\.$/, ""));

/** Une liste collée ou tapée avec des virgules : ses mots, sans doublons ni titres. Null si c'est un seul mot. */
export function splitWords(text) {
  if (!/[\n\r\t,;]/.test(String(text || "").trim())) return null;
  const seen = new Set();
  const out = [];
  for (const part of String(text).split(/[\n\r\t,;]+/)) {
    // « Mots de la semaine : » est un titre ; « o » seul est une puce de traitement de texte.
    if (/:\s*$/.test(part) || part.trim() === "o") continue;
    const word = cleanItem(part);
    if (!hasLetter(word) || seen.has(wordKey(word))) continue;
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

/** Pendant l'ajout, un voile : rien ne se tape ni ne s'enregistre avant que la liste soit complète. */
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
 * Demande confirmation, puis prend les mots de la liste : ceux qui existent, et les autres créés.
 * Renvoie { words, missed } : les mots, et le texte de ceux qui n'ont pas pu être créés (à remettre dans la case). Null si rien n'est fait.
 */
export async function wordsFromList(list, find, { lang, tags, max = MAX_LIST }) {
  if (asking) return null; // Entrée tapée deux fois : une seule fenêtre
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
        // Après un échec (compte plein, réseau coupé), les autres mots nouveaux échoueraient aussi ; ceux qui existent s'ajoutent.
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
