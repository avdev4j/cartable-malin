/* Déroulé d'une série : lancer un exercice, écouter, passer, aller au suivant. */
import { speech } from "../audio.js";
import { t } from "../i18n.js";
import { $, el, isLetter } from "../util.js";
import { renderChoices, showTip, startChoiceRound } from "./choose.js";
import { setFeedback } from "./feedback.js";
import { perLetter, wordRow } from "./letters.js";
import { checkTyped, groupsPicture, multDone, multSay, numbersPicture, renderBuild, renderTyped, skipMultRound, startBuildRound, startTypeRound, typeBack, typeDigit } from "./mult.js";
import { skipOrder, startOrderRound } from "./order.js";
import { drawRead, sayPage } from "./read.js";
import { showListResults } from "./results.js";
import { checkRound, renderRound, startSpellRound, validate } from "./spell.js";
import { audioUrl, chain, INSTRUCTIONS, isSentence, play, round, run, setChain, SLOT_KINDS, STAGE_INFO, stagesOf, waitForNext, wordLang } from "./state.js";
import { renderSylProgress, sayWords, skipSyl, startSylRound } from "./syllables.js";
import { moveTile } from "./tiles.js";
import { onWriteKey, renderWrite, skipWrite, startWriteRound } from "./write.js";

/** Tables à trou : les mêmes façons de jouer, avec leurs noms. */
const HOLE_STAGE = { choose: "Trouver le nombre qui manque", type: "Écrire le nombre qui manque" };

/** Façon de jouer en cours (tables) : la consigne change avec elle. */
export function setMultStage(mode) {
  play.mult_mode = mode;
  const hole = play.kind === "mult" && (chain ? chain.word : play.lists[0]?.words[0])?.hole;
  const instrKey = hole ? (mode === "type" ? "instr_hole_type" : "instr_hole") : mode === "build" ? "instr_mult_fill" : mode === "type" ? "instr_mult_type" : "instr_" + play.kind;
  play.instrKey = instrKey;
  $("instruction").textContent = t(INSTRUCTIONS[instrKey.replace("instr_", "")]);
  $("instruction").parentElement.querySelector(".btn-say").dataset.key = instrKey;
}
function renderStageDots() {
  const box = $("mult-stages");
  const ms = chain.stages;
  box.classList.toggle("hidden", ms.length < 2);
  box.replaceChildren(...ms.map((m, i) => el("li", {
    className: "path-dot" + (i < chain.stage ? " done" : i === chain.stage ? " now" : ""), "aria-current": i === chain.stage ? "step" : null,
    "aria-label": t(chain.word.hole ? HOLE_STAGE[m] : STAGE_INFO[m][1]) + (i < chain.stage ? t(", fini") : i === chain.stage ? t(", en cours") : ""),
  }, el("span", { "aria-hidden": "true", textContent: i < chain.stage ? "✔" : STAGE_INFO[m][0] }))));
}

/** Points de progression : un par mot, le mot en cours est mis en avant. */
export function renderProgress() {
  if (round && round.isSyl) return renderSylProgress();
  const n = run.words.length;
  $("progress-text").textContent = `${run.index + 1}/${n}`;
  const bar = $("progress-bar");
  bar.setAttribute("aria-valuemax", String(n));
  bar.setAttribute("aria-valuenow", String(run.index + 1));
  bar.setAttribute("aria-valuetext", play.kind === "mult" ? t("Calcul {i} sur {n}", { i: run.index + 1, n }) : isSentence() ? t("Phrase {i} sur {n}", { i: run.index + 1, n }) : t("Mot {i} sur {n}", { i: run.index + 1, n }));
  $("progress-fill").style.width = (run.index / n) * 100 + "%";
  $("progress-dots").replaceChildren(...(n <= 20 ? Array.from({ length: n }, (_, i) =>
    el("span", { className: i < run.index ? "done" : i === run.index ? "current" : "" })) : []));
}

/** Le calcul doit se voir : le haut de la page, ou plus bas s'il n'y tient pas (téléphone couché). */
function showQuestion() {
  const seen = () => { const r = $("prompt").getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; };
  if (play.kind !== "mult" || seen()) return;
  window.scrollTo(0, 0);
  if (!seen()) $("prompt").scrollIntoView({ block: "start" });
}

