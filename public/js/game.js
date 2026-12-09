/* Jeu de l'enfant : recomposer les mots d'une session, groupe par groupe. */
import { speech, sfx, confetti, setSfx } from "./audio.js";
import { api } from "./api.js";
import { $, el, show, isLetter, displayText, shuffle, FEELINGS, syllableIndexes, mirrorClass, decoyLetters, applyChildSettings, articleLength, wordDistractors, stickerFor } from "./util.js";

let play = null;  // { id, name, mode, child, lists, listIndex, onExit }
let run = null;   // groupe en cours : { list, words, index, results, firstRun }
let round = null; // mot en cours

const audioUrl = (w) => (w.has_audio ? `${(play && play.words_base) || "/api/words"}/${w.id}/audio?v=${w.audio_v}` : null);
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/**
 * Lance une session (données de GET /api/sessions/:id ou /api/kid/sessions/:id).
 * apiBase : où envoyer résultats et ressenti ; saveSettings : enregistre police/taille choisies en cours de séance.
 */
export function startPlay(data, { onExit, apiBase = "/api/sessions", saveSettings = null }) {
  play = { ...data, listIndex: 0, onExit, apiBase, saveSettings, playId: newId() };
  play.settings = { ...((data.child && data.child.settings) || {}) };
  applyChildSettings(play.settings);
  setSfx(play.settings.sounds !== false);
  play.kind = data.kind || "spell";
  $("hint-btn").classList.toggle("hidden", data.level !== "help" || !SLOT_KINDS.includes(play.kind));
  $("play-intro-avatar").textContent = data.child ? data.child.avatar : "🎒";
  $("play-intro-title").textContent = data.child ? `Salut ${data.child.name} !` : "C'est parti !";
  const nWords = data.lists.reduce((n, l) => n + l.words.length, 0);
  const s = nWords > 1 ? "s" : "";
  $("play-intro-text").textContent = {
    spell: `${nWords} mot${s} à reconstruire.`,
    missing: `${nWords} mot${s} à compléter : trouve les lettres qui manquent.`,
    choose: `${nWords} mot${s} : écoute, puis trouve le mot bien écrit parmi 3.`,
    mult: `${nWords} calcul${s} de tables de multiplication.`,
  }[play.kind];
  $("play-intro-start").disabled = nWords === 0;
  show("screen-play-intro");
  speech.prefetch(data.lists.flatMap((l) => l.words.map(audioUrl).filter(Boolean)));
}

function startList(listIndex, words, firstRun) {
  play.listIndex = listIndex;
  const list = play.lists[listIndex];
  if (!list || !list.words.length) return nextList();
  run = { list, words: words || list.words.slice(), index: 0, results: [], firstRun };
  show("screen-game");
  startRound();
}

/** Série suivante de la mission. Les « mots à revoir » ne démarrent que si l'enfant le choisit. */
function nextList() {
  for (let i = play.listIndex + 1; i < play.lists.length; i++) {
    if (play.lists[i].words.length && !play.lists[i].review) return startList(i, null, true);
  }
  showEnd();
}

