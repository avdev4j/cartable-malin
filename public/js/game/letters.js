/* Letters of a word as the child sees them: syllables, mirror letters, silent letters, sound blocks. */
import { graphemes } from "../graphemes.js";
import { articleLength, displayText, el, isLetter, mirrorClass, syllableIndexes } from "../util.js";
import { play, round, wordLang } from "./state.js";

/** Letters of an offered word, with the child's reading settings (b/d/p/q colours, syllables).
 *  No greyed silent letters: only the right word has any, it would give the answer away. */
export function choiceLetters(text, lang, chars = displayText(text)) {
  const syl = syllableIndexes(text, lang);
  const items = chars.map((ch, ci) => {
    if (!isLetter(ch)) return [null, document.createTextNode(ch)];
    const cls = [mirrorClass(ch), syl[ci] >= 0 ? (syl[ci] % 2 ? "syl-b" : "syl-a") : ""].filter(Boolean).join(" ");
    return [ci, el("span", { className: "ch " + cls, textContent: ch })];
  });
  return gphOn() ? gphGroup(items, gphMarks(text, lang, [])) : items.map((x) => x[1]);
}

// --- Sound blocks: an arc under the letters of one sound, the mission's sound in colour ---
export const gphOn = () => !!(play && play.settings.graphemes);
/** Graphemes of a text, with those to mark: several letters (« ou »), or the sound practised in the mission. */
export function gphMarks(text, lang, silent, joins = null) {
  const g = graphemes(text, lang, silent || [], joins);
  const target = (play && play.target) || [];
  return { unit: g.unit, units: g.units.map((u) => ({ ...u, multi: u.end > u.start, target: !!u.sound && target.includes(u.sound) })) };
}
const gphMarked = (u) => !!u && (u.multi || u.target);
/** Puts the elements [character position, element] into ".gph" blocks, one per marked grapheme. */
export function gphGroup(items, marks, { tag = "span", show = true } = {}) {
  const out = [];
  let box = null, boxUnit = -1;
  for (const [ci, node] of items) {
    const ui = ci == null ? -1 : marks.unit[ci];
    const u = ui >= 0 ? marks.units[ui] : null;
    if (!gphMarked(u)) { box = null; boxUnit = -1; out.push(node); continue; }
    if (!box || boxUnit !== ui) {
      box = document.createElement(tag);
      box.className = "gph" + (show ? " gph-show" : "") + (u.target ? " gph-target" : "");
      boxUnit = ui;
      out.push(box);
    }
    box.appendChild(node);
  }
  return out;
}
/** Answer letter by letter (sound blocks unfolded), to show it in the summary. */
export function perLetter(answer, ok) {
  if (!round.unitTiles) return { answer, ok };
  const a = [], o = [];
  answer.forEach((tl, i) => {
    if (tl && tl.gph) Array.from(tl.ch).forEach((c, k) => { a.push({ ch: c, silent: tl.silent[k] === "1" }); o.push(ok[i]); });
    else { a.push(tl); o.push(ok[i]); }
  });
  return { answer: a, ok: o };
}

export function wordRow(chars, word, answer, ok, label) {
  const wrap = document.createElement("div");
  wrap.style.display = "flex";
  wrap.style.flexDirection = "column";
  wrap.style.gap = "4px";
  if (label) {
    const l = document.createElement("span");
    l.className = "result-label";
    l.textContent = label;
    wrap.appendChild(l);
  }
  const row = document.createElement("div");
  row.className = "result-word";
  const syl = syllableIndexes(word.text, wordLang(word));
  const art = articleLength(word.text, wordLang(word));
  const items = []; // [character position, element]
  let si = 0;
  chars.forEach((ch, ci) => {
    if (ch === " ") {
      const g = document.createElement("span");
      g.className = "mini-gap";
      items.push([null, g]);
    } else if (!isLetter(ch) || ci < art) {
      // Article (ready-made) or punctuation: displayed as is.
      const f = document.createElement("span");
      f.textContent = ch;
      f.style.fontSize = "24px";
      items.push([null, f]);
    } else {
      const i = si++;
      const m = document.createElement("span");
      if (answer) {
        const t = answer[i];
        m.textContent = t ? t.ch : "?";
        m.className = "mini" + (t && t.silent ? " silent" : "") + (ok[i] ? "" : " err") + (t && mirrorClass(t.ch) ? " " + mirrorClass(t.ch) : "");
      } else {
        m.textContent = ch;
        m.className = "mini" + (word.silent.includes(ci) ? " silent" : "") + (mirrorClass(ch) ? " " + mirrorClass(ch) : "");
        // Alternating coloured syllables on the right answer and the model word.
        if (syl[ci] >= 0) m.classList.add(syl[ci] % 2 ? "syl-b" : "syl-a");
      }
      items.push([ci, m]);
    }
  });
  // Sound blocks on the right word (model word, correction); not on the child's answer.
  const marks = gphOn() && !answer ? gphMarks(word.text, wordLang(word), word.silent, word.graphemes) : null;
  // The line only breaks between two words: the letters of a word stay together, closer if it is long.
  const isGap = (x) => x && x[1].className === "mini-gap";
  for (let i = 0; i < items.length;) {
    if (isGap(items[i])) { row.append(items[i++][1]); continue; }
    let end = i;
    while (end < items.length && !isGap(items[end])) end++;
    const part = items.slice(i, end);
    row.append(el("span", { className: "result-part" + (part.length > 7 ? " long" : "") }, ...(marks ? gphGroup(part, marks) : part.map((x) => x[1]))));
    i = end;
  }
  wrap.appendChild(row);
  return wrap;
}
