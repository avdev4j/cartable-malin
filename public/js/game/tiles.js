/* Tiles: dragging them, tapping them, placing them with the keyboard; size, light bulb and first demo. */
import { sfx } from "../audio.js";
import { t } from "../i18n.js";
import { $, el, mirrorClass } from "../util.js";
import { readFeedback, setFeedback } from "./feedback.js";
import { choiceLetters, gphOn } from "./letters.js";
import { orderLayoutSize } from "./order.js";
import { renderRound } from "./spell.js";
import { play, round, SLOT_KINDS, wordLang } from "./state.js";
import { sylLayoutSize } from "./syllables.js";
import { clearWrite, hintWrite } from "./write.js";

/** First time a child plays with tiles: a hand shows the gesture (tap or drag a letter into a slot).
 *  Only once per child and per device; never in calm mode; with no movement if the device asks for less animation. */
const demoKey = () => `cm-demo-${(play && play.child && play.child.id) || "guide"}`;
export function showDemo() {
  if (!play || !round || round.choice || round.done || play.settings.calm || !SLOT_KINDS.includes(play.kind)) return;
  if (!$("model-wrap").classList.contains("hidden") || !$("screen-game").classList.contains("active")) return;
  try { if (localStorage.getItem(demoKey())) return; localStorage.setItem(demoKey(), "1"); } catch (_) { return; }
  const tile = $("tray").querySelector(".tile");
  const slot = [...$("slots").querySelectorAll(".slot")].find((x) => !x.querySelector(".tile"));
  if (!tile || !slot) return;
  const demoText = round.isOrder ? t("Touche un mot, ou fais-le glisser dans une case.") : round.isSyl ? t("Touche une syllabe, ou fais-la glisser dans une case.") : t("Touche une lettre, ou fais-la glisser dans une case.");
  setFeedback(demoText);
  const a = tile.getBoundingClientRect(), b = slot.getBoundingClientRect();
  const hand = el("div", { className: "demo-hand", "aria-hidden": "true", textContent: "👆" });
  hand.style.left = `${a.left + a.width / 2}px`;
  hand.style.top = `${a.top + a.height / 2}px`;
  document.body.append(hand);
  const stop = (e) => {
    hand.remove();
    document.removeEventListener("pointerdown", stop, true);
    document.removeEventListener("keydown", stop, true);
    // The text goes away once the finger is lifted: any earlier, the page moves up and the tapped button is no longer under it.
    const clear = () => setTimeout(() => { if ($("feedback").textContent === demoText) setFeedback(""); }, 50);
    if (e && e.type === "pointerdown") ["pointerup", "pointercancel"].forEach((ev) => document.addEventListener(ev, clear, { capture: true, once: true }));
    else clear();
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

// --- Light bulb ("with help" level): places the next right letter ----------
/**
 * Light bulb: a first hint right away, then each new hint requires the child to have placed
 * at least one letter themselves since the last one (to avoid doing everything with the light bulb).
 */
export function setHintReady(ready) {
  if (!round) return;
  round.hintReady = ready;
  const b = $("hint-btn");
  b.classList.toggle("waiting", !ready);
  b.setAttribute("aria-label", ready ? (round.write ? t("Indice : écrire la lettre suivante") : round.isOrder ? t("Indice : placer le mot suivant") : round.isSyl ? t("Indice : placer la syllabe suivante") : t("Indice : placer la lettre suivante")) : t("Indice : essaie d'abord, puis valide"));
}

export function giveHint() {
  if (!round || round.done) return;
  if (!round.hintReady) {
    const msg = round.write ? t("Écris d'abord une lettre toi-même. Ensuite, l'ampoule pourra t'aider 💡") : round.isOrder ? t("Pose d'abord un mot toi-même. Ensuite, l'ampoule pourra t'aider 💡") : round.isSyl ? t("Pose d'abord une syllabe toi-même. Ensuite, l'ampoule pourra t'aider 💡") : t("Pose d'abord une lettre toi-même. Ensuite, l'ampoule pourra t'aider 💡");
    setFeedback(msg, "");
    readFeedback(msg, round.isSyl || round.isOrder || round.write ? null : "hint_wait");
    return;
  }
  if (round.write) return hintWrite();
  const i = round.slots.findIndex((s, k) => !round.locked[k] && !isRight(k));
  if (i < 0) return;
  const s = round.slots[i];
  const good = (t) => !t.decoy && t.ch === s.expected && t.silent === s.silent;
  // A letter that fits and is not already well placed elsewhere.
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
export function isRight(k) {
  const t = round.tiles.find((x) => x.id === round.placement[k]);
  const s = round.slots[k];
  return !!t && t.ch === s.expected && t.silent === s.silent;
}

/** Size of the tiles, adapted to the screen and the number of letters. */
export function layoutSize() {
  if (!round) return;
  if (round.isSyl) return sylLayoutSize();
  if (round.isOrder) return orderLayoutSize();
  const avail = Math.min(window.innerWidth, 980) - 40;
  const longest = Math.max(...round.word.text.split(" ").map((w) => Array.from(w).length));
  const perRow = Math.max(longest, 5);
  const gap = play && play.settings.spacing ? 16 : 8;
  const size = Math.floor((avail - (perRow - 1) * gap) / perRow);
  const scale = { large: 1.15, xlarge: 1.3 }[play && play.settings.size] || 1;
  // Bigger if the settings ask for it, but without going past the width of the screen.
  const fit = Math.floor((avail - (longest - 1) * gap) / Math.max(longest, 1));
  const wanted = Math.max(48, Math.min(84, size)) * scale;
  document.documentElement.style.setProperty("--tile-size", Math.round(Math.max(44, Math.min(wanted, fit, 110))) + "px");
}

export function tileEl(tile, slotIndex) {
  const el = document.createElement("div");
  if (tile.word) {
    // A word of the sentence: a single tile, with the child's reading aids (syllables, b d p q, sound blocks).
    el.className = "tile word-tile";
    el.style.setProperty("--len", Array.from(tile.ch).length);
    el.append(...choiceLetters(tile.ch, wordLang(round.word), Array.from(tile.ch)));
  } else if (tile.syl) {
    // Syllable: a single tile, each letter keeps its aids (greyed if silent, b d p q in colour).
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
  el.setAttribute("aria-label", (tile.word ? t("Mot {ch}", { ch: tile.ch }) : tile.syl ? (tile.gph ? t("Son {ch}", { ch: tile.ch }) : t("Syllabe {ch}", { ch: tile.ch })) + (tile.silent.includes("1") ? t(" (avec une lettre muette)") : "") : t("Lettre {ch}", { ch: tile.ch }) + (tile.silent ? t(" (muette)") : ""))
    + (slotIndex != null ? t(", case {n}", { n: slotIndex + 1 }) : "") + (locked && !round.given.has(slotIndex) ? t(", bien placée") : ""));
  if (locked) {
    el.classList.add("locked");
    el.setAttribute("aria-disabled", "true");
  } else {
    // With the keyboard (Tab then Enter or Space) and with a screen reader, the tile works like a button.
    el.tabIndex = 0;
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("keydown", onTileKey);
    el.addEventListener("click", onTileClick);
  }
  return el;
}

/** Enter or Space on a tile: like a tap, then the focus stays somewhere useful. */
function onTileKey(e) {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  e.stopPropagation();
  keyTap(Number(e.currentTarget.dataset.tile));
}

/** Click without a pointer (screen reader, switch access): a tap has already been handled by pointerup. */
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
    // Letter placed: we stay in the available letters, at the same position; if none are left, we go to Check.
    const left = $("tray").querySelectorAll(".tile");
    next = left[Math.min(trayIndex, left.length - 1)] || ($("validate-btn").disabled ? null : $("validate-btn"));
  } else {
    next = $("tray").querySelector(`[data-tile="${tileId}"]`);
  }
  next?.focus({ preventScroll: true });
}

// --- Moving tiles -------------------------------------------------
function slotOfTile(tileId) {
  const i = round.placement.indexOf(tileId);
  return i === -1 ? null : i;
}

/** Puts the tile in the slot (null = back to the tray). Swaps if the slot is taken. */
export function moveTile(tileId, targetSlot) {
  const from = slotOfTile(tileId);
  if (targetSlot != null && round.locked[targetSlot]) return;
  if (from === targetSlot) return;
  if (targetSlot == null) {
    round.placement[from] = null;
  } else {
    const occupant = round.placement[targetSlot];
    round.placement[targetSlot] = tileId;
    if (from != null) round.placement[from] = occupant; // swap (or empty if the slot is free)
  }
  clearMarks();
  sfx.drop();
  renderRound();
  // A letter placed by the child in a slot: the light bulb can help again.
  if (targetSlot != null) setHintReady(true);
}

function clearMarks() {
  if (play.mode === "immediate") setFeedback("");
  document.querySelectorAll(".slot.wrong").forEach((s) => s.classList.remove("wrong"));
}

/** Simple tap: tray -> first free slot; slot -> tray. */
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

/** Puts all the placed letters (not locked) back in the tray. */
export function clearAll() {
  if (!round || round.done) return;
  if (round.write) return clearWrite();
  if (round.choice) return;
  let moved = false;
  round.placement.forEach((tid, i) => { if (tid != null && !round.locked[i]) { round.placement[i] = null; moved = true; } });
  if (!moved) return;
  clearMarks();
  sfx.drop();
  renderRound();
}