function exitPlay() {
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

/** Types de mission qui utilisent les cases et les tuiles ; les autres proposent 3 réponses. */
const SLOT_KINDS = ["spell", "missing"];

function startRound() {
  const word = run.words[run.index];
  const choiceKind = !SLOT_KINDS.includes(play.kind);
  $("slots").classList.toggle("hidden", choiceKind);
  $("tray").classList.toggle("hidden", choiceKind);
  $("validate-btn").classList.toggle("hidden", choiceKind);
  $("choices").classList.toggle("hidden", !choiceKind);
  $("prompt").classList.toggle("hidden", play.kind !== "mult");
  if (choiceKind) return startChoiceRound(word);
  const chars = displayText(word.text);
  const fixedUpTo = play.article ? 0 : articleLength(word.text); // « la girafe » : l'article est affiché tout fait (sauf option)
  const slots = []; // { ci, expected, silent }
  chars.forEach((ch, ci) => {
    if (isLetter(ch) && ci >= fixedUpTo) slots.push({ ci, expected: ch, silent: word.silent.includes(ci) });
  });
  // On évite de proposer les lettres déjà dans le bon ordre (si possible).
  let tiles = slots.map((s, i) => ({ id: i, ch: s.expected, silent: s.silent }));
  // Niveau avancé : quelques lettres en plus, choisies au hasard (souvent des lettres qu'on confond).
  if (play.level === "advanced") {
    const extra = Math.max(2, Math.min(4, Math.round(slots.length * 0.4)));
    decoyLetters(word.text.slice(fixedUpTo), extra).forEach((ch, k) => tiles.push({ id: slots.length + k, ch, silent: false, decoy: true }));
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

  const syl = syllableIndexes(word.text);
  slots.forEach((s) => (s.syl = syl[s.ci]));
  round = {
    word,
    chars,
    fixedUpTo,
    syl,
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

  $("progress-text").textContent = `${run.index + 1}/${run.words.length}`;
  $("progress-fill").style.width = (run.index / run.words.length) * 100 + "%";
  $("list-name").textContent = run.list.name;
  setFeedback("");
  $("skip-btn").disabled = false;
  layoutSize();
  renderRound();
  if (play.settings.show_model) showModel();
  else setTimeout(() => sayWord(), 350);
}

/** Lettres à faire trouver : environ 40 %, en priorité les lettres muettes (au moins une, jamais toutes). */
function missingSlots(slots) {
  const n = Math.max(1, Math.min(slots.length - 1, Math.round(slots.length * 0.4)));
  const order = shuffle(slots.map((_, i) => i)).sort((a, b) => Number(slots[b].silent) - Number(slots[a].silent));
  return new Set(order.slice(0, n));
}

// --- Bon mot parmi 3, tables de multiplication -------------------------------
function startChoiceRound(word) {
  const options = play.kind === "mult" ? multOptions(word) : [word.text, ...wordDistractors(word.text, 2)];
  round = { word, choice: true, options: shuffle(options.map((text) => ({ text, wrong: false }))), attempts: 0, hints: 0, firstAnswer: null, done: false, chars: displayText(word.text), fixedUpTo: 0, slots: [] };
  $("progress-text").textContent = `${run.index + 1}/${run.words.length}`;
  $("progress-fill").style.width = (run.index / run.words.length) * 100 + "%";
  $("list-name").textContent = run.list.name;
  $("prompt").textContent = play.kind === "mult" ? `${word.prompt} = ?` : "";
  setFeedback("");
  $("skip-btn").disabled = false;
  renderChoices();
  setTimeout(() => sayWord(), 350);
}

function renderChoices() {
  const right = round.word.text;
  $("choices").replaceChildren(...round.options.map((o) => el("button", {
    type: "button",
    className: "choice-answer" + (play.kind === "mult" ? " number" : "") + (o.wrong ? " wrong" : "") + (round.done && o.text === right ? " right" : ""),
    disabled: round.done || o.wrong,
    "aria-label": (o.wrong ? "Faux : " : "") + o.text,
    onclick: () => pickChoice(o),
  }, play.kind === "mult" ? o.text : displayText(o.text).join(""))));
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
    setFeedback(cheer(), "good");
    cheerMascot();
    sfx.good();
    confetti(24);
    if (play.kind === "mult") speech.say(`${round.word.say}, ${round.word.text}`);
    nextWord(1600);
  } else {
    o.wrong = true;
    renderChoices();
    setFeedback("Pas tout à fait ! Essaie une autre réponse.", "bad");
    sfx.bad();
  }
}

/** Réponses proches pour une multiplication : la table d'à côté, le nombre d'à côté. */
function multOptions(w) {
  const right = w.a * w.b;
  const near = [w.a * (w.b + 1), w.a * (w.b - 1), (w.a + 1) * w.b, (w.a - 1) * w.b, right + 1, right - 1, right + 10, right - 10]
    .filter((n) => n > 0 && n !== right);
  return [String(right), ...shuffle([...new Set(near)]).slice(0, 2).map(String)];
}

// --- Mot modèle : montré quelques secondes avant de le recomposer ------------
let modelTimer = null;
function showModel() {
  const box = $("model");
  box.replaceChildren(wordRow(round.chars, round.word, null, null, null));
  $("model-wrap").classList.remove("hidden");
  $("game-area").classList.add("hidden");
  sayWord();
  const current = round;
  clearTimeout(modelTimer);
  modelTimer = setTimeout(() => { if (round === current) hideModel(); }, 4000);
}
function hideModel() {
  clearTimeout(modelTimer);
  $("model-wrap").classList.add("hidden");
  $("game-area").classList.remove("hidden");
}

// --- Ampoule (niveau « avec aide ») : place la bonne lettre suivante ----------
function giveHint() {
  if (!round || round.done) return;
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
  if (!round) return;
  const btn = $("speak-btn");
  btn.classList.add("speaking");
  speech.say(round.word.say || round.word.text, { audioUrl: audioUrl(round.word), onEnd: () => btn.classList.remove("speaking") });
  setTimeout(() => btn.classList.remove("speaking"), 4000);
}

/** Taille des tuiles adaptée à l'écran et au nombre de lettres. */
function layoutSize() {
  if (!round) return;
  const avail = Math.min(window.innerWidth, 980) - 40;
  const longest = Math.max(...round.word.text.split(" ").map((w) => Array.from(w).length));
  const perRow = Math.max(longest, 5);
  const gap = play && play.settings.spacing ? 16 : 8;
  const size = Math.floor((avail - (perRow - 1) * gap) / perRow);
  const scale = { large: 1.15, xlarge: 1.3 }[play && play.settings.size] || 1;
  // Plus grand si demandé dans les réglages, mais sans dépasser la largeur de l'écran.
  const fit = Math.floor((avail - (longest - 1) * gap) / Math.max(longest, 1));
  const wanted = Math.max(44, Math.min(84, size)) * scale;
  document.documentElement.style.setProperty("--tile-size", Math.round(Math.max(40, Math.min(wanted, fit, 110))) + "px");
}

function tileEl(tile, slotIndex) {
  const el = document.createElement("div");
  el.className = "tile" + (tile.silent ? " silent" : "") + (mirrorClass(tile.ch) ? " " + mirrorClass(tile.ch) : "");
  el.textContent = tile.ch;
  el.dataset.tile = tile.id;
  el.setAttribute("role", "button");
  el.setAttribute("aria-label", "Lettre " + tile.ch + (tile.silent ? " (muette)" : ""));
  if (slotIndex != null && round.locked[slotIndex]) el.classList.add("locked");
  else el.addEventListener("pointerdown", onPointerDown);
  return el;
}

function renderRound() {
  const slotsBox = $("slots");
  slotsBox.innerHTML = "";
  let group = document.createElement("div");
  group.className = "slot-word";
  let si = 0;
  round.chars.forEach((ch, ci) => {
    if (ch === " ") {
      slotsBox.appendChild(group);
      group = document.createElement("div");
      group.className = "slot-word";
      return;
    }
    if (!isLetter(ch) || ci < round.fixedUpTo) {
      // L'article (« La », « L' ») forme un seul bloc, tout fait.
      const last = group.lastElementChild;
      if (ci < round.fixedUpTo && last && last.classList.contains("article")) { last.textContent += ch; return; }
      const fx = document.createElement("span");
      fx.className = "fixed-char" + (ci < round.fixedUpTo ? " article" : "");
      fx.textContent = ch;
      group.appendChild(fx);
      return;
    }
    const idx = si++;
    const slot = document.createElement("div");
    slot.className = "slot";
    // Niveau « avec aide » : les cases d'une même syllabe ont la même couleur de fond.
    if (play.level === "help" && play.settings.syllables) slot.classList.add(round.slots[idx].syl % 2 ? "syl-b" : "syl-a");
    slot.dataset.slot = idx;
    const tid = round.placement[idx];
    if (tid != null) {
      slot.classList.add("filled");
      slot.appendChild(tileEl(round.tiles.find((t) => t.id === tid), idx));
    }
    if (round.locked[idx]) slot.classList.add(round.given.has(idx) ? "given" : "right");
    group.appendChild(slot);
  });
  slotsBox.appendChild(group);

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
  if (Array.from(e.key).length !== 1 || !isLetter(e.key)) return;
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
    tapTile(d.id);
    return;
  }
  const target = dropTargetAt(e.clientX, e.clientY);
  endDrag();
  if (!target) return;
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
  round.attempts++;
  // Première réponse proposée, gardée pour l'historique (le parent peut revoir les erreurs).
  if (round.firstAnswer == null) {
    let si = 0;
    round.firstAnswer = round.chars.map((ch, ci) => {
      if (!isLetter(ch) || ci < round.fixedUpTo) return ch;
      const tid = round.placement[si++];
      const t = round.tiles.find((x) => x.id === tid);
      return t ? t.ch : "?";
    }).join("");
  }
  const ok = checkRound();
  const allGood = ok.every(Boolean);

  if (play.mode === "continuous") {
    run.results.push({
      word: round.word,
      answer: round.placement.map((tid) => round.tiles.find((t) => t.id === tid)),
      ok,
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
    setFeedback(cheer(), "good");
    cheerMascot();
    sfx.good();
    confetti(24);
    nextWord(1600);
  } else {
    // Les bonnes lettres restent en place (verrouillées), les fausses sont signalées.
    ok.forEach((good, i) => { if (good) round.locked[i] = true; });
    renderRound();
    ok.forEach((good, i) => {
      if (!good) document.querySelector(`.slot[data-slot="${i}"]`)?.classList.add("wrong");
    });
    const n = ok.filter((g) => !g).length;
    setFeedback(n === 1 ? "Presque ! Change la lettre marquée ✗." : `Presque ! Change les ${n} lettres marquées ✗.`, "bad");
    sfx.bad();
    $("validate-btn").disabled = false;
  }
}

/** L'enfant n'y arrive pas : on passe au mot suivant (compté comme à revoir). */
function skipWord() {
  if (!round || round.done) return;
  round.done = true;
  if (round.choice) {
    run.results.push({ word: round.word, success: false, skipped: true, attempts: Math.max(1, round.attempts), hints: 0, firstAnswer: round.firstAnswer });
    $("skip-btn").disabled = true;
    renderChoices(); // montre la bonne réponse
    setFeedback("Pas grave ! Voici la bonne réponse. 👀", "good");
    if (play.kind === "mult") speech.say(`${round.word.say}, ${round.word.text}`); else sayWord();
    nextWord(2600);
    return;
  }
  const answer = round.placement.map((tid) => round.tiles.find((t) => t.id === tid) || null);
  run.results.push({
    word: round.word, success: false, skipped: true, attempts: Math.max(1, round.attempts), hints: round.hints,
    firstAnswer: round.firstAnswer, answer, ok: checkRound(),
  });
  $("validate-btn").disabled = true;
  $("skip-btn").disabled = true;
  if (play.mode === "immediate") {
    // On montre le bon mot avant de passer au suivant.
    $("slots").replaceChildren(wordRow(round.chars, round.word, null, null, null));
    $("tray").replaceChildren();
    setFeedback("Pas grave ! Voici le mot. 👀", "good");
    sayWord();
    nextWord(2600);
  } else {
    nextWord(250);
  }
}

function nextWord(delay) {
  const current = round;
  setTimeout(() => {
    if (!round || round !== current) return; // la séance a été quittée entre-temps
    run.index++;
    if (run.index >= run.words.length) showListResults();
    else startRound();
  }, delay);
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
  const syl = syllableIndexes(word.text);
  const art = articleLength(word.text);
  let si = 0;
  chars.forEach((ch, ci) => {
    if (ch === " ") {
      const g = document.createElement("span");
      g.className = "mini-gap";
      row.appendChild(g);
    } else if (!isLetter(ch) || ci < art) {
      // Article (tout fait) ou ponctuation : affiché tel quel.
      const f = document.createElement("span");
      f.textContent = ch;
      f.style.fontSize = "24px";
      row.appendChild(f);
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
      row.appendChild(m);
    }
  });
  wrap.appendChild(row);
  return wrap;
}


// ---------------------------------------------------------------------------
// Résumé d'un groupe de mots
// ---------------------------------------------------------------------------
function showListResults() {
  round = null;
  $("progress-fill").style.width = "100%";
  const total = run.results.length;
  const good = run.results.filter((r) => r.success).length;
  const ratio = total ? good / total : 0;

  if (run.firstRun) {
    api.post(`${play.apiBase}/${play.id}/results`, {
      list_id: run.list.id,
      list_name: run.list.name,
      play_id: play.playId,
      words: run.results.map((r) => ({
        word_id: r.word.id, success: r.success, attempts: r.attempts || 1, hints: r.hints || 0, answer: r.firstAnswer,
        skipped: !!r.skipped,
      })),
    }).then((res) => {
      // Premier jeu de la journée : un nouvel autocollant pour l'album.
      if (res && res.sticker && res.sticker.new && play && play.child) {
        const box = $("sticker-new");
        box.replaceChildren(el("span", { className: "sticker-big", textContent: stickerFor(res.sticker.days - 1) }),
          el("span", { textContent: " Nouvel autocollant pour ton album !" }));
        box.classList.remove("hidden");
      }
    }).catch(() => {});
  }

  $("sticker-new").classList.add("hidden");
  $("result-group").textContent = run.list.name;
  // Pas de note : un message d'encouragement, et la liste des mots pour revoir ensemble.
  $("result-title").textContent = ratio === 1 ? "Tout est juste !" : cheer();
  $("result-mascot").textContent = ["🦉", "🏆", "🌈", "🚀", "💪", "🎉"][Math.floor(Math.random() * 6)];
  $("result-score").textContent = ratio === 1
    ? { spell: "Tu as reconstruit tous les mots. 🌟", missing: "Tu as trouvé toutes les lettres. 🌟", choose: "Tu as trouvé tous les bons mots. 🌟", mult: "Tous tes calculs sont justes. 🌟" }[play.kind]
    : play.kind === "mult" ? "Tu as bien travaillé. Regardons les calculs ensemble." : "Tu as bien travaillé. Regardons les mots ensemble.";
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
        r.chosen && !r.success ? el("span", { className: "result-label" }, "Ta réponse : ", el("span", { className: "err-got", textContent: r.word.prompt ? r.chosen : displayText(r.chosen).join("") })) : null,
        r.skipped ? el("span", { className: "result-label", textContent: "Passé" }) : null));
      list.appendChild(li);
      return;
    }
    if (r.skipped) {
      li.appendChild(wordRow(chars, r.word, null, null, "Mot passé"));
    } else if (play.mode === "continuous" && !r.success) {
      li.appendChild(wordRow(chars, r.word, r.answer, r.ok, "Ta réponse"));
      li.appendChild(wordRow(chars, r.word, null, null, "La bonne réponse"));
    } else {
      li.appendChild(wordRow(chars, r.word, null, null, null));
    }
    list.appendChild(li);
  });

  const rest = play.lists.slice(play.listIndex + 1).filter((l) => l.words.length);
  const nextSeries = rest.find((l) => !l.review);
  const review = rest.find((l) => l.review);
  $("fix-btn").classList.toggle("hidden", good === total);
  $("next-btn").textContent = nextSeries ? "➡ Série suivante" : "🏁 Terminer";
  // À la fin de la mission, les mots ratés des missions d'avant sont proposés, sans être imposés.
  $("review-btn").classList.toggle("hidden", !!nextSeries || !review);
  if (review) $("review-btn").textContent = `🔁 Revoir aussi ${review.words.length} mot${review.words.length > 1 ? "s" : ""} raté${review.words.length > 1 ? "s" : ""} avant`;
  show("screen-results");
  sfx.end();
  confetti(50);
}

