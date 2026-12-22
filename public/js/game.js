/* Jeu de l'enfant : recomposer les mots d'une session, groupe par groupe. */
import { speech, sfx, confetti, setSfx } from "./audio.js";
import { api } from "./api.js";
import { graphemes, targetSounds } from "./graphemes.js";
import { $, el, show, keepFocus, trapFocus, isLetter, displayText, shuffle, FEELINGS, syllableIndexes, mirrorClass, decoyLetters, applyChildSettings, articleLength, wordDistractors, stickerFor, plainText, serverLabel } from "./util.js";
import { sayText, setPhrases } from "./say.js";
import { t, tn, getLang } from "./i18n.js";
import { READ_DEFAULTS, readPages, renderPage, drawBands } from "./reading.js";

let play = null;  // { id, name, mode, child, lists, listIndex, onExit }
let run = null;   // groupe en cours : { list, words, index, results, firstRun }
let round = null; // mot en cours
let chain = null; // tables : le calcul en cours et les façons de jouer déjà faites { word, stage, done: [résultats] }

/** Langue d'un mot (pour la voix de secours) : le français tant que les mots n'ont pas de langue. */
const wordLang = (w) => w.lang || "fr";
const audioUrl = (w) => (w.has_audio ? `${(play && play.words_base) || "/api/words"}/${w.id}/audio?v=${w.audio_v}` : null);
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/** Envoie les résultats ou le ressenti de la partie en cours. */
function sendPlay(what, body) {
  const url = `${play.apiBase}/${play.id}/${what}`;
  return play.send ? play.send(url, body) : api.post(url, body);
}

/**
 * Lance une session (données de GET /api/sessions/:id ou /api/kid/sessions/:id).
 * apiBase : où envoyer résultats et ressenti ; saveSettings : enregistre police/taille choisies en cours de séance.
 */
