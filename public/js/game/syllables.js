/* "Put the syllables together" activity: several words per screen, their syllables mixed up. */
import { sfx, speech } from "../audio.js";
import { t, tn } from "../i18n.js";
import { $, articleLength, displayText, el, isLetter, mirrorClass, shuffle, syllableIndexes, wordDistractors } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { wordRow } from "./letters.js";
import { showModel } from "./model.js";
import { nextWord, renderProgress } from "./round.js";
import { checkRound, renderRound } from "./spell.js";
import { audioUrl, calm, play, round, run, setRound, wordLang } from "./state.js";
import { isRight, layoutSize, setHintReady, showDemo, tileEl } from "./tiles.js";

// --- Put the syllables together: several words per screen, their syllables mixed up -------------
/**
 * Start of each screen in the set: syl_max words at most, split as evenly as possible
 * (5 words and 3 at most: 3 then 2; 7 words: 2, 3, 2; 4 words: 2 and 2, never a word alone at the end).
 */
function sylScreens(n) {
  const k = Math.ceil(n / (play.syl_max || 3));
  return Array.from({ length: k }, (_, i) => Math.round((i * n) / k));
}

/**
 * A word in pieces: { fixed } for what is displayed ready-made (article, space, hyphen),
 * { chunk: { text, mask } } for a syllable to place (mask: "1" for each silent letter).
 */
