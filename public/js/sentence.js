/* Découpe d'un texte : pages et phrases d'une lecture, mots d'une phrase à remettre en ordre. Sert à l'app et au serveur. */

export const MAX_SENTENCES = 20;
export const MIN_PARTS = 3;
export const MAX_PARTS = 12;
export const MAX_SENTENCE = 160;

/** Phrases d'un paragraphe : coupées après . ! ? … (et les guillemets ou parenthèses qui suivent). */
export function sentences(par) {
  const out = [];
  const re = /[^.!?…]*(?:[.!?…]+(?:[ \t]*[»"”)\]])*|$)/gu;
  for (const m of par.matchAll(re)) {
    // Un retour à la ligne entre deux phrases reste à la fin de la première.
    if (out.length && /^[ \t]*\n/.test(m[0])) out[out.length - 1] += "\n";
    const s = m[0].trim();
    if (s) out.push(s);
    if (m.index >= par.length) break;
  }
  return out.length ? out : [par];
}

export const cleanSentence = (s) => String(s ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();

/** Une phrase par ligne, sans ligne vide ni doublon. */
export const sentenceLines = (text) => [...new Set(String(text || "").split("\n").map(cleanSentence).filter(Boolean))];

/** Un texte collé d'un bloc : une phrase par ligne. */
export function splitText(text) {
  const out = [];
  for (const s of sentences(cleanSentence(text))) {
    const last = out[out.length - 1];
    // Une abréviation (« M. Dupont »), un nombre (« 3.5 ») ou une phrase citée (« Viens ! » dit Paul) ne coupe pas.
    if (last && /\d\.$/.test(last) && /^\d/.test(s)) out[out.length - 1] += s;
    else if (last && (/(?:^|\s)(?:M|MM|Mr|Mrs|Ms|Dr|Mme|Mlle|St)\.$/.test(last) || /^\p{Ll}/u.test(s))) out[out.length - 1] += " " + s;
    else out.push(s);
  }
  return out.join("\n");
}

/** Les morceaux à remettre en ordre : un par mot. Un signe seul (« ? », « « ») reste collé au mot d'à côté. */
export function sentenceParts(text) {
  const parts = [];
  let before = "";
  for (const token of cleanSentence(text).split(" ").filter(Boolean)) {
    if (/[\p{L}\p{N}]/u.test(token)) { parts.push(before + token); before = ""; }
    else if (parts.length && !/^[«“([—–-]/u.test(token)) parts[parts.length - 1] += "\u00a0" + token;
    else before += token + "\u00a0";
  }
  if (before && parts.length) parts[parts.length - 1] += "\u00a0" + before.trim();
  return parts;
}

/** Ce qui empêche de jouer une phrase : "short", "long", ou null si elle convient. */
export function sentenceIssue(text) {
  const n = sentenceParts(text).length;
  return n < MIN_PARTS ? "short" : n > MAX_PARTS || text.length > MAX_SENTENCE ? "long" : null;
}

/**
 * Paragraphes d'un texte : séparés par une ligne vide. Un simple retour à la ligne est gardé
 * dans le paragraphe (les vers d'un poème restent l'un sous l'autre).
 */
export function paragraphs(text) {
  return String(text || "").split(/\n[ \t]*\n/)
    .map((p) => p.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"))
    .filter(Boolean);
}

/**
 * Pages à lire, selon la découpe choisie : tout le texte, un paragraphe ou une phrase à la fois.
 * Chaque page est une liste de paragraphes, chaque paragraphe une liste de phrases.
 */
export function readPages(text, chunk = "para") {
  const pars = paragraphs(text).map(sentences);
  if (!pars.length) return [];
  if (chunk === "all") return [pars];
  if (chunk === "sentence") return pars.flatMap((p) => p.map((s) => [[s]]));
  return pars.map((p) => [p]);
}

/** Texte à lire : retours à la ligne unifiés, caractères de contrôle retirés, pas plus de 2 lignes vides de suite.
 *  Même nettoyage dans l'app et sur le serveur : l'identifiant d'une page doit être le même des deux côtés. */
export const cleanText = (v) => String(typeof v === "string" ? v : "").normalize("NFC").replace(/\r\n?/g, "\n")
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Les découpes possibles d'un texte à lire. */
export const CHUNKS = ["all", "para", "sentence"];

/** Empreinte courte d'un texte. */
export function textHash(text) {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(text)) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
/** Le texte d'une page, et son identifiant (pour la voix du guide). */
export const pageText = (page) => page.map((p) => p.map((s) => s.trim()).join(" ")).join("\n\n");
export const pageKey = (page) => { const text = pageText(page); return `${textHash(text)}-${text.length}`; };