export function startPlay(data, { onExit, apiBase = "/api/sessions", saveSettings = null, loadStep = null, playId = null, send = null, onProgress = null }) {
  // Parcours : toutes les étapes d'une même séance gardent le même identifiant de partie (reprise après une pause comprise).
  // send : envoie résultats et ressenti (l'enfant passe par une file qui attend le retour d'internet) ;
  // onProgress : une étape ou la mission est finie (notée sur l'appareil pour jouer sans réseau).
  play = { ...data, listIndex: 0, onExit, apiBase, saveSettings, loadStep, send, onProgress, playId: playId || (data.path && data.path.play_id) || newId() };
  play.settings = { ...((data.child && data.child.settings) || {}) };
  play.kind = data.kind || "spell";
  if (play.kind === "read") startReadSettings(data);
  // Séries courtes (réglage de l'enfant) : 5 mots par série, avec le résumé entre chaque.
  if (play.settings.short_series) play.lists = shortLists(data);
  setPhrases(data.phrases, data.phrases_base);
  applyChildSettings(play.settings);
  setSfx(play.settings.sounds !== false);
  // Sons en blocs : le son travaillé dans la mission (d'après les tags des mots) prend une couleur.
  play.target = targetSounds(data.lists.flatMap((l) => l.words));
  $("hint-btn").classList.toggle("hidden", data.level !== "help" || !SLOT_KINDS.includes(play.kind));
  $("play-intro-avatar").textContent = data.child ? data.child.avatar : "🎒";
  $("play-intro-title").textContent = data.child ? t("Salut {name} !", { name: data.child.name }) : t("C'est parti !");
  const nWords = data.lists.reduce((n, l) => n + l.words.length, 0);
  $("play-intro-text").textContent = {
    spell: () => tn(nWords, "{n} mot à reconstruire.", "{n} mots à reconstruire."),
    missing: () => tn(nWords, "{n} mot à compléter : trouve les lettres qui manquent.", "{n} mots à compléter : trouve les lettres qui manquent."),
    choose: () => tn(nWords, "{n} mot : écoute, puis trouve le mot bien écrit parmi {k}.", "{n} mots : écoute, puis trouve le mot bien écrit parmi {k}.", { k: choiceWrong() + 1 }),
    syllables: () => tn(nWords, "{n} mot à reconstruire avec ses syllabes, {k} à la fois.", "{n} mots à reconstruire avec leurs syllabes, {k} à la fois.", { k: Math.min(nWords, play.syl_max || 3) }),
    mult: () => tn(nWords, "{n} calcul de tables de multiplication.", "{n} calculs de tables de multiplication."),
    read: () => tn(play.read.pages.length, "Un texte à lire.", "Un texte à lire, en {n} parties."),
  }[play.kind]();
  // Tables : chaque calcul passe par les façons de jouer choisies (construire, trouver parmi 3, écrire), puis on passe au suivant.
  play.mult_steps = play.kind === "mult" ? (data.mult_steps && data.mult_steps.length ? data.mult_steps : [data.mult_mode || "choose"]) : null;
  const ms = play.mult_steps || [];
  if (ms.length > 1) {
    const said = { build: t("tu fais les groupes"), choose: t("tu trouves le résultat parmi 3"), type: t("tu écris le résultat") };
    const parts = ms.map((m) => said[m]);
    $("play-intro-text").textContent += " " + t("Pour chaque calcul, {first}, puis {last}.", { first: parts.slice(0, -1).join(", "), last: parts[parts.length - 1] });
  } else if (ms[0] === "build") $("play-intro-text").textContent += " " + t("Tu remplis un groupe d'objets, puis tu le copies.");
  else if (ms[0] === "type") $("play-intro-text").textContent += " " + t("Tu écris toi-même le résultat.");
  // Ce qu'on attend de l'enfant, en 2 ou 3 images : compris avant même de lire la consigne.
  const steps = {
    spell: [["🔊", "J'écoute le mot"], ["🔤", "Je range les lettres"], ["✔", "Je valide"]],
    missing: [["🔊", "J'écoute le mot"], ["🧩", "J'ajoute les lettres qui manquent"], ["✔", "Je valide"]],
    choose: [["🔊", "J'écoute le mot"], ["👀", "Je touche le mot bien écrit"]],
    syllables: [["🔊", "J'écoute les mots"], ["🧱", "Je range les syllabes"], ["✔", "Je valide"]],
    mult: [["👀", "Je lis le calcul"], ["👆", "Je touche le résultat"]],
    read: [["👀", "Je lis le texte"], ["👆", "Je touche un mot pour l'entendre"], ["✔", "Je touche « J'ai fini de lire »"]],
    mult_type: [["👀", "Je lis le calcul"], ["⌨️", "J'écris le résultat"], ["✔", "Je valide"]],
    mult_build: [["🍎", "Je remplis un groupe"], ["✨", "Je le copie"], ["✔", "Je valide"]],
    mult_chain: ms.map((m) => ({ build: ["🧺", "Je fais les groupes"], choose: ["🎯", "Je trouve le résultat parmi 3"], type: ["⌨️", "J'écris le résultat"] }[m])),
  }[ms.length > 1 ? "mult_chain" : ms[0] && ms[0] !== "choose" ? "mult_" + ms[0] : play.kind] || [];
  if (data.path) $("play-intro-text").textContent = t("Étape {step} sur {total}.", data.path) + " " + $("play-intro-text").textContent;
  renderPathDots($("play-intro-path"), data.path, false);
  $("play-intro-steps").replaceChildren(...steps.map(([icon, text], i) => el("li", { className: "intro-step" },
    el("span", { className: "intro-step-icon", "aria-hidden": "true", textContent: icon }),
    el("span", { className: "intro-step-text", textContent: `${i + 1}. ${t(text)}` }))));
  $("play-intro-start").disabled = play.kind === "read" ? !play.read.pages.length : nWords === 0;
  const sylKind = play.kind === "syllables";
  $("skip-btn").textContent = play.kind === "mult" ? t("⏭ Passer ce calcul") : sylKind ? t("⏭ Passer ces mots") : t("⏭ Passer ce mot");
  $("next-word-btn").textContent = play.kind === "mult" ? t("➡ Calcul suivant") : sylKind ? t("➡ Mots suivants") : t("➡ Mot suivant");
  $("speak-btn").setAttribute("aria-label", play.kind === "read" ? t("Écouter le texte") : play.kind === "mult" ? t("Écouter le calcul") : sylKind ? t("Écouter tous les mots") : t("Écouter le mot"));
  $("read-area").classList.add("hidden");
  $("game-area").classList.remove("hidden");
  play.saidInstr = new Set();
  chain = null;
  $("mult-stages").classList.add("hidden");
  setMultStage(play.kind === "mult" ? ms[0] : null);
  // Une pause en cours sur cette mission ? On propose de reprendre là où l'enfant s'était arrêté.
  play.paused = loadPause();
  const p = play.paused;
  $("play-intro-resume").classList.toggle("hidden", !p);
  $("play-intro-paused").classList.toggle("hidden", !p);
  if (p) $("play-intro-paused").textContent = t("Tu avais fait une pause.") + " " + (play.kind === "read"
    ? t("Tu étais à la partie {i} sur {n}.", { i: p.page + 1, n: play.read.pages.length })
    : play.kind === "mult"
      ? tn(p.results.length, "{n} calcul déjà fait.", "{n} calculs déjà faits.")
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

/** Façon de jouer en cours (tables) : la consigne change avec elle. */
function setMultStage(mode) {
  play.mult_mode = mode;
  const instrKey = mode === "build" ? "instr_mult_fill" : mode === "type" ? "instr_mult_type" : "instr_" + play.kind;
  play.instrKey = instrKey;
  $("instruction").textContent = t(INSTRUCTIONS[instrKey.replace("instr_", "")]);
  $("instruction").parentElement.querySelector(".btn-say").dataset.key = instrKey;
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
  chain = null;
  const list = play.lists[listIndex];
  if (!list || !list.words.length) return nextList();
  run = { list, words: words || list.words.slice(), index: 0, results: [], firstRun };
  if (resume) { run.results = resume.results; run.index = resume.results.length; }
  show("screen-game");
  startRound();
}

/** Série suivante de la mission. */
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
  round = null;
  run = null;
  const cb = play && play.onExit;
  play = null;
  cb && cb();
}

/** Nombre de mauvaises propositions dans « le bon mot parmi 3 », selon le niveau. */
const CHOICE_WRONG = { help: 1, normal: 2, advanced: 3 };
/** Une mission « Le bon mot parmi 3 » seule en propose toujours 3 ; une étape de parcours suit son niveau. */
const choiceWrong = () => (play.path ? CHOICE_WRONG[play.level] ?? 2 : 2);

/** Types de mission qui utilisent les cases et les tuiles ; les autres proposent 3 réponses. */
const SLOT_KINDS = ["spell", "missing", "syllables"];

const INSTRUCTIONS = {
  spell: "Écoute le mot, puis range les lettres dans les cases.",
  missing: "Écoute le mot, puis mets les lettres qui manquent.",
  choose: "Écoute le mot, puis touche celui qui est bien écrit.",
  syllables: "Écoute les mots, puis range les syllabes dans les cases.",
  mult: "Trouve le résultat du calcul.",
  mult_type: "Écris le résultat du calcul avec les chiffres.",
  mult_fill: "Remplis le premier groupe, puis copie-le autant de fois qu'il faut.",
  read: "Lis le texte. Touche un mot pour l'entendre.",
};

// --- Pause : la série en cours est gardée sur l'appareil pour la reprendre plus tard ---
const pauseKey = () => `cm-pause-${play.id}` + (play.path ? `-e${play.path.step}` : "");
function savePause() {
  if (play && play.kind === "read") return saveReadPause();
  if (!play || !run || !run.firstRun || !run.results.length || run.index >= run.words.length) {
    if (play && run && run.index >= run.words.length) localStorage.removeItem(pauseKey());
    return;
  }
  const results = run.results.map((r) => ({ ...r, word: r.word.id }));
  try {
    localStorage.setItem(pauseKey(), JSON.stringify({ at: Date.now(), listIndex: play.listIndex, playId: play.playId, results }));
  } catch (_) { /* stockage plein : tant pis */ }
}
/** Lecture : la page quittée et les mots écoutés. Enregistré à chaque page, pour le cas où l'app est fermée d'un coup. */
function saveReadPause() {
  const r = play.read;
  if (!r.shown) return;
  if (!r.page) return clearPause();
  try {
    localStorage.setItem(pauseKey(), JSON.stringify({ at: Date.now(), playId: play.playId, page: r.page, pages: r.pages.length, chars: r.text.length, heard: [...r.heard] }));
  } catch (_) { /* stockage plein : tant pis */ }
}
function loadPause() {
  try {
    const p = JSON.parse(localStorage.getItem(pauseKey()) || "null");
    if (!p || Date.now() - p.at > 7 * 86400000) return null;
    if (play.kind === "read") {
      // Si le guide a changé le texte ou son découpage, la page gardée ne veut plus rien dire.
      const r = play.read;
      return p.page > 0 && p.page < r.pages.length && p.pages === r.pages.length && p.chars === r.text.length ? p : null;
    }
    const list = play.lists[p.listIndex];
    if (!list) return null;
    const byId = new Map(list.words.map((w) => [w.id, w]));
    const results = p.results.map((r) => ({ ...r, word: byId.get(r.word) }));
    if (!results.length || results.some((r) => !r.word) || results.length >= list.words.length) return null;
    return { ...p, results };
  } catch (_) { return null; }
}
function clearPause() { try { localStorage.removeItem(pauseKey()); } catch (_) { /* ignore */ } }

/** Tables : où en est le calcul en cours (🧺 → 🎯 → ⌨️). Pas de note, juste la façon de jouer du moment. */
const STAGE_INFO = { build: ["🧺", "Faire les groupes"], choose: ["🎯", "Trouver le résultat"], type: ["⌨️", "Écrire le résultat"] };
/** Nom affiché d'une série : les parties ajoutées par le serveur (« série 1/2 », « étape 2/3 ») sont traduites. */
const listName = (l) => serverLabel(l.name);
function renderStageDots() {
  const box = $("mult-stages");
  const ms = play.mult_steps || [];
  box.classList.toggle("hidden", ms.length < 2);
  box.replaceChildren(...ms.map((m, i) => el("li", {
    className: "path-dot" + (i < chain.stage ? " done" : i === chain.stage ? " now" : ""), "aria-current": i === chain.stage ? "step" : null,
    "aria-label": t(STAGE_INFO[m][1]) + (i < chain.stage ? t(", fini") : i === chain.stage ? t(", en cours") : ""),
  }, el("span", { "aria-hidden": "true", textContent: i < chain.stage ? "✔" : STAGE_INFO[m][0] }))));
}

/** Points de progression : un par mot, le mot en cours est mis en avant. */
function renderProgress() {
  if (round && round.isSyl) return renderSylProgress();
  const n = run.words.length;
  $("progress-text").textContent = `${run.index + 1}/${n}`;
  const bar = $("progress-bar");
  bar.setAttribute("aria-valuemax", String(n));
  bar.setAttribute("aria-valuenow", String(run.index + 1));
  bar.setAttribute("aria-valuetext", play.kind === "mult" ? t("Calcul {i} sur {n}", { i: run.index + 1, n }) : t("Mot {i} sur {n}", { i: run.index + 1, n }));
  $("progress-fill").style.width = (run.index / n) * 100 + "%";
  $("progress-dots").replaceChildren(...(n <= 20 ? Array.from({ length: n }, (_, i) =>
    el("span", { className: i < run.index ? "done" : i === run.index ? "current" : "" })) : []));
}

/** Rythme : « auto » passe au mot suivant tout seul, « manual » attend que l'enfant touche « Mot suivant ». */
const manualPace = () => play && play.settings.pace === "manual";
/** En calcul, l'enfant passe toujours lui-même au suivant : il a le temps de lire la correction. */
const waitForNext = () => manualPace() || (play && play.kind === "mult");
const calm = () => play && play.settings.calm;
function celebrate(n) {
  if (calm()) return;
  cheerMascot();
  confetti(n);
}
function readFeedback(text, key) {
  if (play && play.settings.read_aloud) sayText(text, key);
}
/** Premier mot : la consigne est lue avant le mot (si « lire à voix haute »). */
function sayFirst() {
  if (play.settings.read_aloud && !play.saidInstr.has(play.instrKey)) {
    play.saidInstr.add(play.instrKey);
    sayText(INSTRUCTIONS[play.instrKey.replace("instr_", "")], play.instrKey, () => setTimeout(sayWord, 200));
  } else sayWord();
}

function startRound() {
  const word = run.words[run.index];
  if (play.kind === "mult") {
    if (!chain || chain.word !== word) chain = { word, stage: 0, done: [] };
    setMultStage(play.mult_steps[chain.stage]);
    renderStageDots();
  }
  const choiceKind = !SLOT_KINDS.includes(play.kind);
  $("slots").classList.toggle("hidden", choiceKind);
  $("slots").classList.toggle("syl-rows", play.kind === "syllables");
  $("slots").setAttribute("aria-label", play.kind === "syllables" ? t("Cases des mots") : t("Cases du mot"));
  $("tray").classList.toggle("hidden", choiceKind);
  $("validate-btn").classList.toggle("hidden", choiceKind);
  const multPlay = play.kind === "mult" && play.mult_mode !== "choose";
  $("choices").classList.toggle("hidden", !choiceKind || multPlay);
  // Tables « Avec aide » : une image des groupes à côté du calcul, pour pouvoir compter si besoin.
  const picture = play.kind === "mult" && play.mult_mode === "choose" && play.level === "help";
  $("mult-play").classList.toggle("hidden", !multPlay && !picture);
  if (picture) $("mult-play").replaceChildren(groupsPicture(word));
  $("prompt").classList.toggle("hidden", play.kind !== "mult");
  if (multPlay) return play.mult_mode === "build" ? startBuildRound(word) : startTypeRound(word);
  if (choiceKind) return startChoiceRound(word);
  if (play.kind === "syllables") return startSylRound();
  const chars = displayText(word.text);
  const fixedUpTo = play.article ? 0 : articleLength(word.text, wordLang(word)); // « la girafe » : l'article est affiché tout fait (sauf option)
  const marks = gphMarks(word.text, wordLang(word), word.silent, word.graphemes);
  // Sons en blocs, niveau « avec aide » : « ou », « ch », « eau » se posent d'un seul bloc.
  const unitTiles = gphOn() && play.level === "help" && play.kind === "spell";
  const slots = []; // { ci, expected, silent } (+ end : dernière lettre d'un bloc de sons)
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
  // On évite de proposer les lettres déjà dans le bon ordre (si possible).
  let tiles = slots.map((s, i) => ({ id: i, ch: s.expected, silent: s.silent, ...(s.multi ? { syl: true, gph: true } : {}), target: s.target }));
  // Niveau avancé : quelques lettres en plus, choisies au hasard (souvent des lettres qu'on confond).
  if (play.level === "advanced") {
    const extra = Math.max(2, Math.min(4, Math.round(slots.length * 0.4)));
    decoyLetters(word.text.slice(fixedUpTo), extra, wordLang(word)).forEach((ch, k) => tiles.push({ id: slots.length + k, ch, silent: false, decoy: true }));
  }
  const same = (a) => slots.every((s, i) => a[i].ch === s.expected && a[i].silent === s.silent);
  let tries = 0;
  do { tiles = shuffle(tiles); } while (tiles.length > 1 && same(tiles) && ++tries < 20);
  // Lettres manquantes : une partie des lettres est déjà posée, l'enfant place les autres.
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
  round = {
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
  };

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

/** Première fois qu'un enfant joue avec des tuiles : une main montre le geste (toucher ou glisser une lettre dans une case).
 *  Une seule fois par enfant et par appareil ; jamais en mode calme ; sans mouvement si l'appareil demande moins d'animations. */
const demoKey = () => `cm-demo-${(play && play.child && play.child.id) || "guide"}`;
function showDemo() {
  if (!play || !round || round.choice || round.done || play.settings.calm || !SLOT_KINDS.includes(play.kind)) return;
  if (!$("model-wrap").classList.contains("hidden") || !$("screen-game").classList.contains("active")) return;
  try { if (localStorage.getItem(demoKey())) return; localStorage.setItem(demoKey(), "1"); } catch (_) { return; }
  const tile = $("tray").querySelector(".tile");
  const slot = [...$("slots").querySelectorAll(".slot")].find((x) => !x.querySelector(".tile"));
  if (!tile || !slot) return;
  const demoText = round.isSyl ? t("Touche une syllabe, ou fais-la glisser dans une case.") : t("Touche une lettre, ou fais-la glisser dans une case.");
  setFeedback(demoText);
  const a = tile.getBoundingClientRect(), b = slot.getBoundingClientRect();
  const hand = el("div", { className: "demo-hand", "aria-hidden": "true", textContent: "👆" });
  hand.style.left = `${a.left + a.width / 2}px`;
  hand.style.top = `${a.top + a.height / 2}px`;
  document.body.append(hand);
  const stop = () => {
    hand.remove();
    document.removeEventListener("pointerdown", stop, true);
    document.removeEventListener("keydown", stop, true);
    if ($("feedback").textContent === demoText) setFeedback("");
  };
  document.addEventListener("pointerdown", stop, true);
  document.addEventListener("keydown", stop, true);
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) { setTimeout(stop, 6000); return; }
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const anim = hand.animate([
    { transform: "translate(-30%, 0) scale(1)", opacity: 0 },
    { transform: "translate(-30%, 0) scale(.85)", opacity: 1, offset: 0.2 },
    { transform: `translate(calc(-30% + ${dx}px), ${dy}px) scale(.85)`, opacity: 1, offset: 0.75 },
    { transform: `translate(calc(-30% + ${dx}px), ${dy}px) scale(1)`, opacity: 0 },
  ], { duration: 1800, iterations: 2, easing: "ease-in-out" });
  anim.onfinish = () => hand.remove();
  setTimeout(stop, 8000);
}

/** Lettres à faire trouver : environ 40 %, en priorité les lettres muettes (au moins une, jamais toutes). */
function missingSlots(slots) {
  const n = Math.max(1, Math.min(slots.length - 1, Math.round(slots.length * 0.4)));
  const order = shuffle(slots.map((_, i) => i)).sort((a, b) => Number(slots[b].silent) - Number(slots[a].silent));
  return new Set(order.slice(0, n));
}

// --- Bon mot parmi 3, tables de multiplication -------------------------------
function startChoiceRound(word) {
  // Le bon mot parmi 3 : « Avec aide » n'en propose que 2, « Avancé » en propose 4 (étape de parcours).
  const options = play.kind === "mult" ? multOptions(word) : [word.text, ...wordDistractors(word.text, choiceWrong(), wordLang(word))];
  round = { word, choice: true, options: shuffle(options.map((text) => ({ text, wrong: false }))), attempts: 0, hints: 0, firstAnswer: null, done: false, chars: displayText(word.text), fixedUpTo: 0, slots: [] };
  renderProgress();
  $("list-name").textContent = listName(run.list);
  $("prompt").textContent = play.kind === "mult" ? `${word.prompt} = ?` : "";
  setFeedback("");
  $("skip-btn").disabled = false;
  $("next-word-btn").classList.add("hidden");
  $("clear-btn").classList.add("hidden");
  const model = play.kind === "choose" && play.show_model;
  $("model-again").classList.toggle("hidden", !model);
  renderChoices();
  if (model) showModel();
  else setTimeout(sayFirst, 350);
}

function renderChoices() {
  const right = round.word.text;
  $("choices").replaceChildren(...round.options.map((o) => el("button", {
    type: "button",
    className: "choice-answer" + (play.kind === "mult" ? " number" : "") + (o.wrong ? " wrong" : "") + (round.done && o.text === right ? " right" : ""),
    disabled: round.done || o.wrong,
    "aria-label": (o.wrong ? t("Faux : ") : "") + o.text,
    onclick: () => pickChoice(o),
  }, ...(play.kind === "mult" ? [o.text] : choiceLetters(o.text, wordLang(round.word))))));
}

/** Lettres d'un mot proposé, avec les réglages de lecture de l'enfant (couleurs b/d/p/q, syllabes).
 *  Pas de lettres muettes grisées : seul le bon mot en a, ce serait donner la réponse. */
function choiceLetters(text, lang) {
  const syl = syllableIndexes(text, lang);
  const items = displayText(text).map((ch, ci) => {
    if (!isLetter(ch)) return [null, document.createTextNode(ch)];
    const cls = [mirrorClass(ch), syl[ci] >= 0 ? (syl[ci] % 2 ? "syl-b" : "syl-a") : ""].filter(Boolean).join(" ");
    return [ci, el("span", { className: "ch " + cls, textContent: ch })];
  });
  return gphOn() ? gphGroup(items, gphMarks(text, lang, [])) : items.map((x) => x[1]);
}

// --- Sons en blocs : un arc sous les lettres d'un même son, le son de la mission en couleur ---
const gphOn = () => !!(play && play.settings.graphemes);
/** Graphèmes d'un texte, avec ceux à marquer : plusieurs lettres (« ou »), ou le son travaillé dans la mission. */
function gphMarks(text, lang, silent, joins = null) {
  const g = graphemes(text, lang, silent || [], joins);
  const target = (play && play.target) || [];
  return { unit: g.unit, units: g.units.map((u) => ({ ...u, multi: u.end > u.start, target: !!u.sound && target.includes(u.sound) })) };
}
const gphMarked = (u) => !!u && (u.multi || u.target);
/** Range les éléments [position du caractère, élément] dans des blocs « .gph », un par graphème marqué. */
function gphGroup(items, marks, { tag = "span", show = true } = {}) {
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
function perLetter(answer, ok) {
  if (!round.unitTiles) return { answer, ok };
  const a = [], o = [];
  answer.forEach((tl, i) => {
    if (tl && tl.gph) Array.from(tl.ch).forEach((c, k) => { a.push({ ch: c, silent: tl.silent[k] === "1" }); o.push(ok[i]); });
    else { a.push(tl); o.push(ok[i]); }
  });
  return { answer: a, ok: o };
}

function pickChoice(o) {
  if (!round || round.done || o.wrong) return;
  round.attempts++;
  if (round.firstAnswer == null) round.firstAnswer = o.text;
  const good = o.text === round.word.text;
  if (play.mode === "continuous") {
    round.done = true;
    run.results.push({ word: round.word, success: good, attempts: 1, hints: 0, firstAnswer: round.firstAnswer, chosen: o.text });
    sfx.drop();
    renderChoices();
    nextWord(400);
    return;
  }
  if (good) {
    round.done = true;
    run.results.push({ word: round.word, success: round.attempts === 1, attempts: round.attempts, hints: 0, firstAnswer: round.firstAnswer });
    renderChoices();
    const c = cheer();
    setFeedback(c, "good");
    sfx.good();
    celebrate(24);
    if (play.kind === "mult") speech.say(`${multSay(round.word)}, ${round.word.text}`);
    else readFeedback(c, "bravo");
    nextWord(1600);
  } else {
    o.wrong = true;
    renderChoices();
    const msg = t("Pas tout à fait ! Essaie une autre réponse.");
    setFeedback(msg, "bad");
    if (!calm()) sfx.bad();
    readFeedback(msg, "try_other");
  }
}

/** Réponses proches pour une multiplication : la table d'à côté, le nombre d'à côté. */
function multOptions(w) {
  const right = w.a * w.b;
  const near = [w.a * (w.b + 1), w.a * (w.b - 1), (w.a + 1) * w.b, (w.a - 1) * w.b, right + 1, right - 1, right + 10, right - 10]
    .filter((n) => n > 0 && n !== right);
  return [String(right), ...shuffle([...new Set(near)]).slice(0, 2).map(String)];
}

// --- Tables : écrire le résultat (pavé de chiffres) ou construire des groupes ---
function beginMultRound(word, extra) {
  round = { word, choice: true, multPlay: true, attempts: 0, hints: 0, firstAnswer: null, done: false, chars: displayText(word.text), fixedUpTo: 0, slots: [], ...extra };
  renderProgress();
  $("list-name").textContent = listName(run.list);
  $("prompt").textContent = `${word.prompt} = ?`;
  setFeedback("");
  $("skip-btn").disabled = false;
  $("next-word-btn").classList.add("hidden");
  $("clear-btn").classList.add("hidden");
  $("model-again").classList.add("hidden");
}

/** Fin d'un calcul (juste, raté en mode continu, ou passé). */
function finishMultRound(success, chosen) {
  round.done = true;
  run.results.push({ word: round.word, success, attempts: Math.max(1, round.attempts), hints: 0, firstAnswer: round.firstAnswer, chosen });
}

function startTypeRound(word) {
  beginMultRound(word, { typed: true, entry: "" });
  renderTyped();
  setTimeout(sayFirst, 350);
}

function renderTyped() {
  const r = round;
  const key = (label, aria, onclick, cls = "") => el("button", { type: "button", className: "num-key " + cls, "aria-label": aria, disabled: r.done, onclick }, label);
  $("mult-play").replaceChildren(
    el("div", { className: "num-entry" + (r.wrong ? " wrong" : "") + (r.done && r.success ? " right" : ""), role: "status", "aria-label": r.entry ? t("Ta réponse : {r}", { r: r.entry }) : t("Pas encore de réponse") },
      r.entry || el("span", { className: "num-placeholder", "aria-hidden": "true", textContent: "?" })),
    el("div", { className: "num-pad" },
      ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => key(d, d, () => typeDigit(d))),
      key("⌫", t("Effacer le dernier chiffre"), typeBack, "num-back"),
      key("0", "0", () => typeDigit("0")),
      key("✔", t("Valider"), checkTyped, "num-ok")),
  );
}
function typeDigit(d) {
  if (!round || !round.typed || round.done || round.entry.length >= 3) return;
  if (round.entry === "0") round.entry = "";
  round.entry += d;
  round.wrong = false;
  sfx.drop();
  renderTyped();
}
function typeBack() {
  if (!round || !round.typed || round.done || !round.entry) return;
  round.entry = round.entry.slice(0, -1);
  round.wrong = false;
  renderTyped();
}
function checkTyped() {
  if (!round || !round.typed || round.done) return;
  if (!round.entry) {
    setFeedback(t("Tape d'abord ta réponse avec les chiffres."), "");
    return;
  }
  const answer = String(Number(round.entry));
  round.attempts++;
  if (round.firstAnswer == null) round.firstAnswer = answer;
  const good = answer === round.word.text;
  if (play.mode === "continuous") {
    finishMultRound(good, answer);
    sfx.drop();
    renderTyped();
    nextWord(400);
    return;
  }
  if (good) {
    finishMultRound(round.attempts === 1);
    round.success = true;
    $("prompt").textContent = `${round.word.prompt} = ${round.word.text}`;
    renderTyped();
    setFeedback(cheer(), "good");
    sfx.good();
    celebrate(24);
    speech.say(`${multSay(round.word)}, ${round.word.text}`);
    nextWord(1600);
  } else {
    round.wrong = true;
    round.entry = "";
    renderTyped();
    const msg = t("Pas tout à fait ! Essaie une autre réponse.");
    setFeedback(msg, "bad");
    if (!calm()) sfx.bad();
    readFeedback(msg, "try_other");
  }
}

/** Groupes d'objets : un contenant et ce qu'on met dedans, toujours ensemble pour que ce soit logique.
 *  Les noms existent en français (avec le genre) et en anglais. */
const GROUP_THEMES = [
  { box: ["sac", "sacs"], boxIcon: "🛍️", item: ["ballon", "ballons"], itemIcon: "⚽", en: { box: ["bag", "bags"], item: ["ball", "balls"] } },
  { box: ["panier", "paniers"], boxIcon: "🧺", item: ["pomme", "pommes"], itemF: true, itemIcon: "🍎", en: { box: ["basket", "baskets"], item: ["apple", "apples"] } },
  { box: ["boîte", "boîtes"], boxF: true, boxIcon: "📦", item: ["gâteau", "gâteaux"], itemIcon: "🍪", en: { box: ["box", "boxes"], item: ["cookie", "cookies"] } },
  { box: ["assiette", "assiettes"], boxF: true, boxIcon: "🍽️", item: ["fraise", "fraises"], itemF: true, itemIcon: "🍓", en: { box: ["plate", "plates"], item: ["strawberry", "strawberries"] } },
  { box: ["nid", "nids"], boxIcon: "🪹", item: ["œuf", "œufs"], itemIcon: "🥚", en: { box: ["nest", "nests"], item: ["egg", "eggs"] } },
  { box: ["bouquet", "bouquets"], boxIcon: "💐", item: ["fleur", "fleurs"], itemF: true, itemIcon: "🌷", en: { box: ["bunch", "bunches"], item: ["flower", "flowers"] } },
  { box: ["seau", "seaux"], boxIcon: "🪣", item: ["coquillage", "coquillages"], itemIcon: "🐚", en: { box: ["bucket", "buckets"], item: ["shell", "shells"] } },
  { box: ["trousse", "trousses"], boxF: true, boxIcon: "👝", item: ["crayon", "crayons"], itemIcon: "✏️", en: { box: ["pencil case", "pencil cases"], item: ["pencil", "pencils"] } },
];
/** Noms du thème dans la langue de l'interface : [singulier, pluriel]. */
const boxOf = (th) => (getLang() === "en" ? th.en.box : th.box);
const itemOf = (th) => (getLang() === "en" ? th.en.item : th.item);
const nounN = (n, [one, many]) => `${n} ${(getLang() === "en" ? n === 1 : n <= 1) ? one : many}`;
const boxes = (n, th) => nounN(n, boxOf(th));
const items = (n, th) => nounN(n, itemOf(th));
const upper = (w) => w[0].toUpperCase() + w.slice(1);

/** « le sac », « la boîte », « l'assiette » ; de : « du sac », « de la boîte », « de l'assiette ». En anglais : « the bag ». */
function theBox(th, de = false) {
  const w = boxOf(th)[0];
  if (getLang() === "en") return "the " + w;
  if (/^[aeiouyéèêâîôœh]/i.test(w)) return (de ? "de l'" : "l'") + w;
  if (th.boxF) return (de ? "de la " : "la ") + w;
  return (de ? "du " : "le ") + w;
}

/** Les phrases des groupes, qui dépendent du genre des noms en français : une version par langue. */
const GROUP_TEXT = {
  fr: {
    goal: (g, p, th) => `Fais ${boxes(g, th)} de ${items(p, th)}.`,
    picture: (g, p, th) => `${boxes(g, th)} de ${items(p, th)}`,
    card: (th, n, k) => `${boxOf(th)[0]} ${k} : ${items(n, th)}. En tout : ${n * k}`,
    into: (th) => `Dans ${theBox(th)}`,
    ready: (th) => `✔ ${th.boxF ? "Cette" : "Ce"} ${boxOf(th)[0]} est ${th.boxF ? "prête" : "prêt"}`,
    copy: (th) => `Copier ${theBox(th)}`,
    uncopy: (th) => `➖ Enlever ${th.boxF ? "une" : "un"} ${boxOf(th)[0]}`,
    put: (th) => `Mettre ${th.itemF ? "une" : "un"} ${itemOf(th)[0]} dans ${theBox(th)}`,
    take: (th) => `Enlever ${th.itemF ? "une" : "un"} ${itemOf(th)[0]} ${theBox(th, true)}`,
    inBox: (n, th) => `${items(n, th)} dans ${theBox(th)}`,
    fillWrong: (want, n, th) => `Il faut ${items(want, th)} dans ${theBox(th)}. Là, il y en a ${n}.`,
    fillOk: (th) => `${upper(boxOf(th)[0])} ${th.boxF ? "prête" : "prêt"} ! Maintenant, copie-${th.boxF ? "la" : "le"} ✨`,
    inAll: (c, n, th) => `${boxes(c, th)}, ${items(n, th)} en tout`,
    copiesWrong: (want, c, th) => `Il faut ${boxes(want, th)}. Là, il y en a ${c}.`,
    summary: (g, p, th) => `${boxes(g, th)} de ${items(p, th)}, ça fait ${items(g * p, th)}.`,
    allDone: (th) => `Tu as fait ${th.boxF ? "toutes" : "tous"} les ${boxOf(th)[1]} !`,
  },
  en: {
    goal: (g, p, th) => `Make ${boxes(g, th)} of ${items(p, th)}.`,
    picture: (g, p, th) => `${boxes(g, th)} of ${items(p, th)}`,
    card: (th, n, k) => `${upper(boxOf(th)[0])} ${k}: ${items(n, th)}. Total: ${n * k}`,
    into: (th) => `In ${theBox(th)}`,
    ready: (th) => `✔ This ${boxOf(th)[0]} is ready`,
    copy: (th) => `Copy ${theBox(th)}`,
    uncopy: (th) => `➖ Take away a ${boxOf(th)[0]}`,
    put: (th) => `Put a ${itemOf(th)[0]} in ${theBox(th)}`,
    take: (th) => `Take a ${itemOf(th)[0]} out of ${theBox(th)}`,
    inBox: (n, th) => `${items(n, th)} in ${theBox(th)}`,
    fillWrong: (want, n, th) => `You need ${items(want, th)} in ${theBox(th)}. Right now there are ${n}.`,
    fillOk: (th) => `${upper(boxOf(th)[0])} ready! Now copy it ✨`,
    inAll: (c, n, th) => `${boxes(c, th)}, ${items(n, th)} in all`,
    copiesWrong: (want, c, th) => `You need ${boxes(want, th)}. Right now there are ${c}.`,
    summary: (g, p, th) => `${boxes(g, th)} of ${items(p, th)} makes ${items(g * p, th)}.`,
    allDone: (th) => `You made all the ${boxOf(th)[1]}!`,
  },
};
const gt = () => GROUP_TEXT[getLang()] || GROUP_TEXT.fr;
/** « 4 fois 3 », « 4 times 3 » : le calcul lu à voix haute. */
const multSay = (w) => t("{a} fois {b}", { a: w.a, b: w.b });
const MAX_ITEMS = 15;

function startBuildRound(word) {
  // Un thème au hasard, différent du calcul d'avant quand c'est possible.
  const prev = round && round.theme;
  const pool = GROUP_THEMES.filter((th) => th !== prev);
  const theme = pool[Math.floor(Math.random() * pool.length)];
  // 4 × 3 : 4 groupes de 3 (par défaut) ou 3 groupes de 4, selon le réglage de la mission. La consigne le dit en toutes lettres.
  const [groups, per] = play.mult_order === "items" ? [word.b, word.a] : [word.a, word.b];
  beginMultRound(word, { build: true, theme, want: groups, per, phase: "fill", current: 0, copies: 0, errors: 0 });
  round.goal = gt().goal(groups, per, theme);
  renderBuild();
  setTimeout(() => {
    if (!round || round.word !== word) return;
    sayFirst();
    if (play.settings.read_aloud) setTimeout(() => { if (round && round.word === word && !round.done) speech.say(round.goal); }, 1800);
  }, 350);
}

/** Image d'aide : les groupes du calcul, en petit (4 × 3 : 4 paniers de 3 pommes). */
function groupsPicture(word) {
  const th = GROUP_THEMES[Math.floor(Math.random() * GROUP_THEMES.length)];
  const [groups, per] = play.mult_order === "items" ? [word.b, word.a] : [word.a, word.b];
  return el("div", { className: "groups-done groups-picture", role: "img", "aria-label": gt().picture(groups, per, th) },
    ...Array.from({ length: groups }, () => el("div", { className: "group-card" },
      el("div", { className: "group-icon", "aria-hidden": "true", textContent: th.boxIcon }), itemsGrid(per, th.itemIcon))));
}

/** Le plus de groupes qu'on peut faire en copiant (un peu plus que 10, pour pouvoir se tromper). */
const MAX_COPIES = 12;


function itemsGrid(n, icon) {
  return el("div", { className: "group-items", "aria-hidden": "true" }, ...Array.from({ length: n }, () => el("span", { className: "group-item", textContent: icon })));
}

/** Une carte de groupe déjà fait, avec le total qui monte : 3, 6, 9… (on compte de 3 en 3). */
function groupCard(th, n, k, state, pop = false) {
  return el("div", { className: "group-card " + state + (pop ? " pop" : ""), role: "img",
    "aria-label": gt().card(th, n, k) },
  el("div", { className: "group-head" }, el("span", { className: "group-icon", "aria-hidden": "true", textContent: th.boxIcon }), ` ${boxOf(th)[0]} ${k}`),
  itemsGrid(n, th.itemIcon),
  el("span", { className: "group-total", "aria-hidden": "true", textContent: String(n * k) }));
}

function renderBuild() {
  const r = round, th = r.theme;
  const parts = [el("p", { className: "build-goal" }, r.goal, " ",
    el("button", { type: "button", className: "btn-say", "aria-label": t("Écouter"), onclick: () => speech.say(r.goal) }, "🔈"))];
  if (r.phase === "fill" && !r.done) {
    // 1. On remplit un seul groupe, en glissant les objets.
    const n = r.current;
    parts.push(el("div", { className: "group-card current" + (r.wrongCount ? " wrong" : "") },
      el("div", { className: "group-head" }, el("span", { className: "group-icon", "aria-hidden": "true", textContent: th.boxIcon }), ` ${boxOf(th)[0]} 1`),
      el("div", { className: "group-drop" + (n ? "" : " empty"), role: "group", "aria-label": gt().into(th) },
        ...(n ? Array.from({ length: n }, () => dragItem(th, "group")) : [el("span", { className: "group-empty", textContent: t("Glisse les objets ici") })])),
      el("p", { className: "group-count", textContent: items(n, th) }),
      el("div", { className: "item-pool", role: "group", "aria-label": t("Réserve") },
        ...Array.from({ length: MAX_ITEMS - n }, () => dragItem(th, "pool"))),
      el("button", { type: "button", className: "btn btn-big btn-validate group-ready", onclick: validateFill }, gt().ready(th))));
  } else {
    // 2. On copie le groupe autant de fois qu'il faut ; le total s'affiche sous chaque groupe.
    const ok = r.fill === r.per;
    parts.push(el("div", { className: "groups-done" + (r.wrongCopies ? " wrong" : "") },
      ...Array.from({ length: r.copies }, (_, i) => groupCard(th, r.fill, i + 1, ok ? "ok" : "off", i === r.popAt && !calm()))));
    if (!r.done) {
      parts.push(el("div", { className: "copy-actions" },
        el("button", { type: "button", className: "btn btn-big btn-go group-copy", disabled: r.copies >= MAX_COPIES, onclick: copyGroup },
          el("span", { "aria-hidden": "true", textContent: "✨ " }), gt().copy(th)),
        el("button", { type: "button", className: "btn btn-secondary group-uncopy", disabled: r.copies <= 1, onclick: uncopyGroup },
          gt().uncopy(th)),
        el("button", { type: "button", className: "btn btn-big btn-validate group-done", onclick: validateCopies }, t("✔ J'ai fini"))));
    }
  }
  if (r.done && r.summary) parts.push(el("p", { className: "build-summary", textContent: r.summary }));
  // Le focus clavier reste dans la même zone (réserve, groupe, boutons) après avoir tout redessiné.
  const box = $("mult-play");
  const zones = [".item-pool", ".group-drop", ".group-ready", ".group-copy", ".group-uncopy", ".group-done"];
  const zone = box.contains(document.activeElement) ? zones.find((z) => document.activeElement.closest(z)) : null;
  box.replaceChildren(...parts);
  if (zone) {
    const target = [zone, ".group-copy", ".group-done", ...zones].map((z) => box.querySelector(z === ".item-pool" || z === ".group-drop" ? z + " button" : z)).find((b) => b && !b.disabled);
    target?.focus({ preventScroll: true });
  }
}

/** Un objet qu'on glisse de la réserve vers le groupe (ou l'inverse). Toucher sans glisser marche aussi. */
function dragItem(th, from) {
  const b = el("button", { type: "button", className: "drag-item", "data-from": from,
    "aria-label": from === "pool" ? gt().put(th) : gt().take(th),
    onclick: (e) => { if (e.detail === 0) changeItems(from === "pool" ? 1 : -1); } }, th.itemIcon); // clavier
  b.addEventListener("pointerdown", onItemDown);
  return b;
}
let itemDrag = null;
function onItemDown(e) {
  if (!round || round.done || (e.pointerType === "mouse" && e.button !== 0)) return;
  e.preventDefault();
  const r = e.currentTarget.getBoundingClientRect();
  itemDrag = { el: e.currentTarget, from: e.currentTarget.dataset.from, x: e.clientX, y: e.clientY, offX: e.clientX - r.left, offY: e.clientY - r.top, ghost: null, hover: null, pointerId: e.pointerId };
  window.addEventListener("pointermove", onItemMove, { passive: false });
  window.addEventListener("pointerup", onItemUp);
  window.addEventListener("pointercancel", endItemDrag);
}
function itemTargetAt(x, y) {
  const hit = document.elementFromPoint(x, y);
  return hit ? hit.closest(".group-drop, .item-pool") : null;
}
function onItemMove(e) {
  const d = itemDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  e.preventDefault();
  if (!d.ghost) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
    d.ghost = d.el.cloneNode(true);
    d.ghost.classList.add("drag-ghost");
    document.body.appendChild(d.ghost);
    d.el.classList.add("dragging-origin");
  }
  d.ghost.style.transform = `translate(${e.clientX - d.offX}px, ${e.clientY - d.offY}px) scale(1.2)`;
  const target = itemTargetAt(e.clientX, e.clientY);
  if (target !== d.hover) { d.hover?.classList.remove("hover"); target?.classList.add("hover"); d.hover = target; }
}
function endItemDrag() {
  window.removeEventListener("pointermove", onItemMove);
  window.removeEventListener("pointerup", onItemUp);
  window.removeEventListener("pointercancel", endItemDrag);
  if (itemDrag) { itemDrag.ghost?.remove(); itemDrag.hover?.classList.remove("hover"); itemDrag.el.classList.remove("dragging-origin"); }
  itemDrag = null;
}
function onItemUp(e) {
  const d = itemDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  const target = d.ghost ? itemTargetAt(e.clientX, e.clientY) : null;
  const tapped = !d.ghost;
  endItemDrag();
  const toGroup = target && target.classList.contains("group-drop");
  if (tapped) changeItems(d.from === "pool" ? 1 : -1);
  else if (d.from === "pool" && toGroup) changeItems(1);
  else if (d.from === "group" && target && !toGroup) changeItems(-1);
}

