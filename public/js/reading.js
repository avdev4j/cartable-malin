/* Reading an adapted text: splitting into pages, layout (font, spacing, syllables, b d p q, sound blocks)
 * and marked lines. Used by the child during the mission and by the adult for the preview. */
import { el, syllableIndexes, mirrorClass } from "./util.js";
import { graphemes } from "./graphemes.js";
export { readPages } from "./sentence.js";

/** Default layout of a text to read. */
export const READ_DEFAULTS = {
  font: "andika", size: "large", line: "large", words: "large", letters: false,
  syllables: true, mirror: false, sounds: false, alt_lines: false, chunk: "para",
};

/** Words: letters and digits, with the apostrophe and the hyphen that join them (« l'école », « peut-être »). */
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;

/** Classes of the text block: they carry the whole layout (not the settings of the page's body). */
export function readClasses(f) {
  return ["read-text", `rf-${f.font}`, `rs-${f.size}`, `rl-${f.line}`, `rw-${f.words}`,
    f.letters ? "r-letters" : "", f.syllables ? "r-syl" : "", f.mirror ? "r-mir" : "", f.sounds ? "r-gph" : ""].filter(Boolean).join(" ");
}

/** A word, letter by letter when an aid colours the letters. */
function wordEl(word, f, lang) {
  const span = el("span", { className: "rw", "data-word": word });
  if (!f.syllables && !f.mirror && !f.sounds) { span.textContent = word; return span; }
  const chars = Array.from(word);
  const syl = f.syllables ? syllableIndexes(word, lang) : null;
  const g = f.sounds ? graphemes(word, lang) : null;
  let box = null, boxUnit = -1;
  chars.forEach((ch, i) => {
    const cls = [];
    if (syl && syl[i] >= 0) cls.push(syl[i] % 2 ? "syl-b" : "syl-a");
    if (f.mirror) { const m = mirrorClass(ch); if (m) cls.push(m); }
    const letter = el("span", { className: cls.join(" ") || null, textContent: ch });
    const ui = g ? g.unit[i] : -1;
    const u = ui >= 0 ? g.units[ui] : null;
    if (!u || u.end <= u.start) { box = null; boxUnit = -1; span.append(letter); return; }
    // Sound blocks: the letters that make one sound (« ou », « ch ») are joined by an arc.
    if (!box || boxUnit !== ui) { box = el("span", { className: "gph gph-show" }); boxUnit = ui; span.append(box); }
    box.append(letter);
  });
  return span;
}

/** A sentence: its words (tappable) and what is between them (spaces, punctuation). */
function sentenceEl(text, f, lang, index) {
  const span = el("span", { className: "rsent", "data-s": String(index) });
  // Between two words: a line break in the text becomes a real line break.
  const gap = (s) => s.split("\n").flatMap((part, i) => (i ? [el("br"), part] : [part])).filter((x) => x !== "");
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    if (m.index > last) span.append(...gap(text.slice(last, m.index)));
    span.append(wordEl(m[0], f, lang));
    last = m.index + m[0].length;
  }
  if (last < text.length) span.append(...gap(text.slice(last)));
  return span;
}

/**
 * Draws a page in box. Returns the list of sentences, in order (for reading aloud).
 * Even lines are marked by a coloured band (alt_lines), placed behind the text.
 */
export function renderPage(box, page, f, lang = "fr") {
  const said = [];
  const bands = el("div", { className: "read-bands", "aria-hidden": "true" });
  const pars = page.map((p) => el("p", { className: "read-par" }, ...p.flatMap((s, k) => {
    said.push(s.replace(/\n/g, " "));
    const node = sentenceEl(s, f, lang, said.length - 1);
    return k ? [" ", node] : [node];
  })));
  box.className = readClasses(f) + (f.alt_lines ? " r-alt" : "");
  box.replaceChildren(bands, ...pars);
  drawBands(box);
  return said;
}

/** Lines of the text: their top and height, from the position of the words. */
export function textLines(box) {
  const lines = [];
  const top0 = box.getBoundingClientRect().top - box.scrollTop;
  for (const w of box.querySelectorAll(".rw")) {
    const r = w.getBoundingClientRect();
    if (!r.height) continue;
    const top = r.top - top0;
    const line = lines.find((l) => Math.abs(l.mid - (top + r.height / 2)) < r.height / 2);
    if (line) { line.top = Math.min(line.top, top); line.bottom = Math.max(line.bottom, top + r.height); line.words.push(w); }
    else lines.push({ top, bottom: top + r.height, mid: top + r.height / 2, words: [w] });
  }
  return lines.sort((a, b) => a.top - b.top);
}

/** Bands behind every other line (and behind the tapped line). */
export function drawBands(box, focus = null) {
  const bands = box.querySelector(".read-bands");
  if (!bands) return;
  const alt = box.classList.contains("r-alt");
  if (!alt && !focus) { bands.replaceChildren(); return; }
  const lines = textLines(box);
  bands.replaceChildren(...lines.flatMap((l, i) => {
    const on = focus && l.words.includes(focus);
    if (!on && !(alt && i % 2)) return [];
    return [el("div", { className: "read-band" + (on ? " focus" : ""), style: `top:${l.top - 4}px;height:${l.bottom - l.top + 8}px` })];
  }));
}