function showEnd() {
  run = null;
  round = null;
  $("end-avatar").textContent = play.child ? play.child.avatar : "🏆";
  $("end-title").textContent = play.child ? `Bravo ${play.child.name} !` : "Bravo !";
  $("eval-box").classList.remove("hidden");
  $("eval-thanks").classList.add("hidden");
  $("end-back-btn").classList.add("hidden");
  $("eval-choices").replaceChildren(...FEELINGS.map((f) => el("button", {
    type: "button", className: "eval-choice", "aria-label": f.label,
    onclick: (e) => chooseFeeling(f, e.currentTarget),
  }, el("span", { textContent: f.emoji }), el("span", { textContent: f.label }))));
  show("screen-end");
  sfx.end();
  confetti(80);
}

const CHEERS = ["Bravo !", "Super !", "Génial !", "Bien joué !", "Trop fort !", "Excellent !", "Tu y es arrivé !", "Champion !"];
const cheer = () => CHEERS[Math.floor(Math.random() * CHEERS.length)] + " " + ["🎉", "🌟", "✨", "💪", "🚀"][Math.floor(Math.random() * 5)];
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
  api.post(`${play.apiBase}/${play.id}/eval`, { level: f.level, play_id: play.playId }).catch(() => {});
  sfx.good();
  setTimeout(() => {
    $("eval-box").classList.add("hidden");
    $("eval-thanks").textContent = `${f.emoji} Merci ! 💜`;
    $("eval-thanks").classList.remove("hidden");
    $("end-back-btn").classList.remove("hidden");
  }, 500);
}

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
const PLAY_TOGGLES = [
  { k: "mirror_colors", label: "b d p q en couleur" },
  { k: "syllables", label: "Syllabes en couleur" },
  { k: "show_model", label: "Voir le mot avant" },
  { k: "spacing", label: "Lettres espacées" },
  { k: "sounds", label: "Petits sons" },
];

