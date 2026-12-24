/* "Write the word" activity: the child listens, then writes alone with an on-screen keyboard. No tiles, no model.
 * The keyboard is the app's, not the phone's: no suggested words, no autocorrect,
 * and the letters keep the font and colours the child chose. */
import { sfx } from "../audio.js";
import { getLang, t, tn } from "../i18n.js";
import { $, articleLength, displayText, el, mirrorClass } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { wordRow } from "./letters.js";
import { nextWord, renderProgress, sayWord } from "./round.js";
import { calm, listName, play, round, run, setRound, wordLang } from "./state.js";
import { setHintReady } from "./tiles.js";

/** Rows of 10 keys, in the order of a computer keyboard. */
const LAYOUTS = {
  fr: ["azertyuiop", "qsdfghjklm", "wxcvbn'-"],
  en: ["qwertyuiop", "asdfghjkl'", "zxcvbnm-"],
};
const ACCENTS = { fr: "éèêàçùâîôûëïœ", en: "" };
const MAX_ENTRY = 60;

/** What the child writes themselves: letters and digits (plus spaces, apostrophes and hyphens). The rest (« ? », « . ») is displayed ready-made or ignored. */
const isWritten = (ch) => /[\p{L}\p{N}]/u.test(ch);

/** Same letter in the eyes of the exercise: capitals and the shape of the apostrophe don't count, accents do. */
const fold = (ch) => ch.toLocaleLowerCase("fr-FR").replace("’", "'");
/** « œ » and « oe » are both accepted: « œ » is hard to find on a keyboard. */
const same = (text) => Array.from(text.normalize("NFC")).map(fold).join("").replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/\s+/g, " ").trim();

export function startWriteRound(word) {
  const text = word.text.normalize("NFC");
  const fixedUpTo = play.article ? 0 : articleLength(text, wordLang(word));
  const chars = displayText(text);
  const [, core, suffix] = /^(.*?)([^\p{L}\p{N}]*)$/su.exec(Array.from(text).slice(fixedUpTo).join(""));
  setRound({
    word, chars, fixedUpTo, write: true, choice: true, slots: [],
    article: chars.slice(0, fixedUpTo).join(""), // displayed ready-made
    target: Array.from(core.replace(/[^\p{L}\p{N} '’-]/gu, " ").replace(/ +/g, " ").trim()),
    suffix, // punctuation at the end, displayed ready-made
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

/** What the child wrote, article included, as they see it. */
const written = () => {
  const r = round;
  return r.fixedUpTo ? r.article + r.entry.join("") : displayText(r.entry.join("")).join("");
};

/** The writing line: the ready-made article, the written letters, the cursor and, with help, one line per letter to find. */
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
      onclick: (e) => { moveCaret(i + 1); if (!e.detail) $("write-line").querySelectorAll(".write-ch")[i]?.focus(); }, // with the keyboard, the focus stays on the letter
    }, ch === " " ? "\u00a0" : ch));
  }
  // With help: the number of letters is visible.
  if (play.level === "help" && !r.done && !r.marks) {
    nodes.push(...r.target.slice(shown.length).map((ch) => el("span", { className: "write-dash" + (isWritten(ch) ? "" : " space"), "aria-hidden": "true" })));
  }
  if (r.suffix) nodes.push(el("span", { className: "write-article", textContent: r.suffix }));
  line.replaceChildren(...nodes);
  line.setAttribute("aria-label", r.entry.length ? t("Tu as écrit : {r}", { r: written() }) : t("Pas encore de réponse"));
  $("write-ok").disabled = r.done || !r.entry.some(isWritten);
}

function keyboard() {
  const key = (label, aria, run, cls = "") => el("button", {
    type: "button", className: "write-key " + cls, "aria-label": aria,
    // The finger or the mouse does not take the focus: a computer keyboard can keep typing.
    onpointerdown: (e) => e.preventDefault(), onmousedown: (e) => e.preventDefault(), onclick: run,
  }, label);
  const letter = (ch) => key(ch, ch === "'" ? t("Apostrophe") : ch === "-" ? t("Tiret") : ch, () => typeLetter(ch), mirrorClass(ch) || "");
  const layout = LAYOUTS[getLang()] || LAYOUTS.fr;
  const accents = ACCENTS[wordLang(round.word)] || "";
  // One of the mission's words has a rare letter (« ñ »): it gets its own key too, for all the words.
  const known = new Set(layout.join("") + accents + " ");
  const rare = new Set(play.lists.flatMap((l) => l.words).flatMap((w) => Array.from(w.text.normalize("NFC")).map(fold)).filter((ch) => isWritten(ch) && !known.has(ch)));
  return el("div", { className: "write-keys", role: "group", "aria-label": t("Clavier") },
    ...layout.flatMap((row, i) => [...Array.from(row).map(letter), ...(i === 2 ? [key("⌫", t("Effacer la lettre"), eraseLetter, "write-back")] : [])]),
    ...Array.from(accents).concat([...rare]).map((ch) => { const b = letter(ch); b.classList.add("accent"); return b; }),
    key(t("espace"), t("Espace"), () => typeLetter(" "), "write-space"),
    el("button", { type: "button", id: "write-ok", className: "write-key write-ok", disabled: true, onclick: validateWrite }, t("✔ Valider")));
}

/** The child taps a written letter: the cursor goes right after it, to delete or add at that place. */
function moveCaret(i) {
  if (!round || !round.write || round.done) return;
  round.caret = Math.max(0, Math.min(round.entry.length, i));
  renderWrite();
}
/** The word has changed: the marks of the last correction are out of date. */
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
  if (isWritten(ch)) setHintReady(true);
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

/** Computer keyboard: letters, accents (« ^ » then « e »), arrows, Backspace and Enter. */
export function onWriteKey(e) {
  const r = round;
  if (r.done) return;
  const onButton = e.target.closest && e.target.closest("button");
  if (e.key === "Dead") { r.dead = e.shiftKey ? "\u0308" : "\u0302"; return; }
  if (e.key === "Enter") { if (!$("write-ok").disabled) { e.preventDefault(); validateWrite(); } return; }
  if (e.key === "Backspace") { e.preventDefault(); return eraseLetter(); }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); return moveCaret(r.caret + (e.key === "ArrowLeft" ? -1 : 1)); }
  if (e.key === " " && onButton) return; // Space presses the button picked with the keyboard (Tab)
  if (Array.from(e.key).length !== 1 || !(isWritten(e.key) || /[ '’-]/.test(e.key))) return;
  e.preventDefault();
  const accented = (e.key + r.dead).normalize("NFC");
  r.dead = "";
  typeLetter(Array.from(accented).length === 1 ? accented : e.key);
}

/**
 * Compares letter by letter (longest common subsequence): one letter forgotten in the middle does not make all the next ones wrong.
 * wrong: written letters to change or remove; gaps: places where letters are missing; missing: how many;
 * onlyMarks: only spaces, apostrophes or hyphens are missing; swapped: two neighbouring letters are swapped.
 */
export function compareLetters(entry, target) {
  const a = entry.map(fold), b = target.map(fold);
  // "brid" for "bird": two neighbouring letters swapped, a common mistake that deserves its own sentence.
  const diff = a.length === b.length ? a.flatMap((ch, i) => (ch === b[i] ? [] : [i])) : [];
  if (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]) {
    return { wrong: new Set(diff), gaps: new Set(), missing: 0, onlyMarks: null, swapped: true, extra: false, right: a.filter((ch, i) => isWritten(ch) && !diff.includes(i)).length };
  }
  const len = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  const wrong = new Set(), gaps = new Set();
  const lost = []; // what is missing: letters, spaces and hyphens
  let missing = 0;
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; continue; }
    // Between two right letters: the letters written opposite the expected ones.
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
  return { wrong, gaps, missing, onlyMarks: lost.length > 0 && !lost.some(isWritten) ? lost : null, swapped: false, extra: wrong.size && !missing && a.length > b.length, right: a.filter((ch, i) => isWritten(ch) && !wrong.has(i)).length };
}

