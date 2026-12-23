/* Activités de tables de multiplication : faire les groupes, écrire le résultat. */
import { sfx, speech } from "../audio.js";
import { getLang, t } from "../i18n.js";
import { $, displayText, el } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { nextWord, renderProgress } from "./round.js";
import { calm, listName, play, round, run, setRound } from "./state.js";

// --- Tables : écrire le résultat (pavé de chiffres) ou construire des groupes ---
function beginMultRound(word, extra) {
  setRound({ word, choice: true, multPlay: true, attempts: 0, hints: 0, firstAnswer: null, done: false, chars: displayText(word.text), fixedUpTo: 0, slots: [], ...extra });
  renderProgress();
  $("list-name").textContent = listName(run.list);
  $("prompt").textContent = word.asked;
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

export function startTypeRound(word) {
  beginMultRound(word, { typed: true, entry: "" });
  renderTyped();
  setTimeout(sayFirst, 350);
}

export function renderTyped() {
  const r = round;
  const key = (label, aria, onclick, cls = "") => el("button", { type: "button", className: "num-key " + cls, "aria-label": aria, disabled: r.done, onclick }, label);
  $("mult-play").replaceChildren(
    el("div", { className: "num-entry" + (r.wrong ? " wrong" : "") + (r.done && r.success ? " right" : ""), role: "status", "aria-label": r.entry ? t("Ta réponse : {r}", { r: r.entry }) : t("Pas encore de réponse") },
      r.entry || el("span", { className: "num-placeholder", "aria-hidden": "true", textContent: "?" })),
    // Calcul fini : le pavé s'en va, pour que « Calcul suivant » soit à l'écran.
    ...(r.done ? [] : [el("div", { className: "num-pad" },
      ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => key(d, d, () => typeDigit(d))),
      key("⌫", t("Effacer le dernier chiffre"), typeBack, "num-back"),
      key("0", "0", () => typeDigit("0")),
      key("✔", t("Valider"), checkTyped, "num-ok"))]),
  );
}
export function typeDigit(d) {
  if (!round || !round.typed || round.done || round.entry.length >= 3) return;
  if (round.entry === "0") round.entry = "";
  round.entry += d;
  round.wrong = false;
  sfx.drop();
  renderTyped();
}
export function typeBack() {
  if (!round || !round.typed || round.done || !round.entry) return;
  round.entry = round.entry.slice(0, -1);
  round.wrong = false;
  renderTyped();
}
export function checkTyped() {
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
    $("prompt").textContent = round.word.solved;
    renderTyped();
    setFeedback(cheer(), "good");
    sfx.good();
    celebrate(24);
    speech.say(multDone(round.word));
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
/** « 4 fois 3 », « 12 moins 5 » : le calcul lu à voix haute, en entier. */
const sumSay = (w) => (w.op === "+" ? t("{a} plus {b}", { a: w.a, b: w.b }) : w.op === "-" ? t("{a} moins {b}", { a: w.a, b: w.b }) : t("{a} fois {b}", { a: w.a, b: w.b }));
/** La question lue à voix haute ; pour une table à trou, sans donner le nombre qui manque. */
export const multSay = (w) => (w.hole ? t("{a} fois combien, ça fait {n} ?", { a: w.a, n: w.total }) : sumSay(w));
/** Le calcul lu avec son résultat : « 7 fois 8, 56 ». */
export const multDone = (w) => `${sumSay(w)}, ${w.total}`;

/** Additions et soustractions « Avec aide » : chaque nombre en dizaines (barres) et unités (points). Une petite soustraction barre ce qu'on enlève. */
export function numbersPicture(w) {
  const units = (n, cls = "", crossed = 0) => Array.from({ length: n }, (_, i) => el("span", { className: "nb-dot " + cls + (i >= n - crossed ? " off" : "") }));
  const number = (n, cls) => el("span", { className: "nb-num" },
    ...Array.from({ length: Math.floor(n / 10) }, () => el("span", { className: "nb-bar " + cls })), el("span", { className: "nb-units" }, ...units(n % 10, cls)));
  const cross = w.op === "-" && w.a <= 20;
  return el("div", { className: "nb-picture", role: "img", "aria-label": cross ? t("{a} points, {b} barrés", { a: w.a, b: w.b }) : w.prompt },
    ...(cross ? [el("span", { className: "nb-units wide" }, ...units(w.a, "", w.b))]
      : [number(w.a, ""), el("span", { className: "nb-sign", "aria-hidden": "true", textContent: w.op === "+" ? "+" : "−" }), number(w.b, "second")]));
}
const MAX_ITEMS = 15;

export function startBuildRound(word) {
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
export function groupsPicture(word) {
  const th = GROUP_THEMES[Math.floor(Math.random() * GROUP_THEMES.length)];
  const [groups, per] = play.mult_order === "items" ? [word.b, word.a] : [word.a, word.b];
  return el("div", { className: "groups-done groups-picture", role: "img", "aria-label": word.hole ? word.asked : gt().picture(groups, per, th) },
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

export function renderBuild() {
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
  $("prompt").textContent = r.word.solved;
  renderBuild();
  setFeedback(`${cheer()} ${gt().allDone(th)}`, "good");
  sfx.good();
  celebrate(30);
  speech.say(`${r.summary} ${multSay(r.word)}, ${r.word.text}.`);
  nextWord(4200);
}

export function skipMultRound() {
  const r = round;
  run.results.push({ word: r.word, success: false, skipped: true, attempts: Math.max(1, r.attempts), hints: 0, firstAnswer: r.firstAnswer });
  $("skip-btn").disabled = true;
  $("prompt").textContent = r.word.solved;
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
  speech.say(multDone(r.word));
  nextWord(r.build ? 4200 : 2600);
}
