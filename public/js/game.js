/* The child's game: building the words of a session, group by group. */
import { setSfx, speech } from "./audio.js";
import { toggleFontPanel } from "./game/comfort.js";
import { hideModel, modelTimer, showModel } from "./game/model.js";
import { clearPause, loadPause, savePause } from "./game/pause.js";
import { onReadTap, startReading, startReadSettings, turnPage } from "./game/read.js";
import { continuePath, renderPathDots, showEnd } from "./game/results.js";
import { onKey, sayWord, setMultStage, skipWord, startRound } from "./game/round.js";
import { validate } from "./game/spell.js";
import { audioUrl, choiceWrong, listName, newId, play, round, run, setChain, setPlay, setRound, setRun, stagesOf, HINT_KINDS, isSentence } from "./game/state.js";
import { clearAll, giveHint, layoutSize } from "./game/tiles.js";
import { targetSounds } from "./graphemes.js";
import { t, tn } from "./i18n.js";
import { drawBands } from "./reading.js";
import { sayText, setPhrases } from "./say.js";
import { $, applyChildSettings, el, show } from "./util.js";

/**
 * Starts a session (data from GET /api/sessions/:id or /api/kid/sessions/:id).
 * apiBase: where to send results and feelings; saveSettings: saves the font/size chosen during the session.
 */
