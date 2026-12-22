/* Activité « écrire le mot » : l'enfant écoute, puis écrit seul avec un clavier à l'écran. Ni tuiles, ni modèle.
 * Le clavier est celui de l'app et pas celui du téléphone : pas de mot proposé, pas de correction automatique,
 * et les lettres gardent la police et les couleurs choisies par l'enfant. */
import { sfx } from "../audio.js";
import { getLang, t, tn } from "../i18n.js";
import { $, articleLength, displayText, el, isLetter, mirrorClass } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { wordRow } from "./letters.js";
import { nextWord, renderProgress, sayWord } from "./round.js";
import { calm, listName, play, round, run, setRound, wordLang } from "./state.js";
import { setHintReady } from "./tiles.js";

/** Rangées de 10 touches, dans l'ordre d'un clavier d'ordinateur. */
const LAYOUTS = {
  fr: ["azertyuiop", "qsdfghjklm", "wxcvbn'-"],
  en: ["qwertyuiop", "asdfghjkl'", "zxcvbnm-"],
};
const ACCENTS = { fr: "éèêàçùâîôûëïœ", en: "" };
const MAX_ENTRY = 60;

/** Même lettre à l'œil de l'exercice : majuscules et forme de l'apostrophe ne comptent pas, les accents si. */
const fold = (ch) => ch.toLocaleLowerCase("fr-FR").replace("’", "'");
/** « œ » et « oe » sont acceptés tous les deux : le « œ » est dur à trouver sur un clavier. */
const same = (text) => Array.from(text.normalize("NFC")).map(fold).join("").replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/\s+/g, " ").trim();

export function startWriteRound(word) {
  const text = word.text.normalize("NFC");
  const fixedUpTo = play.article ? 0 : articleLength(text, wordLang(word));
  const chars = displayText(text);
  setRound({
    word, chars, fixedUpTo, write: true, choice: true, slots: [],
    article: chars.slice(0, fixedUpTo).join(""), // affiché tout fait
    target: Array.from(text).slice(fixedUpTo),
    entry: [], caret: 0, marks: null, dead: "",
    attempts: 0, hints: 0, firstAnswer: null, done: false,
  });
  renderProgress();
  $("list-name").textContent = listName(run.list);
  setFeedback("");
  $("skip-btn").disabled = false;
  $("next-word-btn").classList.add("hidden");
  $("clear-btn").classList.remove("hidden");
  $("model-again").classList.add("hidden");
  $("mult-play").replaceChildren(el("div", { id: "write-line", className: "write-line", role: "group" }), keyboard());
  renderWrite();
  setHintReady(true);
  setTimeout(sayFirst, 350);
}

/** Ce que l'enfant a écrit, article compris, comme il le voit. */
const written = () => {
  const r = round;
  return r.fixedUpTo ? r.article + r.entry.join("") : displayText(r.entry.join("")).join("");
};

/** La ligne d'écriture : l'article tout fait, les lettres écrites, le curseur et, avec aide, un trait par lettre à trouver. */
export function renderWrite() {
  const r = round;
  const line = $("write-line");
  if (!line) return;
  line.className = "write-line" + (r.done && r.success ? " right" : r.marks ? " wrong" : "");
  if (r.reveal) return line.replaceChildren(wordRow(r.chars, r.word, null, null, null));
  const shown = r.fixedUpTo ? r.entry : displayText(r.entry.join(""));
  const caret = () => el("span", { className: "write-caret", "aria-hidden": "true" });
  const nodes = [];
  if (r.article) nodes.push(el("span", { className: "write-article", textContent: r.article }));
  for (let i = 0; i <= shown.length; i++) {
    if (r.marks && r.marks.gaps.has(i)) nodes.push(el("button", {
      type: "button", className: "write-gap", "aria-label": t("Il manque une lettre ici"), textContent: "?", onclick: () => moveCaret(i),
    }));
    if (!r.done && i === r.caret) nodes.push(caret());
    if (i === shown.length) break;
    const ch = shown[i], wrong = !!(r.marks && r.marks.wrong.has(i));
    nodes.push(el("button", {
      type: "button", disabled: r.done, className: "write-ch " + (mirrorClass(ch) || "") + (wrong ? " wrong" : "") + (ch === " " ? " space" : ""),
      "aria-label": (ch === " " ? t("Espace") : t("Lettre {ch}", { ch })) + (wrong ? t(", à changer") : ""),
      onclick: () => moveCaret(i + 1),
    }, ch === " " ? "\u00a0" : ch));
  }
  // Avec aide : le nombre de lettres se voit.
  if (play.level === "help" && !r.done) {
    nodes.push(...r.target.slice(shown.length).map((ch) => el("span", { className: "write-dash" + (isLetter(ch) ? "" : " space"), "aria-hidden": "true" })));
  }
  line.replaceChildren(...nodes);
  line.setAttribute("aria-label", r.entry.length ? t("Tu as écrit : {r}", { r: written() }) : t("Pas encore de réponse"));
  $("write-ok").disabled = r.done || !r.entry.some(isLetter);
}

