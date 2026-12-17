/* Lecture d'un texte adapté : découpe en pages, mise en forme (police, espaces, syllabes, b d p q, sons en blocs)
 * et lignes repérées. Sert à l'enfant pendant la mission et à l'adulte pour l'aperçu. */
import { el, syllableIndexes, mirrorClass } from "./util.js";
import { graphemes } from "./graphemes.js";

/** Mise en forme par défaut d'un texte à lire. */
export const READ_DEFAULTS = {
  font: "andika", size: "large", line: "large", words: "large", letters: false,
  syllables: true, mirror: false, sounds: false, alt_lines: false, chunk: "para",
};

/** Mots : lettres et chiffres, avec l'apostrophe et le trait d'union qui les relient (« l'école », « peut-être »). */
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;

/**
 * Paragraphes d'un texte : séparés par une ligne vide. Un simple retour à la ligne est gardé
 * dans le paragraphe (les vers d'un poème restent l'un sous l'autre).
 */
export function paragraphs(text) {
  return String(text || "").split(/\n[ \t]*\n/)
    .map((p) => p.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"))
    .filter(Boolean);
}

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

/** Classes du bloc de texte : elles portent toute la mise en forme (pas les réglages du corps de page). */
export function readClasses(f) {
  return ["read-text", `rf-${f.font}`, `rs-${f.size}`, `rl-${f.line}`, `rw-${f.words}`,
    f.letters ? "r-letters" : "", f.syllables ? "r-syl" : "", f.mirror ? "r-mir" : "", f.sounds ? "r-gph" : ""].filter(Boolean).join(" ");
}

/** Un mot, lettre par lettre quand une aide colore les lettres. */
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
    // Sons en blocs : les lettres qui font un seul son (« ou », « ch ») sont reliées par un arc.
    if (!box || boxUnit !== ui) { box = el("span", { className: "gph gph-show" }); boxUnit = ui; span.append(box); }
    box.append(letter);
  });
  return span;
}

/** Une phrase : ses mots (touchables) et ce qu'il y a entre eux (espaces, ponctuation). */
function sentenceEl(text, f, lang, index) {
  const span = el("span", { className: "rsent", "data-s": String(index) });
  // Entre deux mots : un retour à la ligne du texte devient un vrai passage à la ligne.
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
 * Dessine une page dans box. Renvoie la liste des phrases, dans l'ordre (pour la lecture à voix haute).
 * Les lignes paires sont repérées par une bande de couleur (alt_lines), posée derrière le texte.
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

/** Lignes du texte : leur haut et leur hauteur, d'après la position des mots. */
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

/** Bandes derrière une ligne sur deux (et derrière la ligne touchée). */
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
