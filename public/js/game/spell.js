/* "Build the word" and "Missing letters" activities: slots and letter tiles. */
import { sfx } from "../audio.js";
import { t, tn } from "../i18n.js";
import { $, articleLength, decoyLetters, displayText, isLetter, shuffle, syllableIndexes } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { gphGroup, gphMarks, gphOn, perLetter } from "./letters.js";
import { showModel } from "./model.js";
import { renderOrderRound, validateOrder } from "./order.js";
import { nextWord, renderProgress } from "./round.js";
import { calm, listName, play, round, run, setRound, wordLang } from "./state.js";
import { renderSylRound, validateSyl } from "./syllables.js";
import { layoutSize, setHintReady, showDemo, tileEl } from "./tiles.js";

/** Build the word, or fill in the missing letters: slots and letter tiles. */
export function startSpellRound(word) {
  const chars = displayText(word.text);
  const fixedUpTo = play.article ? 0 : articleLength(word.text, wordLang(word)); // « la girafe »: the article is displayed ready-made (unless the option is on)
  const marks = gphMarks(word.text, wordLang(word), word.silent, word.graphemes);
  // Sound blocks, "with help" level: « ou », « ch », « eau » are placed as a single block.
  const unitTiles = gphOn() && play.level === "help" && play.kind === "spell";
  const slots = []; // { ci, expected, silent } (+ end: last letter of a sound block)
  if (unitTiles) {
    marks.units.forEach((u) => {
      if (u.start < fixedUpTo) return;
      const text = chars.slice(u.start, u.end + 1).join("");
      if (u.end === u.start) slots.push({ ci: u.start, expected: text, silent: word.silent.includes(u.start), target: u.target });
      else {
        const mask = Array.from(text).map((_, k) => (word.silent.includes(u.start + k) ? "1" : "0")).join("");
        slots.push({ ci: u.start, end: u.end, expected: text, silent: mask, multi: true, target: u.target });
      }
    });
  } else {
    chars.forEach((ch, ci) => {
      if (isLetter(ch) && ci >= fixedUpTo) slots.push({ ci, expected: ch, silent: word.silent.includes(ci) });
    });
  }
  // We avoid offering the letters already in the right order (if possible).
  let tiles = slots.map((s, i) => ({ id: i, ch: s.expected, silent: s.silent, ...(s.multi ? { syl: true, gph: true } : {}), target: s.target }));
  // Advanced level: a few extra letters, picked at random (often letters that get mixed up).
  if (play.level === "advanced") {
    const extra = Math.max(2, Math.min(4, Math.round(slots.length * 0.4)));
    decoyLetters(word.text.slice(fixedUpTo), extra, wordLang(word)).forEach((ch, k) => tiles.push({ id: slots.length + k, ch, silent: false, decoy: true }));
  }
  const same = (a) => slots.every((s, i) => a[i].ch === s.expected && a[i].silent === s.silent);
  let tries = 0;
  do { tiles = shuffle(tiles); } while (tiles.length > 1 && same(tiles) && ++tries < 20);
  // Missing letters: some of the letters are already placed, the child places the others.
  const placement = new Array(slots.length).fill(null);
  const locked = new Array(slots.length).fill(false);
  const given = new Set();
  if (play.kind === "missing" && slots.length > 1) {
    const missing = missingSlots(slots);
    slots.forEach((sl, i) => {
      if (missing.has(i)) return;
      const t = tiles.find((x) => !x.decoy && x.ch === sl.expected && x.silent === sl.silent && !placement.includes(x.id));
      placement[i] = t.id;
      locked[i] = true;
      given.add(i);
    });
  }

  const syl = syllableIndexes(word.text, wordLang(word));
  slots.forEach((s) => (s.syl = syl[s.ci]));
  setRound({
    word,
    chars,
    fixedUpTo,
    syl,
    marks,
    unitTiles,
    slots,
    tiles,
    placement, // slot -> tile id
    locked,
    given,
    attempts: 0,
    hints: 0,
    firstAnswer: null,
    done: false,
  });

  renderProgress();
  $("list-name").textContent = listName(run.list);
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

/** Letters to find: about 40%, silent letters first (at least one, never all of them). */
function missingSlots(slots) {
  const n = Math.max(1, Math.min(slots.length - 1, Math.round(slots.length * 0.4)));
  const order = shuffle(slots.map((_, i) => i)).sort((a, b) => Number(slots[b].silent) - Number(slots[a].silent));
  return new Set(order.slice(0, n));
}

export function renderRound() {
  if (round.isSyl) return renderSylRound();
  if (round.isOrder) return renderOrderRound();
  const slotsBox = $("slots");
  slotsBox.innerHTML = "";
  // Sound blocks: the slots of one sound are grouped; the arc shows at the "with help" level, or once the word is found.
  const wrap = gphOn() && !round.unitTiles && round.marks;
  const arcs = play.level === "help" || round.done;
  let items = []; // [character position, element] of the current word
  const flush = () => {
    const group = document.createElement("div");
    group.className = "slot-word";
    group.append(...(wrap ? gphGroup(items, round.marks, { tag: "div", show: arcs }) : items.map((x) => x[1])));
    slotsBox.appendChild(group);
    items = [];
  };
  const starts = new Map(round.slots.map((s, i) => [s.ci, i]));
  round.chars.forEach((ch, ci) => {
    if (ch === " ") return flush();
    if (!isLetter(ch) || ci < round.fixedUpTo) {
      // The article (« La », « L' ») forms a single, ready-made block.
      const last = items.length ? items[items.length - 1][1] : null;
      if (ci < round.fixedUpTo && last && last.classList.contains("article")) { last.textContent += ch; return; }
      const fx = document.createElement("span");
      fx.className = "fixed-char" + (ci < round.fixedUpTo ? " article" : "");
      fx.textContent = ch;
      items.push([null, fx]);
      return;
    }
    if (!starts.has(ci)) return; // letter of a sound block, already in its slot
    const idx = starts.get(ci);
    const slot = document.createElement("div");
    slot.className = "slot" + (round.slots[idx].end != null ? " gph-slot" : "");
    // "With help" level: the slots of one syllable have the same background colour.
    if (play.level === "help" && play.settings.syllables) slot.classList.add(round.slots[idx].syl % 2 ? "syl-b" : "syl-a");
    slot.dataset.slot = idx;
    const tid = round.placement[idx];
    if (tid != null) {
      slot.classList.add("filled");
      slot.appendChild(tileEl(round.tiles.find((t) => t.id === tid), idx));
    }
    if (round.locked[idx]) slot.classList.add(round.given.has(idx) ? "given" : "right");
    items.push([ci, slot]);
  });
  flush();

  const tray = $("tray");
  tray.innerHTML = "";
  const placed = new Set(round.placement.filter((x) => x != null));
  round.tiles.forEach((t) => { if (!placed.has(t.id)) tray.appendChild(tileEl(t, null)); });

  $("validate-btn").disabled = round.done || round.placement.some((x) => x == null);
}

export function checkRound() {
  return round.slots.map((s, i) => {
    const t = round.tiles.find((x) => x.id === round.placement[i]);
    return !!t && t.ch === s.expected && t.silent === s.silent;
  });
}

export function validate() {
  if (!round || round.done || round.placement.some((x) => x == null)) return;
  if (round.isSyl) return validateSyl();
  if (round.isOrder) return validateOrder();
  round.attempts++;
  // First answer given, kept for the history (the guide can look at the mistakes).
  if (round.firstAnswer == null) {
    const out = round.chars.slice();
    round.slots.forEach((s, i) => {
      const tl = round.tiles.find((x) => x.id === round.placement[i]);
      out[s.ci] = tl ? tl.ch : "?";
      for (let k = s.ci + 1; k <= (s.end ?? s.ci); k++) out[k] = ""; // sound block: one slot for several letters
    });
    round.firstAnswer = out.join("");
  }
  const ok = checkRound();
  const allGood = ok.every(Boolean);

  if (play.mode === "continuous") {
    run.results.push({
      word: round.word,
      ...perLetter(round.placement.map((tid) => round.tiles.find((t) => t.id === tid)), ok),
      success: allGood,
      attempts: 1,
      hints: round.hints,
      firstAnswer: round.firstAnswer,
    });
    round.done = true;
    $("validate-btn").disabled = true;
    sfx.drop();
    nextWord(250);
    return;
  }

  // Instant feedback mode
  if (allGood) {
    round.done = true;
    round.locked.fill(true);
    run.results.push({ word: round.word, attempts: round.attempts, hints: round.hints, firstAnswer: round.firstAnswer, success: round.attempts === 1 });
    renderRound();
    document.querySelectorAll(".slot").forEach((s) => s.classList.add("right"));
    $("slots").classList.add("celebrate");
    setTimeout(() => $("slots").classList.remove("celebrate"), 700);
    const c = cheer();
    setFeedback(c, "good");
    sfx.good();
    celebrate(24);
    readFeedback(c, "bravo");
    nextWord(1600);
  } else {
    // The right letters stay in place (locked), the wrong ones are marked.
    ok.forEach((good, i) => { if (good) round.locked[i] = true; });
    renderRound();
    ok.forEach((good, i) => {
      const slot = !good && document.querySelector(`.slot[data-slot="${i}"]`);
      if (!slot) return;
      slot.classList.add("wrong");
      const tl = slot.querySelector(".tile");
      if (tl) tl.setAttribute("aria-label", tl.getAttribute("aria-label") + t(", à changer"));
    });
    // First what is right, then what is left to change.
    const n = ok.filter((g) => !g).length;
    const right = ok.filter((g, i) => g && !round.given.has(i)).length;
    const well = right ? tn(right, "{n} lettre bien placée ✓.", "{n} lettres bien placées ✓.") : t("Presque !");
    const msg = well + " " + (n === 1 ? t("Change la lettre marquée ✗.") : t("Change les {n} lettres marquées ✗.", { n }))
      + (play.level === "help" && round.hintReady ? " " + t("L'ampoule peut t'aider 💡") : "");
    setFeedback(msg, "bad");
    if (!calm()) sfx.bad();
    readFeedback(msg, "almost");
    $("validate-btn").disabled = false;
  }
}