function keyboard() {
  const key = (label, aria, run, cls = "") => el("button", {
    type: "button", className: "write-key " + cls, "aria-label": aria,
    // Le doigt ou la souris ne prend pas le focus : un clavier d'ordinateur peut continuer à écrire.
    onpointerdown: (e) => e.preventDefault(), onmousedown: (e) => e.preventDefault(), onclick: run,
  }, label);
  const letter = (ch) => key(ch, ch === "'" ? t("Apostrophe") : ch === "-" ? t("Tiret") : ch, () => typeLetter(ch), mirrorClass(ch) || "");
  const layout = LAYOUTS[getLang()] || LAYOUTS.fr;
  const accents = ACCENTS[wordLang(round.word)] || "";
  // Un mot de la mission a une lettre rare (« ñ ») : elle a aussi sa touche, pour tous les mots.
  const known = new Set(layout.join("") + accents + " ");
  const rare = new Set(play.lists.flatMap((l) => l.words).flatMap((w) => Array.from(w.text.normalize("NFC")).map(fold)).filter((ch) => isLetter(ch) && !known.has(ch)));
  return el("div", { className: "write-keys", role: "group", "aria-label": t("Clavier") },
    ...layout.flatMap((row, i) => [...Array.from(row).map(letter), ...(i === 2 ? [key("⌫", t("Effacer la lettre"), eraseLetter, "write-back")] : [])]),
    ...Array.from(accents).concat([...rare]).map((ch) => { const b = letter(ch); b.classList.add("accent"); return b; }),
    key(t("espace"), t("Espace"), () => typeLetter(" "), "write-space"),
    el("button", { type: "button", id: "write-ok", className: "write-key write-ok", disabled: true, onclick: validateWrite }, t("✔ Valider")));
}

/** L'enfant touche une lettre écrite : le curseur se place juste après, pour effacer ou ajouter à cet endroit. */
function moveCaret(i) {
  if (!round || !round.write || round.done) return;
  round.caret = Math.max(0, Math.min(round.entry.length, i));
  renderWrite();
}
/** Le mot a changé : les marques de la dernière correction ne sont plus à jour. */
function changed() {
  round.marks = null;
  if (play.mode === "immediate") setFeedback("");
  sfx.drop();
  renderWrite();
}
function typeLetter(ch) {
  if (!round || !round.write || round.done || round.entry.length >= MAX_ENTRY) return;
  if (ch === " " && (!round.entry.length || round.entry[round.caret - 1] === " ")) return;
  round.entry.splice(round.caret, 0, fold(ch));
  round.caret++;
  changed();
  if (isLetter(ch)) setHintReady(true);
}
function eraseLetter() {
  if (!round || !round.write || round.done || !round.caret) return;
  round.caret--;
  round.entry.splice(round.caret, 1);
  changed();
}
export function clearWrite() {
  if (!round.entry.length) return;
  round.entry = [];
  round.caret = 0;
  changed();
}

/** Clavier d'ordinateur : lettres, accents (« ^ » puis « e »), flèches, Retour arrière et Entrée. */
export function onWriteKey(e) {
  const r = round;
  if (r.done) return;
  const onButton = e.target.closest && e.target.closest("button");
  if (e.key === "Dead") { r.dead = e.shiftKey ? "\u0308" : "\u0302"; return; }
  if (e.key === "Enter") { if (!$("write-ok").disabled) { e.preventDefault(); validateWrite(); } return; }
  if (e.key === "Backspace") { e.preventDefault(); return eraseLetter(); }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); return moveCaret(r.caret + (e.key === "ArrowLeft" ? -1 : 1)); }
  if (e.key === " " && onButton) return; // Espace appuie sur le bouton qui a le focus
  if (Array.from(e.key).length !== 1 || !(isLetter(e.key) || /[ '’-]/.test(e.key))) return;
  e.preventDefault();
  const accented = (e.key + r.dead).normalize("NFC");
  r.dead = "";
  typeLetter(Array.from(accented).length === 1 ? accented : e.key);
}

/**
 * Compare lettre à lettre (plus longue suite commune) : une lettre oubliée au milieu ne rend pas fausses toutes les suivantes.
 * wrong : lettres écrites à changer ou à enlever ; gaps : endroits où il manque des lettres ; missing : combien ;
 * onlySpaces : il ne manque que des espaces ou des tirets.
 */
export function compareLetters(entry, target) {
  const a = entry.map(fold), b = target.map(fold);
  const len = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  const wrong = new Set(), gaps = new Set();
  const lost = []; // ce qui manque, lettres, espaces et tirets
  let missing = 0;
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; continue; }
    // Entre deux lettres justes : les lettres écrites en face de celles attendues.
    let w = 0, m = 0;
    const from = i, to = j;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) break;
      if (j >= b.length || (i < a.length && len[i + 1][j] >= len[i][j + 1])) { wrong.add(i); i++; w++; } else { j++; m++; }
    }
    missing += Math.max(0, m - w);
    if (m > w) lost.push(...b.slice(to, j));
    if (m > w) gaps.add(w ? i : from);
  }
  return { wrong, gaps, missing, onlySpaces: lost.length > 0 && !lost.some(isLetter), extra: wrong.size && !missing && a.length > b.length, right: a.filter((ch, i) => isLetter(ch) && !wrong.has(i)).length };
}