export function startRound() {
  drawRound();
  showQuestion(); // l'étape d'avant pouvait être longue (groupes à construire)
}
function drawRound() {
  const word = run.words[run.index];
  if (play.kind === "mult") {
    if (!chain || chain.word !== word) setChain({ word, stages: stagesOf(word), stage: 0, done: [] });
    setMultStage(chain.stages[chain.stage]);
    renderStageDots();
  }
  const choiceKind = !SLOT_KINDS.includes(play.kind);
  $("slots").classList.toggle("hidden", choiceKind);
  $("slots").classList.toggle("syl-rows", play.kind === "syllables");
  $("slots").setAttribute("aria-label", play.kind === "syllables" ? t("Cases des mots") : play.kind === "order" ? t("Cases de la phrase") : t("Cases du mot"));
  $("tray").classList.toggle("hidden", choiceKind);
  $("validate-btn").classList.toggle("hidden", choiceKind);
  const multPlay = play.kind === "mult" && play.mult_mode !== "choose";
  const write = play.kind === "write";
  $("screen-game").classList.toggle("writing", write);
  $("screen-game").classList.toggle("sums", play.kind === "mult");
  $("choices").classList.toggle("hidden", !choiceKind || multPlay || write);
  // Tables « Avec aide » : une image des groupes à côté du calcul, pour pouvoir compter si besoin.
  const picture = play.kind === "mult" && play.mult_mode === "choose" && play.level === "help";
  $("mult-play").classList.toggle("hidden", !multPlay && !picture && !write);
  $("game-area").classList.toggle("numbers-first", picture && word.op !== "x");
  $("game-area").classList.toggle("groups-last", picture && word.op === "x");
  if (picture) $("mult-play").replaceChildren(word.op === "x" ? groupsPicture(word) : numbersPicture(word));
  const gap = play.kind === "homophones";
  $("prompt").classList.toggle("hidden", play.kind !== "mult" && !gap);
  $("prompt").classList.toggle("sentence", gap);
  $("gap-tip-row").classList.add("hidden");
  if (multPlay) return play.mult_mode === "build" ? startBuildRound(word) : startTypeRound(word);
  if (write) return startWriteRound(word);
  if (choiceKind) return startChoiceRound(word);
  if (play.kind === "syllables") return startSylRound();
  if (play.kind === "order") return startOrderRound(word);
  return startSpellRound(word);
}

export function sayWord() {
  if (play && play.kind === "read") return sayPage();
  if (!round) return;
  if (round.isSyl) return sayWords();
  const btn = $("speak-btn");
  btn.classList.add("speaking");
  // Un calcul se lit dans la langue de l'interface ; un mot, dans sa langue.
  if (play.kind === "mult") speech.say(multSay(round.word), { onEnd: () => btn.classList.remove("speaking") });
  else speech.say(round.word.text, { audioUrl: audioUrl(round.word), lang: wordLang(round.word), onEnd: () => btn.classList.remove("speaking") });
  setTimeout(() => btn.classList.remove("speaking"), 4000);
}

/**
 * Clavier (ordinateur) : taper une lettre la pose dans la première case libre,
 * Retour arrière enlève la dernière lettre posée, Entrée valide.
 */
export function onKey(e) {
  // Entrée sur un bouton qui a le focus (Tab) déclenche ce bouton, pas la validation.
  if (e.key === "Enter" && e.target.closest && e.target.closest("button, a, [role=button]")) return;
  if (round && round.typed && !round.done && !e.ctrlKey && !e.metaKey && !e.altKey && $("screen-game").classList.contains("active")
    && $("font-panel").classList.contains("hidden") && !(e.target.closest && e.target.closest("input, textarea, select"))) {
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); typeDigit(e.key); }
    else if (e.key === "Backspace") { e.preventDefault(); typeBack(); }
    else if (e.key === "Enter") { e.preventDefault(); checkTyped(); }
    return;
  }
  if (round && round.write && !e.ctrlKey && !e.metaKey && !e.altKey && $("screen-game").classList.contains("active")
    && $("font-panel").classList.contains("hidden") && !(e.target.closest && e.target.closest("input, textarea, select"))) return onWriteKey(e);
  if (!round || round.done || round.choice || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!document.getElementById("screen-game").classList.contains("active")) return;
  if (!$("model-wrap").classList.contains("hidden") || !$("font-panel").classList.contains("hidden")) return;
  if (e.target.closest && e.target.closest("input, textarea, select")) return;
  if (e.key === "Enter") {
    if (!$("validate-btn").disabled) { e.preventDefault(); validate(); }
    return;
  }
  if (e.key === "Backspace") {
    e.preventDefault();
    for (let i = round.placement.length - 1; i >= 0; i--) {
      if (round.placement[i] != null && !round.locked[i]) { moveTile(round.placement[i], null); return; }
    }
    return;
  }
  if (round.isSyl || round.isOrder || Array.from(e.key).length !== 1 || !isLetter(e.key)) return;
  const free = round.placement.findIndex((x, i) => x == null && !round.locked[i]);
  if (free === -1) return;
  const key = e.key.toLocaleLowerCase("fr-FR");
  const placed = new Set(round.placement.filter((x) => x != null));
  const candidates = round.tiles.filter((t) => !placed.has(t.id) && t.ch.toLocaleLowerCase("fr-FR") === key);
  if (!candidates.length) return;
  e.preventDefault();
  // Au clavier, une lettre muette et la même lettre qui se prononce s'écrivent pareil : on prend celle qui va dans cette case.
  const tile = candidates.find((t) => t.silent === round.slots[free].silent) || candidates[0];
  moveTile(tile.id, free);
}