export function startPlay(data, { onExit, apiBase = "/api/sessions", saveSettings = null, loadStep = null, playId = null, send = null, onProgress = null }) {
  // Path: all the steps of one sitting keep the same play id (resuming after a pause included).
  // send: sends results and feelings (the child's go through a queue that waits for the internet to come back);
  // onProgress: a step or the mission is finished (noted on the device, to play without a network).
  setPlay({ ...data, listIndex: 0, onExit, apiBase, saveSettings, loadStep, send, onProgress, playId: playId || (data.path && data.path.play_id) || newId() });
  play.settings = { ...((data.child && data.child.settings) || {}) };
  // Additions and subtractions: the same game as the tables, without the groups to build.
  play.kind = data.kind === "calc" ? "mult" : data.kind || "spell";
  if (play.kind === "read") startReadSettings(data);
  // Short sets (the child's setting): 5 words per set, with the summary in between.
  if (play.settings.short_series) play.lists = shortLists(data);
  setPhrases(data.phrases, data.phrases_base);
  applyChildSettings(play.settings);
  setSfx(play.settings.sounds !== false);
  // Sound blocks: the sound practised in the mission (from the words' tags) gets a colour.
  play.target = targetSounds(data.lists.flatMap((l) => l.words));
  $("hint-btn").classList.toggle("hidden", data.level !== "help" || !HINT_KINDS.includes(play.kind));
  $("play-intro-avatar").textContent = data.child ? data.child.avatar : "🎒";
  $("play-intro-title").textContent = data.child ? t("Salut {name} !", { name: data.child.name }) : t("C'est parti !");
  const nWords = data.lists.reduce((n, l) => n + l.words.length, 0);
  $("play-intro-text").textContent = {
    spell: () => tn(nWords, "{n} mot à reconstruire.", "{n} mots à reconstruire."),
    missing: () => tn(nWords, "{n} mot à compléter : trouve les lettres qui manquent.", "{n} mots à compléter : trouve les lettres qui manquent."),
    choose: () => tn(nWords, "{n} mot : écoute, puis trouve le mot bien écrit parmi {k}.", "{n} mots : écoute, puis trouve le mot bien écrit parmi {k}.", { k: choiceWrong() + 1 }),
    syllables: () => tn(nWords, "{n} mot à reconstruire avec ses syllabes, {k} à la fois.", "{n} mots à reconstruire avec leurs syllabes, {k} à la fois.", { k: Math.min(nWords, play.syl_max || 3) }),
    write: () => tn(nWords, "{n} mot à écrire.", "{n} mots à écrire."),
    order: () => tn(nWords, "{n} phrase à remettre dans l'ordre.", "{n} phrases à remettre dans l'ordre."),
    homophones: () => tn(nWords, "{n} phrase où il manque un mot.", "{n} phrases où il manque un mot."),
    mult: () => data.lists.some((l) => l.words.some((w) => w.op && w.op !== "x")) ? tn(nWords, "{n} calcul à faire.", "{n} calculs à faire.") : tn(nWords, "{n} calcul de tables de multiplication.", "{n} calculs de tables de multiplication."),
    read: () => tn(play.read.pages.length, "Un texte à lire.", "Un texte à lire, en {n} parties."),
  }[play.kind]();
  // Tables: each sum goes through the chosen ways to play (build, pick out of 3, write), then we move on to the next.
  play.mult_steps = play.kind === "mult" ? (data.mult_steps && data.mult_steps.length ? data.mult_steps : [data.mult_mode || "choose"]) : null;
  const sums = play.kind === "mult" ? data.lists.flatMap((l) => l.words) : [];
  sums.forEach(completeSum);
  // Today's sums mix tables and additions: we only announce the ways to play that will be used.
  const ms = (play.mult_steps || []).filter((m) => sums.some((w) => stagesOf(w).includes(m)));
  if (sums.length && !ms.length) ms.push(...stagesOf(sums[0]));
  // Tables with a gap ("7 × ? = 56"): the child looks for the missing number.
  const hole = nWords > 0 && data.lists.every((l) => l.words.every((w) => w.hole));
  if (ms.length > 1) {
    const said = { build: t("tu fais les groupes"), choose: hole ? t("tu trouves le nombre qui manque parmi 3") : t("tu trouves le résultat parmi 3"), type: hole ? t("tu l'écris") : t("tu écris le résultat") };
    const parts = ms.map((m) => said[m]);
    $("play-intro-text").textContent += " " + t("Pour chaque calcul, {first}, puis {last}.", { first: parts.slice(0, -1).join(", "), last: parts[parts.length - 1] });
  } else if (ms[0] === "build") $("play-intro-text").textContent += " " + t("Tu remplis un groupe d'objets, puis tu le copies.");
  else if (hole) $("play-intro-text").textContent += " " + t("Tu trouves le nombre qui manque.");
  else if (ms[0] === "type") $("play-intro-text").textContent += " " + t("Tu écris toi-même le résultat.");
  // What the child has to do, in 2 or 3 pictures: understood even before reading the instruction.
  const steps = {
    spell: [["🔊", "J'écoute le mot"], ["🔤", "Je range les lettres"], ["✔", "Je valide"]],
    missing: [["🔊", "J'écoute le mot"], ["🧩", "J'ajoute les lettres qui manquent"], ["✔", "Je valide"]],
    choose: [["🔊", "J'écoute le mot"], ["👀", "Je touche le mot bien écrit"]],
    syllables: [["🔊", "J'écoute les mots"], ["🧱", "Je range les syllabes"], ["✔", "Je valide"]],
    write: [["🔊", "J'écoute le mot"], ["✍️", "J'écris le mot avec le clavier"], ["✔", "Je valide"]],
    order: [["👀", "Je lis les mots"], ["🧵", "Je les range pour faire une phrase"], ["✔", "Je valide"]],
    homophones: [["👀", "Je lis la phrase"], ["👆", "Je touche le mot qui manque"]],
    mult: [["👀", "Je lis le calcul"], ["👆", hole ? "Je touche le nombre qui manque" : "Je touche le résultat"]],
    read: [["👀", "Je lis le texte"], ["👆", "Je touche un mot pour l'entendre"], ["✔", "Je touche « J'ai fini de lire »"]],
    mult_type: [["👀", "Je lis le calcul"], ["⌨️", hole ? "J'écris le nombre qui manque" : "J'écris le résultat"], ["✔", "Je valide"]],
    mult_build: [["🍎", "Je remplis un groupe"], ["✨", "Je le copie"], ["✔", "Je valide"]],
    mult_chain: ms.map((m) => ({ build: ["🧺", "Je fais les groupes"], choose: ["🎯", hole ? "Je trouve le nombre qui manque" : "Je trouve le résultat parmi 3"], type: ["⌨️", hole ? "J'écris le nombre qui manque" : "J'écris le résultat"] }[m])),
  }[ms.length > 1 ? "mult_chain" : ms[0] && ms[0] !== "choose" ? "mult_" + ms[0] : play.kind] || [];
  if (data.path) $("play-intro-text").textContent = t("Étape {step} sur {total}.", data.path) + " " + $("play-intro-text").textContent;
  renderPathDots($("play-intro-path"), data.path, false);
  $("play-intro-steps").replaceChildren(...steps.map(([icon, text], i) => el("li", { className: "intro-step" },
    el("span", { className: "intro-step-icon", "aria-hidden": "true", textContent: icon }),
    el("span", { className: "intro-step-text", textContent: `${i + 1}. ${t(text)}` }))));
  $("play-intro-start").disabled = play.kind === "read" ? !play.read.pages.length : nWords === 0;
  const sylKind = play.kind === "syllables";
  $("skip-btn").textContent = play.kind === "mult" ? t("⏭ Passer ce calcul") : isSentence() ? t("⏭ Passer cette phrase") : sylKind ? t("⏭ Passer ces mots") : t("⏭ Passer ce mot");
  $("next-word-btn").textContent = play.kind === "mult" ? t("➡ Calcul suivant") : isSentence() ? t("➡ Phrase suivante") : sylKind ? t("➡ Mots suivants") : t("➡ Mot suivant");
  $("speak-btn").setAttribute("aria-label", play.kind === "read" ? t("Écouter le texte") : play.kind === "mult" ? t("Écouter le calcul") : isSentence() ? t("Écouter la phrase") : sylKind ? t("Écouter tous les mots") : t("Écouter le mot"));
  $("read-area").classList.add("hidden");
  $("game-area").classList.remove("hidden");
  play.saidInstr = new Set();
  setChain(null);
  $("mult-stages").classList.add("hidden");
  setMultStage(play.kind === "mult" ? ms[0] : null);
  // A pause in progress on this mission? We offer to resume where the child stopped.
  play.paused = loadPause();
  const p = play.paused;
  $("play-intro-resume").classList.toggle("hidden", !p);
  $("play-intro-paused").classList.toggle("hidden", !p);
  if (p) $("play-intro-paused").textContent = t("Tu avais fait une pause.") + " " + (play.kind === "read"
    ? t("Tu étais à la partie {i} sur {n}.", { i: p.page + 1, n: play.read.pages.length })
    : play.kind === "mult"
      ? tn(p.results.length, "{n} calcul déjà fait.", "{n} calculs déjà faits.")
      : isSentence() ? tn(p.results.length, "{n} phrase déjà faite.", "{n} phrases déjà faites.")
      : tn(p.results.length, "{n} mot déjà fait.", "{n} mots déjà faits."));
  $("play-intro-start").textContent = p ? t("▶ Tout recommencer") : t("▶ Commencer");
  $("play-intro-start").classList.toggle("btn-giant", !p);
  $("play-intro-start").classList.toggle("btn-big", !!p);
  $("play-intro-start").classList.toggle("btn-ghost", !!p);
  $("play-intro-start").classList.toggle("btn-go", !p);
  show("screen-play-intro");
  if (play.settings.read_aloud) setTimeout(() => sayText(`${$("play-intro-title").textContent} ${$("play-intro-text").textContent}`), 300);
  speech.prefetch(data.lists.flatMap((l) => l.words.map(audioUrl).filter(Boolean)));
}