function sylParts(text, silent, fixedUpTo, lang = "fr") {
  const chars = displayText(text);
  const syl = syllableIndexes(text, lang);
  const parts = [];
  let cur = null;
  chars.forEach((ch, ci) => {
    const letter = isLetter(ch);
    if (ci < fixedUpTo || (!letter && !(cur && /['’]/.test(ch)))) {
      cur = null;
      const last = parts[parts.length - 1];
      if (last && last.fixed != null) last.fixed += ch; else parts.push({ fixed: ch });
      return;
    }
    const mute = letter && silent.includes(ci) ? "1" : "0";
    // The apostrophe stays with its letter (« l' »); a new syllable starts a new tile.
    if (cur && (!letter || cur.syl === syl[ci])) { cur.text += ch; cur.mask += mute; return; }
    cur = { text: ch, mask: mute, syl: syl[ci] };
    parts.push({ chunk: cur });
  });
  return parts;
}

export function startSylRound() {
  const n = run.words.length;
  const starts = sylScreens(n);
  const at = starts.indexOf(run.index);
  const end = at >= 0 ? (starts[at + 1] ?? n) : Math.min(n, run.index + (play.syl_max || 3));
  const fixed = (w) => (play.article ? 0 : articleLength(w.text, wordLang(w))); // « la girafe »: the article is displayed ready-made (unless the option is on)
  const words = run.words.slice(run.index, end).map((word) => ({
    word, parts: sylParts(word.text, word.silent || [], fixed(word), wordLang(word)), attempts: 0, hints: 0, firstAnswer: null, firstOk: null,
  }));
  const slots = [];
  let tiles = [];
  words.forEach((w, wi) => {
    let k = 0;
    w.parts.forEach((p) => {
      if (!p.chunk) return;
      p.slot = slots.length;
      slots.push({ wi, k: k++, expected: p.chunk.text, silent: p.chunk.mask });
      tiles.push({ id: tiles.length, ch: p.chunk.text, silent: p.chunk.mask, syl: true });
    });
  });
  // Advanced level: a few extra syllables, taken from plausible mistakes (similar sound, doubled letter…).
  if (play.level === "advanced") {
    const have = new Set(tiles.map((t) => t.ch.toLocaleLowerCase("fr-FR")));
    const extra = [];
    for (const w of words) {
      for (const d of wordDistractors(w.word.text, 3, wordLang(w.word))) {
        for (const p of sylParts(d, [], fixed({ text: d, lang: wordLang(w.word) }), wordLang(w.word))) {
          const key = p.chunk && p.chunk.text.toLocaleLowerCase("fr-FR");
          if (key && !have.has(key)) { have.add(key); extra.push(p.chunk); }
        }
      }
    }
    shuffle(extra).slice(0, Math.min(3, Math.max(2, words.length)))
      .forEach((c) => tiles.push({ id: tiles.length, ch: c.text, silent: "0".repeat(c.mask.length), syl: true, decoy: true }));
  }
  const same = (a) => slots.every((sl, i) => a[i].ch === sl.expected && a[i].silent === sl.silent);
  let tries = 0;
  do { tiles = shuffle(tiles); } while (tiles.length > 1 && same(tiles) && ++tries < 20);
  setRound({
    isSyl: true, words, word: words[0].word, count: words.length, chars: [], slots, tiles,
    placement: new Array(slots.length).fill(null), locked: new Array(slots.length).fill(false), given: new Set(),
    attempts: 0, hints: 0, firstAnswer: null, done: false,
  });
  renderProgress();
  $("list-name").textContent = run.list.name;
  setFeedback("");
  $("skip-btn").disabled = false;
  $("next-word-btn").classList.add("hidden");
  $("clear-btn").classList.remove("hidden");
  $("model-again").classList.toggle("hidden", !play.show_model);
  layoutSize();
  renderRound();
  setHintReady(true);
  if (play.show_model) showModel();
  else { setTimeout(sayFirst, 350); setTimeout(showDemo, 900); }
}

/** Progress: one dot per screen (not per word), the current screen highlighted. */
export function renderSylProgress() {
  const starts = sylScreens(run.words.length);
  const n = starts.length;
  const at = Math.max(0, starts.filter((x) => x <= run.index).length - 1);
  $("progress-text").textContent = `${at + 1}/${n}`;
  const bar = $("progress-bar");
  bar.setAttribute("aria-valuemax", String(n));
  bar.setAttribute("aria-valuenow", String(at + 1));
  bar.setAttribute("aria-valuetext", t("Écran {i} sur {n}", { i: at + 1, n }));
  $("progress-fill").style.width = (at / n) * 100 + "%";
  $("progress-dots").replaceChildren(...Array.from({ length: n }, (_, i) => el("span", { className: i < at ? "done" : i === at ? "current" : "" })));
}

/** The words on the screen, one after the other (the big 🔊). */
export function sayWords() {
  const btn = $("speak-btn");
  const current = round;
  btn.classList.add("speaking");
  const next = (i) => {
    if (round !== current || i >= current.words.length) { btn.classList.remove("speaking"); return; }
    const w = current.words[i].word;
    speech.say(w.say || w.text, { audioUrl: audioUrl(w), lang: wordLang(w), onEnd: () => setTimeout(() => next(i + 1), 500) });
  };
  next(0);
  setTimeout(() => btn.classList.remove("speaking"), 4000 * current.words.length);
}

/** A single word (the small 🔊 in front of its line). */
function sayOne(w, btn) {
  btn.classList.add("speaking");
  speech.say(w.say || w.text, { audioUrl: audioUrl(w), lang: wordLang(w), onEnd: () => btn.classList.remove("speaking") });
  setTimeout(() => btn.classList.remove("speaking"), 4000);
}

/** Size of the tiles: the longest line (in letters and syllables) must fit the width of the screen. */
export function sylLayoutSize() {
  const avail = Math.min(window.innerWidth, 980) - 40 - 64; // 64: the small 🔊 in front of each word
  const rows = round.words.map((w) => {
    const chunks = w.parts.filter((p) => p.chunk);
    return { letters: chunks.reduce((a, p) => a + Array.from(p.chunk.text).length, 0), chunks: chunks.length };
  });
  const widest = Math.max(...rows.map((r) => r.letters * 0.62 + r.chunks * 0.75), 2);
  const gap = play.settings.spacing ? 16 : 8;
  const scale = { large: 1.15, xlarge: 1.3 }[play.settings.size] || 1;
  const fit = Math.floor((avail - 8 * gap) / widest);
  document.documentElement.style.setProperty("--tile-size", Math.round(Math.max(40, Math.min(72 * scale, fit))) + "px");
}

export function renderSylRound() {
  const rows = round.words.map((w, wi) => {
    const speak = el("button", { type: "button", className: "btn btn-listen btn-listen-small", "aria-label": t("Écouter le mot {n}", { n: wi + 1 }), textContent: "🔊" });
    speak.addEventListener("click", () => sayOne(w.word, speak));
    const row = el("div", { className: "syl-row", role: "group", "aria-label": t("Mot {n}", { n: wi + 1 }) }, speak);
    let group = el("div", { className: "slot-word" });
    w.parts.forEach((p) => {
      if (p.fixed != null) {
        // Article, space or hyphen: displayed as is; a space separates two blocks.
        for (const ch of Array.from(p.fixed)) {
          if (ch === " ") { if (group.childNodes.length) row.append(group); group = el("div", { className: "slot-word" }); continue; }
          const last = group.lastElementChild;
          if (last && last.classList.contains("fixed-char")) last.textContent += ch;
          else group.append(el("span", { className: "fixed-char article", textContent: ch }));
        }
        return;
      }
      const idx = p.slot;
      const slot = document.createElement("div");
      slot.className = "slot syl-slot";
      // "With help" level and coloured syllables: alternating colours, as in the other exercises.
      if (play.level === "help" && play.settings.syllables) slot.classList.add(round.slots[idx].k % 2 ? "syl-b" : "syl-a");
      slot.dataset.slot = idx;
      const tid = round.placement[idx];
      if (tid != null) {
        slot.classList.add("filled");
        slot.appendChild(tileEl(round.tiles.find((t) => t.id === tid), idx));
      }
      if (round.locked[idx]) slot.classList.add("right");
      group.append(slot);
    });
    if (group.childNodes.length) row.append(group);
    return row;
  });
  $("slots").replaceChildren(...rows);
  const tray = $("tray");
  tray.innerHTML = "";
  const placed = new Set(round.placement.filter((x) => x != null));
  round.tiles.forEach((t) => { if (!placed.has(t.id)) tray.appendChild(tileEl(t, null)); });
  $("validate-btn").disabled = round.done || round.placement.some((x) => x == null);
}

/** What the child put for a word: the placed syllables, including the ready-made article. */
function sylAnswer(w) {
  return w.parts.map((p) => {
    if (p.fixed != null) return { text: p.fixed, fixed: true };
    const tile = round.tiles.find((x) => x.id === round.placement[p.slot]);
    return { text: tile ? tile.ch : "?", mask: tile ? tile.silent : "0", ok: isRight(p.slot) };
  });
}

export function validateSyl() {
  round.attempts++;
  const ok = checkRound();
  const wordOk = round.words.map((w, wi) => round.slots.every((sl, i) => sl.wi !== wi || ok[i]));
  round.words.forEach((w, wi) => {
    if (w.firstOk != null && w.done) return;
    w.attempts++;
    if (w.firstOk == null) {
      w.firstOk = wordOk[wi];
      w.firstAnswer = sylAnswer(w).map((a) => a.text).join("");
      w.sylAnswer = sylAnswer(w);
    }
    if (wordOk[wi]) w.done = true;
  });
  const allGood = wordOk.every(Boolean);
  const results = () => round.words.map((w) => ({
    word: w.word, success: w.firstOk && w.attempts === 1 && !w.skipped, skipped: !!w.skipped, attempts: w.attempts || 1, hints: w.hints,
    firstAnswer: w.firstAnswer, sylAnswer: w.sylAnswer,
  }));

  if (play.mode === "continuous") {
    run.results.push(...results());
    round.done = true;
    $("validate-btn").disabled = true;
    sfx.drop();
    nextWord(250);
    return;
  }
  if (allGood) {
    round.done = true;
    round.locked.fill(true);
    run.results.push(...results());
    renderRound();
    $("slots").classList.add("celebrate");
    setTimeout(() => $("slots").classList.remove("celebrate"), 700);
    const c = cheer();
    setFeedback(c, "good");
    sfx.good();
    celebrate(24);
    readFeedback(c, "bravo");
    nextWord(1600);
    return;
  }
  // The right syllables stay in place, the wrong ones are marked.
  ok.forEach((good, i) => { if (good) round.locked[i] = true; });
  renderRound();
  ok.forEach((good, i) => {
    const slot = !good && document.querySelector(`.slot[data-slot="${i}"]`);
    if (!slot) return;
    slot.classList.add("wrong");
    const tile = slot.querySelector(".tile");
    if (tile) tile.setAttribute("aria-label", tile.getAttribute("aria-label") + t(", à changer"));
  });
  const bad = ok.filter((g) => !g).length;
  const right = ok.filter(Boolean).length;
  const well = right ? tn(right, "{n} syllabe bien placée ✓.", "{n} syllabes bien placées ✓.") + " " : t("Presque !") + " ";
  const msg = well + (bad === 1 ? t("Change la syllabe marquée ✗.") : t("Change les {n} syllabes marquées ✗.", { n: bad }))
    + (play.level === "help" && round.hintReady ? " " + t("L'ampoule peut t'aider 💡") : "");
  setFeedback(msg, "bad");
  if (!calm()) sfx.bad();
  readFeedback(msg);
  $("validate-btn").disabled = false;
}

/** "Skip": the words already right keep their result, the others are counted as to review. */
export function skipSyl() {
  round.words.forEach((w, wi) => {
    if (w.done) return;
    w.skipped = true;
    w.attempts = Math.max(1, w.attempts);
    if (w.firstAnswer == null && round.slots.some((sl, i) => sl.wi === wi && round.placement[i] != null)) {
      w.firstAnswer = sylAnswer(w).map((a) => a.text).join("");
      w.sylAnswer = sylAnswer(w);
    }
  });
  run.results.push(...round.words.map((w) => ({
    word: w.word, success: !w.skipped && w.firstOk && w.attempts === 1, skipped: !!w.skipped, attempts: w.attempts || 1, hints: w.hints,
    firstAnswer: w.firstAnswer, sylAnswer: w.sylAnswer,
  })));
  $("validate-btn").disabled = true;
  $("skip-btn").disabled = true;
  if (play.mode === "immediate") {
    // We show the right words before moving on.
    $("slots").replaceChildren(...round.words.map((w) => wordRow(displayText(w.word.text), w.word, null, null, null)));
    $("tray").replaceChildren();
    setFeedback(t("Pas grave ! Voici les mots. 👀"), "good");
    $("clear-btn").classList.add("hidden");
    sayWords();
    nextWord(2600 + 1200 * round.words.length);
  } else {
    nextWord(250);
  }
}

/** Answer given in non-stop mode: the placed syllables, the wrong ones marked ✗. */
export function sylAnswerRow(parts) {
  return el("div", { className: "result-syl" },
    el("span", { className: "result-label", textContent: t("Ta réponse") }),
    el("div", { className: "result-word" }, ...parts.map((p) => (p.fixed
      ? el("span", { className: "result-fixed", textContent: p.text })
      : el("span", { className: "mini syl-mini" + (p.ok ? "" : " err") }, ...Array.from(p.text).map((c, i) => el("span", {
        className: (p.mask[i] === "1" ? "silent" : "") + (mirrorClass(c) ? " " + mirrorClass(c) : ""), textContent: c,
      })))))));
}