function renderFontPanel() {
  const st = play.settings;
  const pick = (key, value) => {
    st[key] = value;
    applyChildSettings({ ...st });
    layoutSize();
    if (key === "sounds") setSfx(value !== false);
    if (round) renderRound();
    renderFontPanel();
    if (play.saveSettings) play.saveSettings({ ...st }).catch(() => {});
  };
  $("font-choices").replaceChildren(...PLAY_FONTS.map((f) => el("button", {
    type: "button", className: "font-choice" + (st.font === f.v ? " active" : ""), "aria-pressed": String(st.font === f.v),
    onclick: () => pick("font", f.v),
  }, el("span", { className: "font-sample", style: `font-family:${f.css}`, textContent: "Bonjour" }), el("small", { textContent: f.label }))));
  $("size-choices").replaceChildren(...PLAY_SIZES.map((z, i) => el("button", {
    type: "button", className: "size-choice" + ((st.size || "normal") === z.v ? " active" : ""), "aria-pressed": String(st.size === z.v),
    style: `font-size:${18 + i * 6}px`, textContent: z.label, onclick: () => pick("size", z.v),
  })));
  // Confort de lecture : fond et aides visuelles, comme dans la fiche de l'enfant.
  $("theme-choices").replaceChildren(...PLAY_THEMES.map((t) => el("button", {
    type: "button", className: `theme-choice swatch-${t.v}` + ((st.theme || "cream") === t.v ? " active" : ""),
    "aria-pressed": String(st.theme === t.v), textContent: t.label, onclick: () => pick("theme", t.v),
  })));
  $("toggle-choices").replaceChildren(...PLAY_TOGGLES.map((t) => el("button", {
    type: "button", className: "toggle-choice" + (st[t.k] ? " on" : ""), role: "switch", "aria-checked": String(!!st[t.k]),
    onclick: () => pick(t.k, !st[t.k]),
  }, el("span", { className: "toggle-dot", "aria-hidden": "true" }), el("span", { textContent: t.label }))));
}
function toggleFontPanel(open) {
  const panel = $("font-panel");
  const show = open ?? panel.classList.contains("hidden");
  if (show) renderFontPanel();
  panel.classList.toggle("hidden", !show);
}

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
  window.addEventListener("resize", layoutSize);
  document.addEventListener("keydown", onKey);
  $("play-intro-start").addEventListener("click", () => {
    const first = play.lists.findIndex((l) => l.words.length);
    if (first >= 0) startList(first, null, true);
  });
  $("play-intro-back").addEventListener("click", exitPlay);
  $("quit-btn").addEventListener("click", exitPlay);
  $("retry-btn").addEventListener("click", () => startList(play.listIndex, run.list.words.slice(), false));
  $("fix-btn").addEventListener("click", () => {
    const failed = run.results.filter((r) => !r.success).map((r) => r.word);
    if (failed.length) startList(play.listIndex, failed, false);
  });
  $("next-btn").addEventListener("click", nextList);
  $("review-btn").addEventListener("click", () => {
    const i = play.lists.findIndex((l) => l.review && l.words.length);
    if (i >= 0) startList(i, null, true);
  });
  $("results-quit-btn").addEventListener("click", exitPlay);
  $("end-back-btn").addEventListener("click", exitPlay);
}