/** Offline copy from before additions existed: its sums are all tables, without the fields added since. */
function completeSum(w) {
  if (!w.op) Object.assign(w, { op: "x", total: w.a * w.b, hole: false, asked: `${w.prompt} = ?`, solved: `${w.prompt} = ${w.text}` });
}

function shortLists(data) {
  const words = data.lists.flatMap((l) => l.words);
  const n = Math.ceil(words.length / 5);
  if (n <= data.lists.length) return data.lists;
  return Array.from({ length: n }, (_, k) => {
    const from = Math.round((k * words.length) / n), to = Math.round(((k + 1) * words.length) / n);
    return { id: `part-${k + 1}`, name: `${listName(data)} · ${t("série {k}/{n}", { k: k + 1, n })}`, words: words.slice(from, to) };
  });
}

function startList(listIndex, words, firstRun, resume = null) {
  play.listIndex = listIndex;
  setChain(null);
  const list = play.lists[listIndex];
  if (!list || !list.words.length) return nextList();
  setRun({ list, words: words || list.words.slice(), index: 0, results: [], firstRun });
  if (resume) { run.results = resume.results; run.index = resume.results.length; }
  show("screen-game");
  startRound();
}

/** Next set of the mission. */
function nextList() {
  for (let i = play.listIndex + 1; i < play.lists.length; i++) {
    if (play.lists[i].words.length) return startList(i, null, true);
  }
  showEnd();
}

