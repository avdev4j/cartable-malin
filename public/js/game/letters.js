/* Lettres d'un mot telles que l'enfant les voit : syllabes, lettres miroir, muettes, sons en blocs. */
import { graphemes } from "../graphemes.js";
import { articleLength, displayText, el, isLetter, mirrorClass, syllableIndexes } from "../util.js";
import { play, round, wordLang } from "./state.js";

/** Lettres d'un mot proposé, avec les réglages de lecture de l'enfant (couleurs b/d/p/q, syllabes).
 *  Pas de lettres muettes grisées : seul le bon mot en a, ce serait donner la réponse. */
export function choiceLetters(text, lang, chars = displayText(text)) {
  const syl = syllableIndexes(text, lang);
  const items = chars.map((ch, ci) => {
    if (!isLetter(ch)) return [null, document.createTextNode(ch)];
    const cls = [mirrorClass(ch), syl[ci] >= 0 ? (syl[ci] % 2 ? "syl-b" : "syl-a") : ""].filter(Boolean).join(" ");
    return [ci, el("span", { className: "ch " + cls, textContent: ch })];
  });
  return gphOn() ? gphGroup(items, gphMarks(text, lang, [])) : items.map((x) => x[1]);
}

// --- Sons en blocs : un arc sous les lettres d'un même son, le son de la mission en couleur ---
export const gphOn = () => !!(play && play.settings.graphemes);
/** Graphèmes d'un texte, avec ceux à marquer : plusieurs lettres (« ou »), ou le son travaillé dans la mission. */
export function gphMarks(text, lang, silent, joins = null) {
  const g = graphemes(text, lang, silent || [], joins);
  const target = (play && play.target) || [];
  return { unit: g.unit, units: g.units.map((u) => ({ ...u, multi: u.end > u.start, target: !!u.sound && target.includes(u.sound) })) };
}
const gphMarked = (u) => !!u && (u.multi || u.target);
/** Range les éléments [position du caractère, élément] dans des blocs « .gph », un par graphème marqué. */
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
/** Réponse lettre par lettre (les blocs de sons dépliés), pour la montrer dans le résumé. */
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
  const items = []; // [position du caractère, élément]
  let si = 0;
  chars.forEach((ch, ci) => {
    if (ch === " ") {
      const g = document.createElement("span");
      g.className = "mini-gap";
      items.push([null, g]);
    } else if (!isLetter(ch) || ci < art) {
      // Article (tout fait) ou ponctuation : affiché tel quel.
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
        // Syllabes colorées en alternance sur la bonne réponse et le mot modèle.
        if (syl[ci] >= 0) m.classList.add(syl[ci] % 2 ? "syl-b" : "syl-a");
      }
      items.push([ci, m]);
    }
  });
  // Sons en blocs sur le bon mot (mot modèle, correction) ; pas sur la réponse de l'enfant.
  const marks = gphOn() && !answer ? gphMarks(word.text, wordLang(word), word.silent, word.graphemes) : null;
  // La ligne ne se coupe qu'entre deux mots : les lettres d'un mot restent ensemble, plus serrées s'il est long.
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