export function validateWrite() {
  const r = round;
  if (!r || r.done || !r.entry.some(isWritten)) return;
  while (r.entry[r.entry.length - 1] === " ") r.entry.pop(); // extra space at the end
  r.caret = Math.min(r.caret, r.entry.length);
  r.attempts++;
  if (r.firstAnswer == null) r.firstAnswer = written() + r.suffix;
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
  joinLigature(r);
  const m = (r.marks = compareLetters(r.entry, r.target));
  // The cursor waits at the first place to fix.
  const first = Math.min(...[...m.wrong].map((i) => i + 1), ...m.gaps);
  if (Number.isFinite(first)) r.caret = first;
  renderWrite();
  const msg = [m.right ? tn(m.right, "{n} lettre juste.", "{n} lettres justes.") : t("Presque !"), whatNext(m)].join(" ");
  setFeedback(msg, "bad");
  if (!calm()) sfx.bad();
  readFeedback(msg);
}

/** « coeur » for « cœur »: the two letters become « œ » (and the other way round for « moelle »), to correct the rest of the word without counting this as a mistake. */
function joinLigature(r) {
  const target = r.target.map(fold).join(""), before = r.entry.join("");
  const after = [["œ", "oe"], ["æ", "ae"]].reduce((s, [one, two]) => (target.includes(one) ? s.replaceAll(two, one) : target.includes(two) ? s.replaceAll(one, two) : s), before);
  if (after === before) return;
  r.entry = Array.from(after);
  r.caret = Math.min(r.caret, r.entry.length);
}

/** What is left to do, in one simple sentence. */
function whatNext(m) {
  if (m.swapped) return t("Deux lettres sont inversées : celles marquées ✗.");
  if (!m.wrong.size && m.onlyMarks) return m.onlyMarks.every((ch) => ch === "'") ? t("Il manque une apostrophe.") : t("Il manque un espace ou un tiret.");
  if (!m.wrong.size) return tn(m.missing, "Il manque une lettre.", "Il manque {n} lettres.");
  if (m.extra && m.wrong.size === 1) return t("Enlève la lettre marquée ✗.");
  const change = m.wrong.size === 1 ? t("Change la lettre marquée ✗.") : t("Regarde les {n} lettres marquées ✗.", { n: m.wrong.size });
  return m.missing ? change + " " + tn(m.missing, "Il manque aussi une lettre.", "Il manque aussi {n} lettres.") : change;
}

/** Light bulb: writes the first letter that is not right. */
export function hintWrite() {
  const r = round;
  joinLigature(r);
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

/** Skipped word: the child sees the word, except in non-stop mode where everything is looked at in the end. */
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
