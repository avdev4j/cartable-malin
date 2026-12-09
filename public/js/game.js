/* Jeu de l'enfant : recomposer les mots d'une session, groupe par groupe. */
import { speech, sfx, confetti } from "./audio.js";
import { api } from "./api.js";
import { $, el, show, isLetter, displayText, shuffle, FEELINGS } from "./util.js";

let play = null;  // { id, name, mode, child, lists, listIndex, onExit }
let run = null;   // groupe en cours : { list, words, index, results, firstRun }
let round = null; // mot en cours

const audioUrl = (w) => (w.has_audio ? `/api/words/${w.id}/audio?v=${w.audio_v}` : null);

/** Lance une session (données de GET /api/sessions/:id). */
export function startPlay(data, { onExit }) {
  play = { ...data, listIndex: 0, onExit };
  $("play-intro-avatar").textContent = data.child ? data.child.avatar : "🎒";
  $("play-intro-title").textContent = data.child ? `Salut ${data.child.name} !` : "C'est parti !";
  const nWords = data.lists.reduce((n, l) => n + l.words.length, 0);
  $("play-intro-text").textContent =
    `${data.lists.length} groupe${data.lists.length > 1 ? "s" : ""} de mots, ${nWords} mot${nWords > 1 ? "s" : ""} à reconstruire.`;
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

function nextList() {
  for (let i = play.listIndex + 1; i < play.lists.length; i++) {
    if (play.lists[i].words.length) return startList(i, null, true);
  }
  showEnd();
}

function exitPlay() {
  speech.stop();
  round = null;
  run = null;
  const cb = play && play.onExit;
  play = null;
  cb && cb();
}

function startRound() {
  const word = run.words[run.index];
  const chars = displayText(word.text);
  const slots = []; // { ci, expected, silent }
  chars.forEach((ch, ci) => {
    if (isLetter(ch)) slots.push({ ci, expected: ch, silent: word.silent.includes(ci) });
  });
  // On évite de proposer les lettres déjà dans le bon ordre (si possible).
  let tiles = slots.map((s, i) => ({ id: i, ch: s.expected, silent: s.silent }));
  const same = (a) => a.every((t, i) => t.ch === slots[i].expected && t.silent === slots[i].silent);
  let tries = 0;
  do { tiles = shuffle(tiles); } while (tiles.length > 1 && same(tiles) && ++tries < 20);

  round = {
    word,
    chars,
    slots,
    tiles,
    placement: new Array(slots.length).fill(null), // slot -> tile id
    locked: new Array(slots.length).fill(false),
    attempts: 0,
    done: false,
  };

  $("progress-text").textContent = `${run.index + 1}/${run.words.length}`;
  $("progress-fill").style.width = (run.index / run.words.length) * 100 + "%";
  $("list-name").textContent = run.list.name;
  setFeedback("");
  layoutSize();
  renderRound();
  setTimeout(() => sayWord(false), 350);
}

function sayWord(slow) {
  if (!round) return;
  const btn = slow ? $("speak-slow-btn") : $("speak-btn");
  btn.classList.add("speaking");
  speech.say(round.word.text, { slow, audioUrl: audioUrl(round.word), onEnd: () => btn.classList.remove("speaking") });
  setTimeout(() => btn.classList.remove("speaking"), 4000);
}

/** Taille des tuiles adaptée à l'écran et au nombre de lettres. */
function layoutSize() {
  if (!round) return;
  const avail = Math.min(window.innerWidth, 980) - 40;
  const longest = Math.max(...round.word.text.split(" ").map((w) => Array.from(w).length));
  const perRow = Math.max(longest, 5);
  const size = Math.floor((avail - (perRow - 1) * 8) / perRow);
  document.documentElement.style.setProperty("--tile-size", Math.max(44, Math.min(84, size)) + "px");
}

function tileEl(tile, slotIndex) {
  const el = document.createElement("div");
  el.className = "tile" + (tile.silent ? " silent" : "");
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
  round.chars.forEach((ch) => {
    if (ch === " ") {
      slotsBox.appendChild(group);
      group = document.createElement("div");
      group.className = "slot-word";
      return;
    }
    if (!isLetter(ch)) {
      const fx = document.createElement("span");
      fx.className = "fixed-char";
      fx.textContent = ch;
      group.appendChild(fx);
      return;
    }
    const idx = si++;
    const slot = document.createElement("div");
    slot.className = "slot";
    slot.dataset.slot = idx;
    const tid = round.placement[idx];
    if (tid != null) {
      slot.classList.add("filled");
      slot.appendChild(tileEl(round.tiles.find((t) => t.id === tid), idx));
    }
    if (round.locked[idx]) slot.classList.add("right");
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
  const ok = checkRound();
  const allGood = ok.every(Boolean);

  if (play.mode === "continuous") {
    run.results.push({
      word: round.word,
      answer: round.placement.map((tid) => round.tiles.find((t) => t.id === tid)),
      ok,
      success: allGood,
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
    run.results.push({ word: round.word, attempts: round.attempts, success: round.attempts === 1 });
    renderRound();
    document.querySelectorAll(".slot").forEach((s) => s.classList.add("right"));
    $("slots").classList.add("celebrate");
    setTimeout(() => $("slots").classList.remove("celebrate"), 700);
    setFeedback(round.attempts === 1 ? "Bravo ! 🎉" : "Super, c'est corrigé ! 🌟", "good");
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
    setFeedback(n === 1 ? "Oups, une lettre n'est pas à sa place." : `Oups, ${n} lettres ne sont pas à leur place.`, "bad");
    sfx.bad();
    $("validate-btn").disabled = false;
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
  let si = 0;
  chars.forEach((ch, ci) => {
    if (ch === " ") {
      const g = document.createElement("span");
      g.className = "mini-gap";
      row.appendChild(g);
    } else if (!isLetter(ch)) {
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
        m.className = "mini" + (t && t.silent ? " silent" : "") + (ok[i] ? "" : " err");
      } else {
        m.textContent = ch;
        m.className = "mini" + (word.silent.includes(ci) ? " silent" : "");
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
  const stars = ratio === 1 ? 3 : ratio >= 0.6 ? 2 : ratio > 0 ? 1 : 0;

  if (run.firstRun) {
    api.post(`/api/sessions/${play.id}/results`, {
      list_id: run.list.id,
      words: run.results.map((r) => ({ word_id: r.word.id, success: r.success, attempts: r.attempts || 1 })),
    }).catch(() => {});
  }

  $("result-group").textContent = run.list.name;
  $("result-title").textContent = ratio === 1 ? "Parfait !" : ratio >= 0.6 ? "Bravo !" : "Bien essayé !";
  $("result-mascot").textContent = ratio === 1 ? "🏆" : ratio >= 0.6 ? "🦉" : "💪";
  $("result-score").textContent =
    play.mode === "continuous"
      ? `${good} mot${good > 1 ? "s" : ""} juste${good > 1 ? "s" : ""} sur ${total}`
      : `${good} mot${good > 1 ? "s" : ""} réussi${good > 1 ? "s" : ""} du premier coup sur ${total}`;
  $("result-stars").textContent = "⭐".repeat(stars) + "☆".repeat(3 - stars);

  const list = $("result-list");
  list.innerHTML = "";
  run.results.forEach((r) => {
    const li = document.createElement("li");
    li.className = "result-item " + (r.success ? "ok" : "ko");
    const icon = document.createElement("span");
    icon.className = "result-icon";
    icon.textContent = r.success ? "✅" : play.mode === "continuous" ? "❌" : "🔁";
    li.appendChild(icon);
    const chars = displayText(r.word.text);
    if (play.mode === "continuous" && !r.success) {
      li.appendChild(wordRow(chars, r.word, r.answer, r.ok, "Ta réponse"));
      li.appendChild(wordRow(chars, r.word, null, null, "La bonne réponse"));
    } else {
      li.appendChild(wordRow(chars, r.word, null, null, null));
      if (play.mode === "immediate" && r.attempts > 1) {
        const lab = document.createElement("span");
        lab.className = "result-label";
        lab.textContent = `Réussi en ${r.attempts} essais`;
        li.appendChild(lab);
      }
    }
    list.appendChild(li);
  });

  const hasNext = play.lists.slice(play.listIndex + 1).some((l) => l.words.length);
  $("fix-btn").classList.toggle("hidden", good === total);
  $("next-btn").textContent = hasNext ? "➡ Groupe suivant" : "🏁 Terminer";
  show("screen-results");
  sfx.end();
  if (ratio >= 0.6) confetti(60);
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

/** Auto-évaluation : l'enfant dit comment il a trouvé la session. */
function chooseFeeling(f, btn) {
  if (!play) return;
  document.querySelectorAll(".eval-choice").forEach((b) => b.classList.toggle("active", b === btn));
  document.querySelectorAll(".eval-choice").forEach((b) => (b.disabled = true));
  api.post(`/api/sessions/${play.id}/eval`, { level: f.level }).catch(() => {});
  sfx.good();
  setTimeout(() => {
    $("eval-box").classList.add("hidden");
    $("eval-thanks").textContent = `${f.emoji} Merci ! 💜`;
    $("eval-thanks").classList.remove("hidden");
    $("end-back-btn").classList.remove("hidden");
  }, 500);
}

// ---------------------------------------------------------------------------
// Branchements
// ---------------------------------------------------------------------------
export function initGame() {
  $("speak-btn").addEventListener("click", () => sayWord(false));
  $("speak-slow-btn").addEventListener("click", () => sayWord(true));
  $("validate-btn").addEventListener("click", validate);
  window.addEventListener("resize", layoutSize);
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
  $("results-quit-btn").addEventListener("click", exitPlay);
  $("end-back-btn").addEventListener("click", exitPlay);
}