function changeItems(d) {
  if (!round || !round.build || round.done || round.phase !== "fill") return;
  round.current = Math.max(0, Math.min(MAX_ITEMS, round.current + d));
  round.wrongCount = false;
  sfx.drop();
  renderBuild();
  // Annoncé aux lecteurs d'écran : la zone de comptage est redessinée, celle-ci reste en place.
  $("sr-status").textContent = gt().inBox(round.current, round.theme);
}

/** Le premier groupe est prêt : on vérifie le nombre d'objets, puis on passe à la copie. */
function validateFill() {
  const r = round;
  if (!r || !r.build || r.done || r.phase !== "fill") return;
  const th = r.theme, n = r.current, want = r.per;
  r.attempts++;
  if (n !== want) r.errors++;
  if (n !== want && play.mode !== "continuous") {
    // Correction tout de suite : on dit ce qui ne va pas, l'enfant corrige le même groupe.
    r.wrongCount = true;
    renderBuild();
    const msg = gt().fillWrong(want, n, th);
    setFeedback(msg, "bad");
    if (!calm()) sfx.bad();
    readFeedback(msg);
    return;
  }
  r.fill = n;
  r.phase = "copy";
  r.copies = 1;
  r.popAt = null;
  const msg = play.mode === "continuous" ? "" : gt().fillOk(th);
  setFeedback(msg, msg ? "good" : "");
  sfx.drop();
  renderBuild();
  readFeedback(msg);
}

