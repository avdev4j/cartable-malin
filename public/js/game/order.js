/* Activité « remettre la phrase en ordre » : une tuile par mot, une case par place dans la phrase. */
import { sfx } from "../audio.js";
import { t, tn } from "../i18n.js";
import { sentenceParts } from "../sentence.js";
import { $, el, shuffle } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { nextWord, renderProgress, sayWord } from "./round.js";
import { calm, listName, play, round, run, setRound } from "./state.js";
import { layoutSize, setHintReady, showDemo, tileEl } from "./tiles.js";

export function startOrderRound(word) {
  const parts = sentenceParts(word.text);
  let tiles = parts.map((ch, i) => ({ id: i, ch, silent: "", word: true }));
  let tries = 0;
  do { tiles = shuffle(tiles); } while (tiles.every((x, i) => x.ch === parts[i]) && ++tries < 20);
  setRound({
    word, parts, tiles, isOrder: true,
    slots: parts.map((expected) => ({ expected, silent: "" })),
    placement: parts.map(() => null), locked: parts.map(() => false), given: new Set(),
    attempts: 0, hints: 0, firstAnswer: null, done: false,
  });
  renderProgress();
  $("list-name").textContent = listName(run.list);
  setFeedback("");
  $("skip-btn").disabled = false;
  $("next-word-btn").classList.add("hidden");
  $("clear-btn").classList.remove("hidden");
  $("model-again").classList.add("hidden");
  layoutSize();
  renderOrderRound();
  setHintReady(true);
  // La phrase entendue donne l'ordre : elle est lue d'office avec aide seulement, sinon l'enfant touche 🔊 s'il en a besoin.
  setTimeout(() => sayFirst(play.level === "help"), 350);
  setTimeout(showDemo, 900);
}

/** Tuiles assez petites pour que le mot le plus long tienne sur un petit écran. */
export function orderLayoutSize() {
  const avail = Math.min(window.innerWidth, 980) - 72;
  const longest = Math.max(...round.parts.map((p) => Array.from(p).length));
  const scale = { large: 1.15, xlarge: 1.3 }[play.settings.size] || 1;
  const fit = avail / (longest * (play.settings.spacing ? 0.46 : 0.38) + 0.5);
  document.documentElement.style.setProperty("--tile-size", Math.round(Math.max(30, Math.min(56 * scale, fit))) + "px");
}

export function renderOrderRound() {
  $("slots").replaceChildren(el("div", { className: "slot-word" }, ...round.slots.map((_, i) => {
    const tid = round.placement[i];
    const slot = el("div", { className: "slot word-slot" + (tid != null ? " filled" : "") + (round.locked[i] ? " right" : "") });
    slot.dataset.slot = i;
    if (tid != null) slot.append(tileEl(round.tiles.find((x) => x.id === tid), i));
    return slot;
  })));
  const placed = new Set(round.placement);
  $("tray").replaceChildren(...round.tiles.filter((x) => !placed.has(x.id)).map((x) => tileEl(x, null)));
  $("validate-btn").disabled = round.done || round.placement.some((x) => x == null);
}

const placedText = (i) => { const x = round.tiles.find((y) => y.id === round.placement[i]); return x ? x.ch : "…"; };
const answerText = () => round.slots.map((_, i) => placedText(i)).join(" ");
const result = (success, extra = {}) => run.results.push({
  word: round.word, success, attempts: Math.max(1, round.attempts), hints: round.hints, firstAnswer: round.firstAnswer, chosen: round.firstAnswer, ...extra,
});

export function validateOrder() {
  round.attempts++;
  if (round.firstAnswer == null) round.firstAnswer = answerText();
  const ok = round.slots.map((s, i) => placedText(i) === s.expected);
  const all = ok.every(Boolean);
  if (play.mode === "continuous") {
    result(all, { attempts: 1 });
    round.done = true;
    $("validate-btn").disabled = true;
    sfx.drop();
    nextWord(250);
    return;
  }
  ok.forEach((good, i) => { if (good) round.locked[i] = true; });
  if (all) {
    round.done = true;
    result(round.attempts === 1);
    renderOrderRound();
    const c = cheer();
    setFeedback(c, "good");
    sfx.good();
    celebrate(24);
    readFeedback(c, "bravo");
    nextWord(2000);
    return;
  }
  renderOrderRound();
  ok.forEach((good, i) => {
    if (good) return;
    const slot = document.querySelector(`.slot[data-slot="${i}"]`);
    slot.classList.add("wrong");
    const tile = slot.querySelector(".tile");
    tile.setAttribute("aria-label", tile.getAttribute("aria-label") + t(", à changer"));
  });
  // D'abord ce qui est juste, ensuite ce qu'il reste à changer (jamais un seul : deux mots au moins sont échangés).
  const right = ok.filter(Boolean).length;
  const msg = (right ? tn(right, "{n} mot bien placé ✓.", "{n} mots bien placés ✓.") : t("Presque !"))
    + " " + t("Change l'ordre des {n} mots marqués ✗.", { n: ok.length - right })
    + (play.level === "help" && round.hintReady ? " " + t("L'ampoule peut t'aider 💡") : "");
  setFeedback(msg, "bad");
  if (!calm()) sfx.bad();
  readFeedback(msg);
}

/** Phrase passée : on la montre en entier et on la lit, sauf en mode continu (tout est montré à la fin). */
export function skipOrder() {
  result(false, { skipped: true });
  $("validate-btn").disabled = true;
  $("skip-btn").disabled = true;
  if (play.mode !== "immediate") return nextWord(250);
  round.placement = round.parts.map((_, i) => i);
  round.locked.fill(true);
  renderOrderRound();
  $("clear-btn").classList.add("hidden");
  setFeedback(t("Pas grave ! Voici la phrase. 👀"), "good");
  sayWord();
  nextWord(4000);
}