export function validateWrite() {
  const r = round;
  if (!r || r.done || !r.entry.some(isLetter)) return;
  while (r.entry[r.entry.length - 1] === " ") r.entry.pop(); // espace de trop à la fin
  r.caret = Math.min(r.caret, r.entry.length);
  r.attempts++;
  if (r.firstAnswer == null) r.firstAnswer = written();
  const good = same(r.entry.join("")) === same(r.target.join(""));
  if (play.mode === "continuous") {
    r.done = true;
    run.results.push({ word: r.word, success: good, attempts: 1, hints: r.hints, firstAnswer: r.firstAnswer, chosen: r.firstAnswer });
    sfx.drop();
    renderWrite();
    nextWord(250);
    return;
  }
  if (good) {
    r.done = r.success = r.reveal = true;
    run.results.push({ word: r.word, attempts: r.attempts, hints: r.hints, firstAnswer: r.firstAnswer, success: r.attempts === 1 });
    renderWrite();
    const c = cheer();
    setFeedback(c, "good");
    sfx.good();
    celebrate(24);
    readFeedback(c, "bravo");
    nextWord(1600);
    return;
  }
  const m = (r.marks = compareLetters(r.entry, r.target));
  // Le curseur attend au premier endroit à reprendre.
  const first = Math.min(...[...m.wrong].map((i) => i + 1), ...m.gaps);
  if (Number.isFinite(first)) r.caret = first;
  renderWrite();
  const msg = [m.right ? tn(m.right, "{n} lettre juste.", "{n} lettres justes.") : t("Presque !"), whatNext(m)].join(" ")
    + (play.level === "help" && r.hintReady ? " " + t("L'ampoule peut t'aider 💡") : "");
  setFeedback(msg, "bad");
  if (!calm()) sfx.bad();
  readFeedback(msg);
}

/** Ce qu'il reste à faire, en une phrase simple. */
function whatNext(m) {
  if (!m.wrong.size && m.onlySpaces) return t("Il manque un espace ou un tiret.");
  if (!m.wrong.size) return tn(m.missing, "Il manque une lettre.", "Il manque {n} lettres.");
  if (m.extra && m.wrong.size === 1) return t("Enlève la lettre marquée ✗.");
  const change = m.wrong.size === 1 ? t("Change la lettre marquée ✗.") : t("Regarde les {n} lettres marquées ✗.", { n: m.wrong.size });
  return m.missing ? change + " " + tn(m.missing, "Il manque aussi une lettre.", "Il manque aussi {n} lettres.") : change;
}

/** Ampoule : écrit la première lettre qui n'est pas la bonne. */
export function hintWrite() {
  const r = round;
  let p = 0;
  while (p < r.target.length && p < r.entry.length && fold(r.entry[p]) === fold(r.target[p])) p++;
  if (p >= r.target.length) { if (r.entry.length === p) return; r.entry.splice(p, 1); r.caret = p; } else {
    const swap = p < r.entry.length && compareLetters(r.entry, r.target).wrong.has(p);
    r.entry.splice(p, swap ? 1 : 0, fold(r.target[p]));
    r.caret = p + 1;
  }
  r.hints++;
  changed();
  setHintReady(false);
}

/** Mot passé : l'enfant voit le mot, sauf en mode continu où tout se regarde à la fin. */
export function skipWrite() {
  const r = round;
  run.results.push({ word: r.word, success: false, skipped: true, attempts: Math.max(1, r.attempts), hints: r.hints, firstAnswer: r.firstAnswer });
  $("write-ok").disabled = true;
  $("skip-btn").disabled = true;
  $("clear-btn").classList.add("hidden");
  if (play.mode !== "immediate") return nextWord(250);
  r.reveal = true;
  renderWrite();
  setFeedback(t("Pas grave ! Voici le mot. 👀"), "good");
  sayWord();
  nextWord(2600);
}