/** Une copie de plus : le groupe apparaît en rebondissant, et on entend le total (3… 6… 9…). */
function copyGroup() {
  const r = round;
  if (!r || !r.build || r.done || r.phase !== "copy" || r.copies >= MAX_COPIES) return;
  r.copies++;
  r.popAt = r.copies - 1;
  r.wrongCopies = false;
  setFeedback("");
  sfx.copy();
  renderBuild();
  speech.say(String(r.copies * r.fill));
  $("sr-status").textContent = gt().inAll(r.copies, r.copies * r.fill, r.theme);
}
function uncopyGroup() {
  const r = round;
  if (!r || !r.build || r.done || r.phase !== "copy" || r.copies <= 1) return;
  r.copies--;
  r.popAt = null;
  r.wrongCopies = false;
  setFeedback("");
  sfx.drop();
  renderBuild();
  $("sr-status").textContent = gt().inAll(r.copies, r.copies * r.fill, r.theme);
}

/** « J'ai fini » : on vérifie le nombre de groupes. */
function validateCopies() {
  const r = round;
  if (!r || !r.build || r.done || r.phase !== "copy") return;
  const th = r.theme, want = r.want;
  r.attempts++;
  if (r.copies !== want) r.errors++;
  if (r.copies !== want && play.mode !== "continuous") {
    r.wrongCopies = true;
    r.popAt = null;
    renderBuild();
    const msg = gt().copiesWrong(want, r.copies, th);
    setFeedback(msg, "bad");
    if (!calm()) sfx.bad();
    readFeedback(msg);
    return;
  }
  const total = r.copies * r.fill;
  r.firstAnswer = String(total);
  r.popAt = null;
  finishMultRound(r.errors === 0, String(total));
  if (play.mode === "continuous") {
    renderBuild();
    nextWord(400);
    return;
  }
  r.summary = gt().summary(want, r.per, th);
  $("prompt").textContent = `${r.word.prompt} = ${r.word.text}`;
  renderBuild();
  setFeedback(`${cheer()} ${gt().allDone(th)}`, "good");
  sfx.good();
  celebrate(30);
  speech.say(`${r.summary} ${multSay(r.word)}, ${r.word.text}.`);
  nextWord(4200);
}

