/* Splitting a text: pages and sentences of a reading, words of a sentence to put in order. Used by the app and the server. */

export const MAX_SENTENCES = 20;
export const MIN_PARTS = 3;
export const MAX_PARTS = 12;
export const MAX_SENTENCE = 160;

/** Sentences of a paragraph: cut after . ! ? … (and the quotes or brackets that follow). */
export function sentences(par) {
  const out = [];
  const re = /[^.!?…]*(?:[.!?…]+(?:[ \t]*[»"”)\]])*|$)/gu;
  for (const m of par.matchAll(re)) {
    // A line break between two sentences stays at the end of the first one.
    if (out.length && /^[ \t]*\n/.test(m[0])) out[out.length - 1] += "\n";
    const s = m[0].trim();
    if (s) out.push(s);
    if (m.index >= par.length) break;
  }
  return out.length ? out : [par];
}

export const cleanSentence = (s) => String(s ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();

/** One sentence per line, without empty lines or duplicates. */
export const sentenceLines = (text) => [...new Set(String(text || "").split("\n").map(cleanSentence).filter(Boolean))];

/** A text pasted as one block: one sentence per line. */
export function splitText(text) {
  const out = [];
  for (const s of sentences(cleanSentence(text))) {
    const last = out[out.length - 1];
    // An abbreviation (« M. Dupont »), a number (« 3.5 ») or a quoted sentence (« Viens ! » dit Paul) does not cut.
    if (last && /\d\.$/.test(last) && /^\d/.test(s)) out[out.length - 1] += s;
    else if (last && (/(?:^|\s)(?:M|MM|Mr|Mrs|Ms|Dr|Mme|Mlle|St)\.$/.test(last) || /^\p{Ll}/u.test(s))) out[out.length - 1] += " " + s;
    else out.push(s);
  }
  return out.join("\n");
}

/** The pieces to put in order: one per word. A sign on its own (« ? », « « ») stays attached to the word next to it. */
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

/** What prevents a sentence from being played: "short", "long", or null if it is fine. */
export function sentenceIssue(text) {
  const n = sentenceParts(text).length;
  return n < MIN_PARTS ? "short" : n > MAX_PARTS || text.length > MAX_SENTENCE ? "long" : null;
}

/**
 * Paragraphs of a text: separated by an empty line. A simple line break is kept
 * in the paragraph (the lines of a poem stay one under the other).
 */
export function paragraphs(text) {
  return String(text || "").split(/\n[ \t]*\n/)
    .map((p) => p.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"))
    .filter(Boolean);
}

/**
 * Pages to read, depending on the chosen split: the whole text, one paragraph or one sentence at a time.
 * Each page is a list of paragraphs, each paragraph a list of sentences.
 */
export function readPages(text, chunk = "para") {
  const pars = paragraphs(text).map(sentences);
  if (!pars.length) return [];
  if (chunk === "all") return [pars];
  if (chunk === "sentence") return pars.flatMap((p) => p.map((s) => [[s]]));
  return pars.map((p) => [p]);
}

/** Text to read: unified line breaks, control characters removed, no more than 2 empty lines in a row.
 *  Same cleaning in the app and on the server: a page's id must be the same on both sides. */
export const cleanText = (v) => String(typeof v === "string" ? v : "").normalize("NFC").replace(/\r\n?/g, "\n")
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** The possible ways to split a text to read. */
export const CHUNKS = ["all", "para", "sentence"];

/** Short fingerprint of a text. */
export function textHash(text) {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(text)) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
/** The text of a page, and its id (for the guide's voice). */
export const pageText = (page) => page.map((p) => p.map((s) => s.trim()).join(" ")).join("\n\n");
export const pageKey = (page) => { const text = pageText(page); return `${textHash(text)}-${text.length}`; };