/** L'enfant n'y arrive pas : on passe au mot suivant (compté comme à revoir). */
export function skipWord() {
  if (!round || round.done) return;
  round.done = true;
  if (round.multPlay) return skipMultRound();
  if (round.isSyl) return skipSyl();
  if (round.isOrder) return skipOrder();
  if (round.write) return skipWrite();
  if (round.choice) {
    run.results.push({ word: round.word, success: false, skipped: true, attempts: Math.max(1, round.attempts), hints: 0, firstAnswer: round.firstAnswer });
    $("skip-btn").disabled = true;
    renderChoices(); // montre la bonne réponse
    if (play.kind === "homophones") showTip();
    setFeedback(t("Pas grave ! Voici la bonne réponse. 👀"), "good");
    $("clear-btn").classList.add("hidden");
    if (play.kind === "mult") speech.say(multDone(round.word)); else sayWord();
    nextWord(2600);
    return;
  }
  const answer = round.placement.map((tid) => round.tiles.find((t) => t.id === tid) || null);
  run.results.push({
    word: round.word, success: false, skipped: true, attempts: Math.max(1, round.attempts), hints: round.hints,
    firstAnswer: round.firstAnswer, ...perLetter(answer, checkRound()),
  });
  $("validate-btn").disabled = true;
  $("skip-btn").disabled = true;
  if (play.mode === "immediate") {
    // On montre le bon mot avant de passer au suivant.
    $("slots").replaceChildren(wordRow(round.chars, round.word, null, null, null));
    $("tray").replaceChildren();
    setFeedback(t("Pas grave ! Voici le mot. 👀"), "good");
    $("clear-btn").classList.add("hidden");
    sayWord();
    nextWord(2600);
  } else {
    nextWord(250);
  }
}

export function nextWord(delay) {
  const current = round;
  const last = run.results[run.results.length - 1];
  const moreStages = !!(chain && last && last.word === chain.word && !last.skipped && chain.stage < chain.stages.length - 1);
  const go = () => {
    if (!round || round !== current) return; // la séance a été quittée entre-temps
    if (moreStages) {
      // Même calcul, façon de jouer suivante (construire, puis trouver parmi 3, puis écrire).
      chain.done.push(run.results.pop());
      chain.stage++;
      return startRound();
    }
    if (chain && chain.done.length && last && last.word === chain.word) {
      // Un seul résultat par calcul : juste du premier coup si chaque façon de jouer l'a été.
      const all = [...chain.done, last];
      last.success = !last.skipped && all.every((r) => r.success);
      last.attempts = all.reduce((n, r) => n + (r.attempts || 1) - 1, 1); // 1 : aucun essai de trop, il monte d'une boîte
      chain.done = [];
    }
    run.index += current.count || 1; // syllabes : plusieurs mots sur le même écran
    if (run.index >= run.words.length) showListResults();
    else startRound();
  };
  // Après une réponse juste ou un mot passé, l'enfant qui le souhaite passe lui-même au suivant.
  if (waitForNext() && delay > 1000) {
    const btn = $("next-word-btn");
    if (play.kind === "mult") btn.textContent = moreStages ? t("➡ Continuer") : t("➡ Calcul suivant");
    $("validate-btn").classList.add("hidden");
    btn.classList.remove("hidden");
    if (play.kind === "mult") { showQuestion(); btn.scrollIntoView({ block: "nearest" }); }
    btn.onclick = () => { btn.onclick = null; $("validate-btn").classList.toggle("hidden", !SLOT_KINDS.includes(play.kind)); go(); };
    setTimeout(() => btn.focus({ preventScroll: true }), 50);
    return;
  }
  setTimeout(go, delay);
}

/** Redessine l'exercice en cours avec la fonction qui correspond à son type (mots, choix, tables). */
export function redrawRound() {
  if (play && play.kind === "read" && play.read.shown) return drawRead();
  if (!round) return;
  if (round.write) renderWrite();
  else if (round.typed) renderTyped();
  else if (round.build) renderBuild();
  else if (round.choice) renderChoices();
  else renderRound();
}