function skipMultRound() {
  const r = round;
  run.results.push({ word: r.word, success: false, skipped: true, attempts: Math.max(1, r.attempts), hints: 0, firstAnswer: r.firstAnswer });
  $("skip-btn").disabled = true;
  $("prompt").textContent = `${r.word.prompt} = ${r.word.text}`;
  if (r.build) {
    // On montre les groupes complets pour que l'enfant voie à quoi ça ressemble.
    r.phase = "copy";
    r.fill = r.per;
    r.copies = r.want;
    r.popAt = null;
    r.summary = gt().summary(r.want, r.per, r.theme);
    renderBuild();
  } else {
    r.entry = r.word.text;
    r.success = true;
    renderTyped();
  }
  setFeedback(t("Pas grave ! Voici la bonne réponse. 👀"), "good");
  speech.say(`${multSay(r.word)}, ${r.word.text}`);
  nextWord(r.build ? 4200 : 2600);
}

// --- Assembler les syllabes : plusieurs mots par écran, leurs syllabes mélangées -------------
/**
 * Début de chaque écran dans la série : syl_max mots au plus, répartis au plus juste
 * (5 mots et 3 au plus : 3 puis 2 ; 7 mots : 2, 3, 2 ; 4 mots : 2 et 2, jamais un mot tout seul à la fin).
 */
function sylScreens(n) {
  const k = Math.ceil(n / (play.syl_max || 3));
  return Array.from({ length: k }, (_, i) => Math.round((i * n) / k));
}