function exitPlay() {
  if (play && play.read) play.read.saying = null;
  savePause();
  speech.stop();
  toggleFontPanel(false);
  clearTimeout(modelTimer);
  applyChildSettings(null);
  setSfx(true);
  setRound(null);
  setRun(null);
  const cb = play && play.onExit;
  setPlay(null);
  cb && cb();
}

window.addEventListener("resize", () => { if (play && play.read && play.read.shown) drawBands($("read-text")); });

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------
export function initGame() {
  $("speak-btn").addEventListener("click", () => sayWord());
  $("hint-btn").addEventListener("click", giveHint);
  $("model-skip").addEventListener("click", hideModel);
  $("validate-btn").addEventListener("click", validate);
  $("skip-btn").addEventListener("click", skipWord);
  $("font-btn").addEventListener("click", () => toggleFontPanel());
  $("font-close").addEventListener("click", () => toggleFontPanel(false));
  $("font-backdrop").addEventListener("click", () => toggleFontPanel(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("font-panel").classList.contains("hidden")) toggleFontPanel(false); });
  window.addEventListener("resize", layoutSize);
  document.addEventListener("keydown", onKey);
  $("play-intro-start").addEventListener("click", () => {
    clearPause();
    play.paused = null;
    if (play.kind === "read") return startReading();
    const first = play.lists.findIndex((l) => l.words.length);
    if (first >= 0) startList(first, null, true);
  });
  $("play-intro-resume").addEventListener("click", () => {
    const p = play.paused;
    if (!p) return;
    play.playId = p.playId || play.playId;
    if (p.drawn) play.lists[p.listIndex].words = p.drawn;
    if (play.kind === "read") return startReading(p);
    startList(p.listIndex, null, true, p);
  });
  $("clear-btn").addEventListener("click", clearAll);
  // « Écrire le mot » with a computer keyboard: after a click, the button gives the focus back, otherwise Space and Enter would press it again.
  $("screen-game").addEventListener("click", (e) => { if (e.detail && round && round.write) e.target.closest("button")?.blur(); });
  $("model-again").addEventListener("click", () => { if (round && !round.done) showModel(); });
  $("play-intro-back").addEventListener("click", exitPlay);
  $("quit-btn").addEventListener("click", exitPlay);
  $("retry-btn").addEventListener("click", () => startList(play.listIndex, run.list.words.slice(), false));
  $("fix-btn").addEventListener("click", () => {
    const failed = run.results.filter((r) => !r.success).map((r) => r.word);
    if (failed.length) startList(play.listIndex, failed, false);
  });
  $("next-btn").addEventListener("click", nextList);
  $("results-quit-btn").addEventListener("click", exitPlay);
  $("end-back-btn").addEventListener("click", exitPlay);
  $("path-continue").addEventListener("click", continuePath);
  $("read-prev").addEventListener("click", () => turnPage(-1));
  $("read-next").addEventListener("click", () => turnPage(1));
  $("read-text").addEventListener("click", onReadTap);
  $("path-pause").addEventListener("click", () => { $("path-next").classList.add("hidden"); exitPlay(); });
}