/**
 * Un mot en morceaux : { fixed } pour ce qui est affiché tout fait (article, espace, tiret),
 * { chunk: { text, mask } } pour une syllabe à ranger (mask : « 1 » pour chaque lettre muette).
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
    // L'apostrophe reste avec sa lettre (« l' ») ; une nouvelle syllabe ouvre une nouvelle tuile.
    if (cur && (!letter || cur.syl === syl[ci])) { cur.text += ch; cur.mask += mute; return; }
    cur = { text: ch, mask: mute, syl: syl[ci] };
    parts.push({ chunk: cur });
  });
  return parts;
}

function startSylRound() {
  const n = run.words.length;
  const starts = sylScreens(n);
  const at = starts.indexOf(run.index);
  const end = at >= 0 ? (starts[at + 1] ?? n) : Math.min(n, run.index + (play.syl_max || 3));
  const fixed = (w) => (play.article ? 0 : articleLength(w.text, wordLang(w))); // « la girafe » : l'article est affiché tout fait (sauf option)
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
  // Niveau avancé : quelques syllabes en trop, prises dans des erreurs plausibles (son proche, lettre doublée…).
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
  round = {
    isSyl: true, words, word: words[0].word, count: words.length, chars: [], slots, tiles,
    placement: new Array(slots.length).fill(null), locked: new Array(slots.length).fill(false), given: new Set(),
    attempts: 0, hints: 0, firstAnswer: null, done: false,
  };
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

/** Progression : un point par écran (pas par mot), l'écran en cours mis en avant. */
function renderSylProgress() {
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

/** Les mots de l'écran, l'un après l'autre (le gros 🔊). */
function sayWords() {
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

/** Un seul mot (le petit 🔊 devant sa ligne). */
function sayOne(w, btn) {
  btn.classList.add("speaking");
  speech.say(w.say || w.text, { audioUrl: audioUrl(w), lang: wordLang(w), onEnd: () => btn.classList.remove("speaking") });
  setTimeout(() => btn.classList.remove("speaking"), 4000);
}

/** Taille des tuiles : la ligne la plus longue (en lettres et en syllabes) doit tenir dans la largeur de l'écran. */
function sylLayoutSize() {
  const avail = Math.min(window.innerWidth, 980) - 40 - 64; // 64 : le petit 🔊 devant chaque mot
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

function renderSylRound() {
  const rows = round.words.map((w, wi) => {
    const speak = el("button", { type: "button", className: "btn btn-listen btn-listen-small", "aria-label": t("Écouter le mot {n}", { n: wi + 1 }), textContent: "🔊" });
    speak.addEventListener("click", () => sayOne(w.word, speak));
    const row = el("div", { className: "syl-row", role: "group", "aria-label": t("Mot {n}", { n: wi + 1 }) }, speak);
    let group = el("div", { className: "slot-word" });
    w.parts.forEach((p) => {
      if (p.fixed != null) {
        // Article, espace ou tiret : affichés tels quels ; une espace sépare deux blocs.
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
      // Niveau « avec aide » et syllabes en couleur : une couleur sur deux, comme dans les autres exercices.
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

/** Ce que l'enfant a mis pour un mot : les syllabes posées, l'article tout fait compris. */
function sylAnswer(w) {
  return w.parts.map((p) => {
    if (p.fixed != null) return { text: p.fixed, fixed: true };
    const tile = round.tiles.find((x) => x.id === round.placement[p.slot]);
    return { text: tile ? tile.ch : "?", mask: tile ? tile.silent : "0", ok: isRight(p.slot) };
  });
}

function validateSyl() {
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
  // Les bonnes syllabes restent en place, les fausses sont signalées.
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

/** « Passer » : les mots déjà justes gardent leur résultat, les autres sont comptés à revoir. */
function skipSyl() {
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
    // On montre les bons mots avant de passer à la suite.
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

/** Réponse donnée en continu : les syllabes posées, les fausses marquées ✗. */
function sylAnswerRow(parts) {
  return el("div", { className: "result-syl" },
    el("span", { className: "result-label", textContent: t("Ta réponse") }),
    el("div", { className: "result-word" }, ...parts.map((p) => (p.fixed
      ? el("span", { className: "result-fixed", textContent: p.fixed })
      : el("span", { className: "mini syl-mini" + (p.ok ? "" : " err") }, ...Array.from(p.text).map((c, i) => el("span", {
        className: (p.mask[i] === "1" ? "silent" : "") + (mirrorClass(c) ? " " + mirrorClass(c) : ""), textContent: c,
      })))))));
}

// --- Mot modèle : montré avant l'exercice (recomposer, lettres manquantes, bon mot parmi 3) ---
let modelTimer = null;
function showModel() {
  const box = $("model");
  if (round.isSyl) box.replaceChildren(...round.words.map((w) => wordRow(displayText(w.word.text), w.word, null, null, null)));
  else box.replaceChildren(wordRow(round.chars, round.word, null, null, null));
  $("model-wrap").classList.remove("hidden");
  $("game-area").classList.add("hidden");
  sayFirst();
  const current = round;
  clearTimeout(modelTimer);
  // Par défaut, le mot reste affiché jusqu'à ce que l'enfant touche « C'est bon ».
  // La mission peut fixer un temps ; en rythme « je passe moi-même », c'est toujours l'enfant qui décide.
  const secs = Number(play.model_time) || 0;
  if (secs > 0 && !manualPace()) modelTimer = setTimeout(() => { if (round === current) hideModel(); }, secs * 1000);
}
function hideModel() {
  clearTimeout(modelTimer);
  $("model-wrap").classList.add("hidden");
  $("game-area").classList.remove("hidden");
  setTimeout(showDemo, 600);
}

// --- Ampoule (niveau « avec aide ») : place la bonne lettre suivante ----------
/**
 * Ampoule : un premier indice tout de suite, puis chaque nouvel indice demande que l'enfant
 * ait posé au moins une lettre lui-même depuis le précédent (pour éviter de tout faire à l'ampoule).
 */
function setHintReady(ready) {
  if (!round) return;
  round.hintReady = ready;
  const b = $("hint-btn");
  b.classList.toggle("waiting", !ready);
  b.setAttribute("aria-label", ready ? (round.isSyl ? t("Indice : placer la syllabe suivante") : t("Indice : placer la lettre suivante")) : t("Indice : essaie d'abord, puis valide"));
}

function giveHint() {
  if (!round || round.done) return;
  if (!round.hintReady) {
    const msg = round.isSyl ? t("Pose d'abord une syllabe toi-même. Ensuite, l'ampoule pourra t'aider 💡") : t("Pose d'abord une lettre toi-même. Ensuite, l'ampoule pourra t'aider 💡");
    setFeedback(msg, "");
    readFeedback(msg, round.isSyl ? null : "hint_wait");
    return;
  }
  const i = round.slots.findIndex((s, k) => !round.locked[k] && !isRight(k));
  if (i < 0) return;
  const s = round.slots[i];
  const good = (t) => !t.decoy && t.ch === s.expected && t.silent === s.silent;
  // Une lettre qui convient et qui n'est pas déjà bien placée ailleurs.
  const tile = round.tiles.find((t) => good(t) && !(slotOfTile(t.id) != null && isRight(slotOfTile(t.id))));
  if (!tile) return;
  const from = slotOfTile(tile.id);
  if (from != null) round.placement[from] = null;
  const occupant = round.placement[i];
  round.placement[i] = tile.id;
  if (occupant != null && from != null) round.placement[from] = occupant;
  round.locked[i] = true;
  round.hints++;
  if (round.isSyl) round.words[s.wi].hints++;
  setHintReady(false);
  clearMarks();
  sfx.drop();
  renderRound();
  document.querySelector(`.slot[data-slot="${i}"]`)?.classList.add("hinted");
}
function isRight(k) {
  const t = round.tiles.find((x) => x.id === round.placement[k]);
  const s = round.slots[k];
  return !!t && t.ch === s.expected && t.silent === s.silent;
}

function sayWord() {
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

/** Taille des tuiles adaptée à l'écran et au nombre de lettres. */
function layoutSize() {
  if (!round) return;
  if (round.isSyl) return sylLayoutSize();
  const avail = Math.min(window.innerWidth, 980) - 40;
  const longest = Math.max(...round.word.text.split(" ").map((w) => Array.from(w).length));
  const perRow = Math.max(longest, 5);
  const gap = play && play.settings.spacing ? 16 : 8;
  const size = Math.floor((avail - (perRow - 1) * gap) / perRow);
  const scale = { large: 1.15, xlarge: 1.3 }[play && play.settings.size] || 1;
  // Plus grand si demandé dans les réglages, mais sans dépasser la largeur de l'écran.
  const fit = Math.floor((avail - (longest - 1) * gap) / Math.max(longest, 1));
  const wanted = Math.max(48, Math.min(84, size)) * scale;
  document.documentElement.style.setProperty("--tile-size", Math.round(Math.max(44, Math.min(wanted, fit, 110))) + "px");
}

function tileEl(tile, slotIndex) {
  const el = document.createElement("div");
  if (tile.syl) {
    // Syllabe : une seule tuile, chaque lettre garde ses aides (muette grisée, b d p q en couleur).
    el.className = "tile syl-tile" + (tile.gph ? " gph-tile" : "") + (tile.target && gphOn() ? " gph-target" : "");
    Array.from(tile.ch).forEach((c, i) => el.appendChild(Object.assign(document.createElement("span"), {
      textContent: c, className: (tile.silent[i] === "1" ? "silent" : "") + (mirrorClass(c) ? " " + mirrorClass(c) : ""),
    })));
  } else {
    el.className = "tile" + (tile.silent ? " silent" : "") + (mirrorClass(tile.ch) ? " " + mirrorClass(tile.ch) : "")
      + (tile.target && gphOn() ? " gph-tile gph-target" : "");
    el.textContent = tile.ch;
  }
  el.dataset.tile = tile.id;
  el.setAttribute("role", "button");
  const locked = slotIndex != null && round.locked[slotIndex];
  el.setAttribute("aria-label", (tile.syl ? (tile.gph ? t("Son {ch}", { ch: tile.ch }) : t("Syllabe {ch}", { ch: tile.ch })) + (tile.silent.includes("1") ? t(" (avec une lettre muette)") : "") : t("Lettre {ch}", { ch: tile.ch }) + (tile.silent ? t(" (muette)") : ""))
    + (slotIndex != null ? t(", case {n}", { n: slotIndex + 1 }) : "") + (locked && !round.given.has(slotIndex) ? t(", bien placée") : ""));
  if (locked) {
    el.classList.add("locked");
    el.setAttribute("aria-disabled", "true");
  } else {
    // Au clavier (Tab puis Entrée ou Espace) et avec un lecteur d'écran, la tuile se joue comme un bouton.
    el.tabIndex = 0;
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("keydown", onTileKey);
    el.addEventListener("click", onTileClick);
  }
  return el;
}

/** Entrée ou Espace sur une tuile : comme un toucher, puis le focus reste à un endroit utile. */
function onTileKey(e) {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  e.stopPropagation();
  keyTap(Number(e.currentTarget.dataset.tile));
}

/** Clic sans pointeur (lecteur d'écran, accès par contacteur) : un toucher a déjà été traité par pointerup. */
let lastPointerTap = 0;
function onTileClick(e) {
  if (Date.now() - lastPointerTap < 800) return;
  keyTap(Number(e.currentTarget.dataset.tile));
}

function keyTap(tileId) {
  if (!round || round.done) return;
  const fromTray = slotOfTile(tileId) == null;
  const trayIndex = Array.from($("tray").children).findIndex((t) => Number(t.dataset.tile) === tileId);
  tapTile(tileId);
  let next;
  if (fromTray) {
    // Lettre posée : on reste dans les lettres disponibles, au même rang ; s'il n'y en a plus, on va sur Valider.
    const left = $("tray").querySelectorAll(".tile");
    next = left[Math.min(trayIndex, left.length - 1)] || ($("validate-btn").disabled ? null : $("validate-btn"));
  } else {
    next = $("tray").querySelector(`[data-tile="${tileId}"]`);
  }
  next?.focus({ preventScroll: true });
}

function renderRound() {
  if (round.isSyl) return renderSylRound();
  const slotsBox = $("slots");
  slotsBox.innerHTML = "";
  // Sons en blocs : les cases d'un même son sont regroupées ; l'arc se montre en niveau « avec aide », ou une fois le mot trouvé.
  const wrap = gphOn() && !round.unitTiles && round.marks;
  const arcs = play.level === "help" || round.done;
  let items = []; // [position du caractère, élément] du mot en cours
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
      // L'article (« La », « L' ») forme un seul bloc, tout fait.
      const last = items.length ? items[items.length - 1][1] : null;
      if (ci < round.fixedUpTo && last && last.classList.contains("article")) { last.textContent += ch; return; }
      const fx = document.createElement("span");
      fx.className = "fixed-char" + (ci < round.fixedUpTo ? " article" : "");
      fx.textContent = ch;
      items.push([null, fx]);
      return;
    }
    if (!starts.has(ci)) return; // lettre d'un bloc de sons, déjà dans sa case
    const idx = starts.get(ci);
    const slot = document.createElement("div");
    slot.className = "slot" + (round.slots[idx].end != null ? " gph-slot" : "");
    // Niveau « avec aide » : les cases d'une même syllabe ont la même couleur de fond.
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

// --- Déplacements de tuiles -------------------------------------------------
function slotOfTile(tileId) {
  const i = round.placement.indexOf(tileId);
  return i === -1 ? null : i;
}

/** Place la tuile dans la case (null = retour au plateau). Échange si la case est occupée. */
function moveTile(tileId, targetSlot) {
  const from = slotOfTile(tileId);
  if (targetSlot != null && round.locked[targetSlot]) return;
  if (from === targetSlot) return;
  if (targetSlot == null) {
    round.placement[from] = null;
  } else {
    const occupant = round.placement[targetSlot];
    round.placement[targetSlot] = tileId;
    if (from != null) round.placement[from] = occupant; // échange (ou vide si case libre)
  }
  clearMarks();
  sfx.drop();
  renderRound();
  // Une lettre posée par l'enfant dans une case : l'ampoule peut de nouveau aider.
  if (targetSlot != null) setHintReady(true);
}

function clearMarks() {
  if (play.mode === "immediate") setFeedback("");
  document.querySelectorAll(".slot.wrong").forEach((s) => s.classList.remove("wrong"));
}

/** Touche simple : plateau -> première case libre ; case -> plateau. */
function tapTile(tileId) {
  const from = slotOfTile(tileId);
  if (from != null) return moveTile(tileId, null);
  const free = round.placement.findIndex((x, i) => x == null && !round.locked[i]);
  if (free !== -1) moveTile(tileId, free);
}

/**
 * Clavier (ordinateur) : taper une lettre la pose dans la première case libre,
 * Retour arrière enlève la dernière lettre posée, Entrée valide.
 */
function onKey(e) {
  // Entrée sur un bouton qui a le focus (Tab) déclenche ce bouton, pas la validation.
  if (e.key === "Enter" && e.target.closest && e.target.closest("button, a, [role=button]")) return;
  if (round && round.typed && !round.done && !e.ctrlKey && !e.metaKey && !e.altKey && $("screen-game").classList.contains("active")
    && $("font-panel").classList.contains("hidden") && !(e.target.closest && e.target.closest("input, textarea, select"))) {
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); typeDigit(e.key); }
    else if (e.key === "Backspace") { e.preventDefault(); typeBack(); }
    else if (e.key === "Enter") { e.preventDefault(); checkTyped(); }
    return;
  }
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
  if (round.isSyl || Array.from(e.key).length !== 1 || !isLetter(e.key)) return;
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

let drag = null;
function onPointerDown(e) {
  if (round.done || (e.pointerType === "mouse" && e.button !== 0)) return;
  e.preventDefault();
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  drag = {
    id: Number(el.dataset.tile),
    el,
    startX: e.clientX,
    startY: e.clientY,
    offX: e.clientX - rect.left,
    offY: e.clientY - rect.top,
    ghost: null,
    hover: null,
    pointerId: e.pointerId,
  };
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
}

function onPointerMove(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  e.preventDefault();
  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;
  if (!drag.ghost) {
    if (Math.hypot(dx, dy) < 8) return;
    const g = drag.el.cloneNode(true);
    g.classList.add("drag-ghost");
    document.body.appendChild(g);
    drag.ghost = g;
    drag.el.classList.add("dragging-origin");
  }
  drag.ghost.style.transform =
    `translate(${e.clientX - drag.offX}px, ${e.clientY - drag.offY}px) scale(1.12) rotate(-4deg)`;
  const target = dropTargetAt(e.clientX, e.clientY);
  if (target !== drag.hover) {
    drag.hover?.classList.remove("hover");
    target?.classList.add("hover");
    drag.hover = target;
  }
}

function dropTargetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const slot = el.closest(".slot");
  if (slot && !round.locked[Number(slot.dataset.slot)]) return slot;
  return el.closest(".tray");
}

function endDrag() {
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerCancel);
  drag?.ghost?.remove();
  drag?.hover?.classList.remove("hover");
  drag?.el.classList.remove("dragging-origin");
  drag = null;
}

function onPointerUp(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const d = drag;
  if (!d.ghost) {
    endDrag();
    lastPointerTap = Date.now();
    tapTile(d.id);
    return;
  }
  const target = dropTargetAt(e.clientX, e.clientY);
  endDrag();
  if (!target) return;
  lastPointerTap = Date.now();
  if (target.classList.contains("slot")) moveTile(d.id, Number(target.dataset.slot));
  else moveTile(d.id, null);
}

function onPointerCancel() { endDrag(); }

// --- Validation ------------------------------------------------------------
function setFeedback(text, kind) {
  const f = $("feedback");
  f.textContent = text;
  f.className = "feedback" + (kind ? " " + kind : "");
}

function checkRound() {
  return round.slots.map((s, i) => {
    const t = round.tiles.find((x) => x.id === round.placement[i]);
    return !!t && t.ch === s.expected && t.silent === s.silent;
  });
}

function validate() {
  if (!round || round.done || round.placement.some((x) => x == null)) return;
  if (round.isSyl) return validateSyl();
  round.attempts++;
  // Première réponse proposée, gardée pour l'historique (le parent peut revoir les erreurs).
  if (round.firstAnswer == null) {
    const out = round.chars.slice();
    round.slots.forEach((s, i) => {
      const tl = round.tiles.find((x) => x.id === round.placement[i]);
      out[s.ci] = tl ? tl.ch : "?";
      for (let k = s.ci + 1; k <= (s.end ?? s.ci); k++) out[k] = ""; // bloc de sons : une case pour plusieurs lettres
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

  // Mode correction immédiate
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
    // Les bonnes lettres restent en place (verrouillées), les fausses sont signalées.
    ok.forEach((good, i) => { if (good) round.locked[i] = true; });
    renderRound();
    ok.forEach((good, i) => {
      const slot = !good && document.querySelector(`.slot[data-slot="${i}"]`);
      if (!slot) return;
      slot.classList.add("wrong");
      const tl = slot.querySelector(".tile");
      if (tl) tl.setAttribute("aria-label", tl.getAttribute("aria-label") + t(", à changer"));
    });
    // D'abord ce qui est juste, ensuite ce qu'il reste à changer.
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

/** L'enfant n'y arrive pas : on passe au mot suivant (compté comme à revoir). */
function skipWord() {
  if (!round || round.done) return;
  round.done = true;
  if (round.multPlay) return skipMultRound();
  if (round.isSyl) return skipSyl();
  if (round.choice) {
    run.results.push({ word: round.word, success: false, skipped: true, attempts: Math.max(1, round.attempts), hints: 0, firstAnswer: round.firstAnswer });
    $("skip-btn").disabled = true;
    renderChoices(); // montre la bonne réponse
    setFeedback(t("Pas grave ! Voici la bonne réponse. 👀"), "good");
    $("clear-btn").classList.add("hidden");
    if (play.kind === "mult") speech.say(`${multSay(round.word)}, ${round.word.text}`); else sayWord();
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

function nextWord(delay) {
  const current = round;
  const last = run.results[run.results.length - 1];
  const moreStages = !!(chain && last && last.word === chain.word && !last.skipped && chain.stage < play.mult_steps.length - 1);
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
      last.attempts = all.reduce((n, r) => n + (r.attempts || 1), 0);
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
    btn.onclick = () => { btn.onclick = null; $("validate-btn").classList.toggle("hidden", !SLOT_KINDS.includes(play.kind)); go(); };
    setTimeout(() => btn.focus({ preventScroll: true }), 50);
    return;
  }
  setTimeout(go, delay);
}

/** Remet toutes les lettres posées (non verrouillées) sur le plateau. */
function clearAll() {
  if (!round || round.done || round.choice) return;
  let moved = false;
  round.placement.forEach((tid, i) => { if (tid != null && !round.locked[i]) { round.placement[i] = null; moved = true; } });
  if (!moved) return;
  clearMarks();
  sfx.drop();
  renderRound();
}


function wordRow(chars, word, answer, ok, label) {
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
  row.append(...(gphOn() && !answer ? gphGroup(items, gphMarks(word.text, wordLang(word), word.silent, word.graphemes)) : items.map((x) => x[1])));
  wrap.appendChild(row);
  return wrap;
}


// ---------------------------------------------------------------------------
// Résumé d'un groupe de mots
// ---------------------------------------------------------------------------
function showListResults() {
  round = null;
  if (run.firstRun) clearPause();
  $("progress-fill").style.width = "100%";
  const total = run.results.length;
  const good = run.results.filter((r) => r.success).length;
  const ratio = total ? good / total : 0;

  if (run.firstRun) {
    sendPlay("results", {
      list_id: run.list.id,
      list_name: run.list.name,
      play_id: play.playId,
      step: play.path ? play.path.step : undefined,
      // Mission du jour : elle change d'un jour à l'autre. Jouée sans internet, le serveur saura quelle étape c'était.
      daily_path: play.id === "daily" && play.path ? { total: play.path.total, kind: play.kind } : undefined,
      words: run.results.map((r) => ({
        word_id: r.word.id, success: r.success, attempts: r.attempts || 1, hints: r.hints || 0, answer: r.firstAnswer,
        skipped: !!r.skipped,
      })),
    }).then((res) => {
      // Premier jeu de la journée : un nouvel autocollant pour l'album.
      if (res && res.sticker && res.sticker.new && play && play.child) {
        const box = $("sticker-new");
        box.replaceChildren(el("span", { className: "sticker-big", textContent: stickerFor(res.sticker.days - 1) }),
          el("span", { textContent: " " + t("Nouvel autocollant pour ton album !") }));
        box.classList.remove("hidden");
      }
    }).catch(() => {});
  }

  $("sticker-new").classList.add("hidden");
  $("result-group").textContent = listName(run.list);
  // Pas de note : un message d'encouragement, et la liste des mots pour revoir ensemble.
  $("result-title").textContent = ratio === 1 ? t("Tout est juste !") : cheer();
  $("result-mascot").textContent = ["🦉", "🏆", "🌈", "🚀", "💪", "🎉"][Math.floor(Math.random() * 6)];
  $("result-score").textContent = t(ratio === 1
    ? { spell: "Tu as reconstruit tous les mots. 🌟", missing: "Tu as trouvé toutes les lettres. 🌟", choose: "Tu as trouvé tous les bons mots. 🌟", syllables: "Tu as assemblé tous les mots. 🌟", mult: "Tous tes calculs sont justes. 🌟" }[play.kind]
    : play.kind === "mult" ? "Tu as bien travaillé. Regardons les calculs ensemble." : "Tu as bien travaillé. Regardons les mots ensemble.");
  const list = $("result-list");
  list.innerHTML = "";
  run.results.forEach((r) => {
    const li = document.createElement("li");
    li.className = "result-item " + (r.success ? "ok" : "ko");
    const icon = document.createElement("span");
    icon.className = "result-icon";
    icon.textContent = r.success ? "✅" : r.skipped ? "⏭" : "🔁";
    li.appendChild(icon);
    const chars = displayText(r.word.text);
    if (r.word.prompt || play.kind === "choose") {
      // Tables et bon mot parmi 3 : l'énoncé, la bonne réponse et, si besoin, la réponse donnée.
      const good = r.word.prompt ? `${r.word.prompt} = ${r.word.text}` : chars.join("");
      li.appendChild(el("div", { className: "result-choice" },
        el("span", { className: "result-choice-good", textContent: good }),
        r.chosen && !r.success ? el("span", { className: "result-label" }, t("Ta réponse : "), el("span", { className: "err-got", textContent: r.word.prompt ? r.chosen : displayText(r.chosen).join("") })) : null,
        r.skipped ? el("span", { className: "result-label", textContent: t("Passé") }) : null));
      list.appendChild(li);
      return;
    }
    if (r.skipped) {
      li.appendChild(wordRow(chars, r.word, null, null, t("Mot passé")));
    } else if (play.mode === "continuous" && !r.success && r.sylAnswer) {
      li.appendChild(sylAnswerRow(r.sylAnswer));
      li.appendChild(wordRow(chars, r.word, null, null, t("La bonne réponse")));
    } else if (play.mode === "continuous" && !r.success) {
      li.appendChild(wordRow(chars, r.word, r.answer, r.ok, t("Ta réponse")));
      li.appendChild(wordRow(chars, r.word, null, null, t("La bonne réponse")));
    } else {
      li.appendChild(wordRow(chars, r.word, null, null, null));
    }
    list.appendChild(li);
  });

  const nextSeries = play.lists.slice(play.listIndex + 1).some((l) => l.words.length);
  $("fix-btn").classList.toggle("hidden", good === total);
  $("fix-btn").textContent = play.kind === "mult" ? t("✏️ Refaire les calculs ratés") : t("✏️ Refaire les mots ratés");
  $("next-btn").textContent = nextSeries ? t("➡ Série suivante") : t("🏁 Terminer");
  show("screen-results");
  sfx.end();
  if (!calm()) confetti(50);
  if (play.settings.read_aloud) setTimeout(() => sayText(`${$("result-title").textContent} ${$("result-score").textContent}`), 400);
}

/** Étapes d'un parcours : ① ✔, l'étape en cours mise en avant, les suivantes à venir. Pas de note, juste où on en est. */
function renderPathDots(box, path, currentDone) {
  box.classList.toggle("hidden", !path);
  if (!path) return box.replaceChildren();
  box.replaceChildren(...path.steps.map((st, i) => {
    const n = i + 1;
    const done = n < path.step || (n === path.step && currentDone);
    const now = n === path.step && !currentDone;
    const kind = KIND_ICONS[st.kind] || "🔤";
    return el("li", { className: "path-dot" + (done ? " done" : "") + (now ? " now" : ""), "aria-current": now ? "step" : null,
      "aria-label": t("Étape {n}", { n }) + (done ? t(", finie") : now ? t(", en cours") : "") },
    el("span", { "aria-hidden": "true", textContent: done ? "✔" : kind }));
  }));
}

const KIND_ICONS = { spell: "🔤", missing: "🧩", choose: "👀", syllables: "🧱" };
const STEP_NAMES = { spell: "Recomposer le mot", missing: "Lettres manquantes", choose: "Le bon mot parmi 3", syllables: "Assembler les syllabes" };

/** Fin d'une étape de parcours (pas la dernière) : on enchaîne, ou on fait une pause. */
function showStepDone() {
  run = null;
  round = null;
  const path = play.path;
  noteDone();
  const next = path.steps[path.step];
  $("end-avatar").textContent = play.child ? play.child.avatar : "🏆";
  $("end-title").textContent = t("Étape {n} finie !", { n: path.step });
  $("end-sub").textContent = play.child ? t("Bravo {name} !", { name: play.child.name }) + " 🌟" : t("Bravo !") + " 🌟";
  $("path-next-text").textContent = t("La suite : {step}", { step: `${KIND_ICONS[next.kind] || ""} ${t(STEP_NAMES[next.kind] || "")}` });
  renderPathDots($("path-next-dots"), path, true);
  $("path-next").classList.remove("hidden");
  $("eval-box").classList.add("hidden");
  $("eval-thanks").classList.add("hidden");
  $("end-back-btn").classList.add("hidden");
  show("screen-end");
  sfx.end();
  if (!calm()) confetti(30);
  if (play.settings.read_aloud) setTimeout(() => sayText(`${$("end-title").textContent} ${$("path-next-text").textContent}`), 400);
  $("path-continue").focus({ preventScroll: true });
}

async function continuePath() {
  if (!play || !play.path || !play.loadStep) return;
  const btn = $("path-continue");
  btn.disabled = true;
  const { onExit, apiBase, saveSettings, loadStep, playId, send, onProgress } = play;
  try {
    const data = await loadStep(play.path.step + 1);
    $("path-next").classList.add("hidden");
    startPlay(data, { onExit, apiBase, saveSettings, loadStep, playId, send, onProgress });
  } catch (_) { /* hors ligne : l'enfant peut réessayer ou faire une pause */ }
  btn.disabled = false;
}

function showEnd() {
  if (play.path && play.path.step < play.path.total && play.loadStep) return showStepDone();
  run = null;
  round = null;
  noteDone();
  $("path-next").classList.add("hidden");
  $("end-avatar").textContent = play.child ? play.child.avatar : "🏆";
  $("end-title").textContent = play.child ? t("Bravo {name} !", { name: play.child.name }) : t("Bravo !");
  $("end-sub").textContent = play.path ? t("Parcours fini, tu as fait toutes les étapes ! 🌟") : t(END_SUB);
  // La phrase « fin de mission » enregistrée ne correspond plus au texte d'un parcours.
  $("end-sub").parentElement.querySelector(".btn-say").dataset.key = play.path ? "" : "end";
  $("eval-box").classList.remove("hidden");
  $("eval-thanks").classList.add("hidden");
  $("end-back-btn").classList.add("hidden");
  $("eval-choices").replaceChildren(...FEELINGS.map((f) => el("button", {
    type: "button", className: "eval-choice", "aria-label": f.say,
    onclick: (e) => chooseFeeling(f, e.currentTarget),
  }, el("span", { textContent: f.emoji, "aria-hidden": "true" }))));
  show("screen-end");
  sfx.end();
  if (!calm()) confetti(40);
  if (play.settings.read_aloud) setTimeout(() => sayText(`${$("end-title").textContent} ${$("end-sub").textContent} ${$("eval-q").textContent}`, play.path ? undefined : "end"), 400);
}

/** Étape ou mission finie : l'accueil hors connexion le sait. */
function noteDone() {
  if (!play.onProgress) return;
  const p = play.path;
  play.onProgress(p ? { step: p.step, total: p.total, playId: play.playId } : {}).catch(() => {});
}

const END_SUB = "Mission terminée, tu as tout fait ! 🌟";
const CHEERS = ["Bravo !", "Super !", "Génial !", "Bien joué !", "Trop fort !", "Excellent !", "Tu y es arrivé !", "Champion !"];
const cheer = () => t(CHEERS[Math.floor(Math.random() * CHEERS.length)]) + " " + ["🎉", "🌟", "✨", "💪", "🚀"][Math.floor(Math.random() * 5)];
function cheerMascot() {
  const m = $("cheer");
  m.textContent = ["🦉", "🐸", "🦄", "🐼", "🦊", "🐙"][Math.floor(Math.random() * 6)];
  m.classList.remove("show");
  void m.offsetWidth;
  m.classList.add("show");
}

/** Auto-évaluation : l'enfant dit comment il a trouvé la session. */
function chooseFeeling(f, btn) {
  if (!play) return;
  document.querySelectorAll(".eval-choice").forEach((b) => b.classList.toggle("active", b === btn));
  document.querySelectorAll(".eval-choice").forEach((b) => (b.disabled = true));
  sendPlay("eval", { level: f.level, play_id: play.playId }).catch(() => {});
  if (play.settings.read_aloud) sayText(f.say, "feel_" + f.level);
  sfx.good();
  setTimeout(() => {
    $("eval-box").classList.add("hidden");
    $("eval-thanks").textContent = `${f.emoji} ${t("Merci !")} 💜`;
    $("eval-thanks").classList.remove("hidden");
    $("end-back-btn").classList.remove("hidden");
    $("end-back-btn").focus({ preventScroll: true });
  }, 500);
}

// ---------------------------------------------------------------------------
// Lecture d'un texte adapté : le texte du guide, mis en forme, page par page
// ---------------------------------------------------------------------------
/**
 * La mise en forme choisie par le guide s'applique à la lecture. L'enfant peut la changer avec ⚙️,
 * le temps de la mission : ses propres réglages ne changent pas pour les autres missions.
 */
function startReadSettings(data) {
  const r = data.read || {};
  const f = { ...READ_DEFAULTS, ...(r.format || {}) };
  play.read = { text: r.text || "", lang: r.lang === "en" ? "en" : "fr", chunk: f.chunk, format: f, pages: readPages(r.text, f.chunk), page: 0, heard: new Set(), shown: false };
  Object.assign(play.settings, { font: f.font, size: f.size, syllables: f.syllables, mirror_colors: f.mirror, graphemes: f.sounds, spacing: f.letters, read_alt: f.alt_lines });
  play.saveSettings = null;
}

/** Mise en forme du moment : celle du guide, avec les changements faits par l'enfant dans ⚙️. */
function readFormatNow() {
  const st = play.settings, f = play.read.format;
  return { ...f, font: st.font || f.font, size: st.size || f.size, syllables: !!st.syllables, mirror: !!st.mirror_colors, sounds: !!st.graphemes, letters: !!st.spacing, alt_lines: !!st.read_alt };
}

function startReading(resume = null) {
  play.read.page = resume ? resume.page : 0;
  play.read.heard = new Set(resume ? resume.heard : []);
  play.read.shown = true;
  show("screen-game");
  ["hint-btn", "mult-stages", "model-wrap", "game-area"].forEach((id) => $(id).classList.add("hidden"));
  $("progress-dots").replaceChildren();
  $("read-area").classList.remove("hidden");
  $("list-name").textContent = serverLabel(play.name);
  drawRead();
  if (play.settings.read_aloud && !play.saidInstr.has("read")) {
    play.saidInstr.add("read");
    setTimeout(() => sayText(INSTRUCTIONS.read), 300);
  }
}

function drawRead() {
  const r = play.read;
  stopSaying();
  const n = r.pages.length;
  r.sentences = renderPage($("read-text"), r.pages[r.page], readFormatNow(), r.lang);
  for (const w of $("read-text").querySelectorAll(".rw")) if (r.heard.has(w.dataset.word.toLocaleLowerCase(r.lang))) w.classList.add("heard");
  $("progress-text").textContent = `${r.page + 1}/${n}`;
  const bar = $("progress-bar");
  bar.setAttribute("aria-valuemax", String(n));
  bar.setAttribute("aria-valuenow", String(r.page + 1));
  bar.setAttribute("aria-valuetext", t("Partie {i} sur {n}", { i: r.page + 1, n }));
  $("progress-fill").style.width = (n > 1 ? (r.page / (n - 1)) * 100 : 100) + "%";
  $("read-prev").classList.toggle("hidden", r.page === 0);
  const last = r.page === n - 1;
  $("read-next").textContent = last ? t("✔ J'ai fini de lire") : t("➡ Suite");
}

function turnPage(d) {
  const r = play && play.read;
  if (!r) return;
  if (d > 0 && r.page === r.pages.length - 1) return finishReading();
  r.page = Math.max(0, Math.min(r.pages.length - 1, r.page + d));
  drawRead();
  saveReadPause();
  $("read-text").scrollIntoView({ block: "nearest" });
}

/** Un mot touché : il est lu à voix haute, et sa ligne est mise en avant. */
function onReadTap(e) {
  const w = e.target.closest && e.target.closest(".rw");
  if (!w || !play || !play.read) return;
  const r = play.read;
  stopSaying();
  document.querySelectorAll("#read-text .rw.saying").forEach((x) => x.classList.remove("saying"));
  w.classList.add("saying", "heard");
  r.heard.add(w.dataset.word.toLocaleLowerCase(r.lang));
  drawBands($("read-text"), w);
  speech.say(w.dataset.word, { lang: r.lang, slow: true, onEnd: () => w.classList.remove("saying") });
}

/** 🔊 : lit la page phrase par phrase, la phrase lue est surlignée. Un deuxième appui arrête. */
function sayPage() {
  const r = play.read;
  if (!r.shown) return;
  if (r.saying) return stopSaying();
  const token = {};
  r.saying = token;
  $("speak-btn").classList.add("speaking");
  const next = (i) => {
    if (r.saying !== token) return;
    document.querySelectorAll("#read-text .rsent.saying").forEach((x) => x.classList.remove("saying"));
    if (i >= r.sentences.length) return stopSaying();
    $("read-text").querySelector(`.rsent[data-s="${i}"]`)?.classList.add("saying");
    speech.say(r.sentences[i], { lang: r.lang, onEnd: () => setTimeout(() => next(i + 1), 250) });
  };
  next(0);
}
function stopSaying() {
  const r = play && play.read;
  if (r && r.saying) { r.saying = null; speech.stop(); }
  $("speak-btn").classList.remove("speaking");
  document.querySelectorAll("#read-text .saying").forEach((x) => x.classList.remove("saying"));
}

function finishReading() {
  const r = play.read;
  stopSaying();
  clearPause();
  r.shown = false;
  $("read-area").classList.add("hidden");
  $("game-area").classList.remove("hidden");
  // Pas de note : on garde seulement que le texte a été lu, et les mots que l'enfant a voulu entendre.
  sendPlay("results", {
    list_id: "read", list_name: play.name, play_id: play.playId,
    words: [{ word_id: "read", heard: [...r.heard] }],
  }).catch(() => {});
  showEnd();
}

window.addEventListener("resize", () => { if (play && play.read && play.read.shown) drawBands($("read-text")); });

// ---------------------------------------------------------------------------
// Police et taille modifiables pendant la séance (« Aa »)
// ---------------------------------------------------------------------------
const PLAY_FONTS = [
  { v: "andika", label: "Andika", css: "Andika" },
  { v: "opendyslexic", label: "OpenDyslexic", css: "OpenDyslexic" },
  { v: "lexend", label: "Lexend", css: "Lexend" },
];
const PLAY_SIZES = [{ v: "normal", label: "A" }, { v: "large", label: "A+" }, { v: "xlarge", label: "A++" }];
const PLAY_THEMES = [
  { v: "cream", label: "Crème" }, { v: "pastel", label: "Pastel" },
  { v: "white", label: "Blanc" }, { v: "contrast", label: "Contraste" },
];
const READ_TOGGLES = [
  { k: "mirror_colors", label: "b d p q en couleur" },
  { k: "syllables", label: "Syllabes en couleur" },
  { k: "graphemes", label: "Sons en blocs" },
  { k: "spacing", label: "Lettres espacées" },
];
const SCREEN_TOGGLES = [{ k: "calm", label: "Mode calme" }];
/** Lecture d'un texte : une ligne sur deux en couleur. */
const TEXT_TOGGLES = [{ k: "read_alt", label: "Une ligne sur deux en couleur" }];
const SOUND_TOGGLES = [
  { k: "read_aloud", label: "Lire les consignes" },
  { k: "sounds", label: "Bruitages" },
];
const PACE_TOGGLES = [{ k: "pace", label: "Je passe moi-même à la suite", on: "manual", off: "auto" }];

/** Redessine l'exercice en cours avec la fonction qui correspond à son type (mots, choix, tables). */
function redrawRound() {
  if (play && play.kind === "read" && play.read.shown) return drawRead();
  if (!round) return;
  if (round.typed) renderTyped();
  else if (round.build) renderBuild();
  else if (round.choice) renderChoices();
  else renderRound();
}

function renderFontPanel() {
  const st = play.settings;
  const pick = (key, value) => {
    st[key] = value;
    applyChildSettings({ ...st });
    layoutSize();
    if (key === "sounds") setSfx(value !== false);
    // Le panneau et l'enregistrement d'abord : un souci d'affichage de l'exercice ne doit pas les bloquer.
    keepFocus($("font-panel"), renderFontPanel);
    if (play.saveSettings) play.saveSettings({ ...st }).catch(() => {});
    redrawRound();
  };
  $("font-choices").replaceChildren(...PLAY_FONTS.map((f) => el("button", {
    type: "button", className: "font-choice" + (st.font === f.v ? " active" : ""), "aria-pressed": String(st.font === f.v),
    onclick: () => pick("font", f.v),
  }, el("span", { className: "font-sample", style: `font-family:${f.css}`, textContent: t("Bonjour") }), el("small", { textContent: f.label }))));
  $("size-choices").replaceChildren(...PLAY_SIZES.map((z, i) => el("button", {
    type: "button", className: "size-choice" + ((st.size || "normal") === z.v ? " active" : ""), "aria-pressed": String((st.size || "normal") === z.v),
    style: `font-size:${18 + i * 6}px`, textContent: z.label, onclick: () => pick("size", z.v),
  })));
  // Confort de lecture : fond et aides visuelles, comme dans la fiche de l'enfant.
  $("theme-choices").replaceChildren(...PLAY_THEMES.map((th) => el("button", {
    type: "button", className: `theme-choice swatch-${th.v}` + ((st.theme || "cream") === th.v ? " active" : ""),
    "aria-pressed": String((st.theme || "cream") === th.v), textContent: t(th.label), onclick: () => pick("theme", th.v),
  })));
  const isOn = (tg) => (tg.on ? st[tg.k] === tg.on : !!st[tg.k]);
  const toggles = (list) => list.map((tg) => el("button", {
    type: "button", className: "toggle-choice" + (isOn(tg) ? " on" : ""), role: "switch", "aria-checked": String(isOn(tg)),
    onclick: () => pick(tg.k, tg.on ? (isOn(tg) ? tg.off : tg.on) : !st[tg.k]),
  }, el("span", { className: "toggle-dot", "aria-hidden": "true" }), el("span", { textContent: t(tg.label) })));
  $("read-toggles").replaceChildren(...toggles(play.kind === "read" ? READ_TOGGLES.concat(TEXT_TOGGLES) : READ_TOGGLES));
  $("screen-toggles").replaceChildren(...toggles(SCREEN_TOGGLES));
  $("sound-toggles").replaceChildren(...toggles(SOUND_TOGGLES));
  $("pace-toggles").replaceChildren(...toggles(PACE_TOGGLES));
  // En calcul, le bouton « Calcul suivant » est toujours là : le réglage ne servirait à rien.
  const noPace = play.kind === "mult" || play.kind === "read";
  $("pace-title").classList.toggle("hidden", noPace);
  $("pace-toggles").classList.toggle("hidden", noPace);
}
/** Bloque le défilement de la page derrière une fenêtre (sur iOS, overflow: hidden ne suffit pas). */
let lockedY = null;
function lockScroll(on) {
  const b = document.body;
  if (on && lockedY == null) {
    lockedY = window.scrollY;
    b.style.top = `-${lockedY}px`;
    b.classList.add("modal-open");
  } else if (!on && lockedY != null) {
    b.classList.remove("modal-open");
    b.style.top = "";
    window.scrollTo(0, lockedY);
    lockedY = null;
  }
}
function toggleFontPanel(open) {
  const panel = $("font-panel");
  const show = open ?? panel.classList.contains("hidden");
  if (show) renderFontPanel();
  panel.classList.toggle("hidden", !show);
  $("font-backdrop").classList.toggle("hidden", !show);
  lockScroll(show);
  if (show) {
    panel.scrollTop = 0;
    if (!releasePanel) releasePanel = trapFocus(panel, $("font-close"));
  } else if (releasePanel) {
    releasePanel();
    releasePanel = null;
  }
}
let releasePanel = null;

// ---------------------------------------------------------------------------
// Branchements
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
    if (play.kind === "read") return startReading(p);
    startList(p.listIndex, null, true, p);
  });
  $("clear-btn").addEventListener("click", clearAll);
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
