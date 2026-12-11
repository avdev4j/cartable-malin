/* Moteur des jeux d'arcade de La Récré : La Route… (une voiture choisit sa route) et La Fusée… (une fusée change des rochers en planètes).
   Le jeu attend toujours l'enfant : les réponses arrivent puis s'arrêtent, rien ne passe avant qu'il ait choisi.
   Pas de score, de vie ni de chrono. Une mauvaise réponse se grise, simplement, et l'enfant en choisit une autre.
   Commandes : toucher une réponse ; ou ◀ ▶ puis le gros bouton ; ou les flèches du clavier puis Entrée.
   ctx.calm : rien ne bouge (pas de route qui défile, pas de rocher qui flotte). */

/* Textes du moteur en anglais (à ajouter à l'export en de chaque appli). */
export const EN = {
  "Mes cartes postales": "My postcards",
  "Pas encore de carte postale. Fais ton premier voyage !": "No postcards yet. Go on your first trip!",
  "Ma galaxie": "My galaxy",
  "Ta galaxie attend sa première planète.": "Your galaxy is waiting for its first planet.",
  "Mot {i} sur {n}": "Word {i} of {n}",
  "Calcul {i} sur {n}": "Sum {i} of {n}",
  "Choisis la bonne route : touche-la, ou tourne avec ◀ ▶.": "Pick the right road: touch it, or steer with ◀ ▶.",
  "Vise le bon rocher : touche-le, ou bouge avec ◀ ▶.": "Aim at the right rock: touch it, or move with ◀ ▶.",
  "À gauche": "Left",
  "À droite": "Right",
  "🏁 Foncer": "🏁 Go",
  "✨ Lancer": "✨ Launch",
  "⏭ Passer": "⏭ Skip",
  "➡ Suivant": "➡ Next",
  "La route": "The road",
  "Le ciel": "The sky",
  "Route {text}": "Road {text}",
  "Rocher {text}": "Rock {text}",
  "Bonne route !": "Right road!",
  "Une planète de plus !": "One more planet!",
  "Pas cette route. Essaie une autre.": "Not this road. Try another one.",
  "Pas ce rocher. Essaie un autre.": "Not this rock. Try another one.",
  "C'était : {answer}": "It was: {answer}",
  "Arrivée : {place} !": "You've arrived: {place}!",
  "Ta galaxie a grandi.": "Your galaxy has grown.",
  "1 planète de plus aujourd'hui.": "1 more planet today.",
  "{n} planètes de plus aujourd'hui.": "{n} more planets today.",
  "🔁 Rejouer": "🔁 Play again",
  "⬅ Retour à La Récré": "⬅ Back to Playtime",
  "la plage": "the beach",
  "la montagne": "the mountains",
  "la forêt": "the forest",
  "le château": "the castle",
  "la fête foraine": "the funfair",
  "le volcan": "the volcano",
  "l'île": "the island",
  "la ferme": "the farm",
  "la ville": "the city",
  "le lac": "the lake",
};

const PLACES = [["🏖️", "la plage"], ["⛰️", "la montagne"], ["🌲", "la forêt"], ["🏰", "le château"], ["🎡", "la fête foraine"],
  ["🌋", "le volcan"], ["🏝️", "l'île"], ["🚜", "la ferme"], ["🏙️", "la ville"], ["🛶", "le lac"]];
const KEEP_CARDS = 30;
const KEEP_PLANETS = 60;
const PLANETS = ["🪐", "🌍", "🌕", "🌎", "🌑", "🌏", "🌖", "☄️"];

// Dessins faits pour le jeu (vus de dessus).
const CAR = `<svg viewBox="0 0 60 90" width="60" height="90" aria-hidden="true" focusable="false">
<rect x="2" y="16" width="9" height="17" rx="3" fill="#2d3047"/><rect x="49" y="16" width="9" height="17" rx="3" fill="#2d3047"/>
<rect x="2" y="58" width="9" height="17" rx="3" fill="#2d3047"/><rect x="49" y="58" width="9" height="17" rx="3" fill="#2d3047"/>
<rect x="8" y="6" width="44" height="78" rx="16" fill="#ff6b4a" stroke="#c4402a" stroke-width="2"/>
<rect x="14" y="22" width="32" height="17" rx="6" fill="#bfe9ff"/><rect x="14" y="58" width="32" height="13" rx="5" fill="#bfe9ff"/>
<rect x="27" y="40" width="6" height="18" rx="2" fill="#ffd32a"/>
<circle cx="18" cy="10" r="3.5" fill="#fff6a8"/><circle cx="42" cy="10" r="3.5" fill="#fff6a8"/></svg>`;
const ROCKET = `<svg viewBox="0 0 60 90" width="60" height="90" aria-hidden="true" focusable="false">
<path class="fusee-flame" d="M21 64 L30 88 L39 64Z" fill="#ffb03b"/>
<path d="M16 46 L4 70 L17 64Z M44 46 L56 70 L43 64Z" fill="#ff6b4a"/>
<path d="M30 3 C45 17 47 40 44 64 L16 64 C13 40 15 17 30 3Z" fill="#f4f6ff" stroke="#6c5ce7" stroke-width="3"/>
<circle cx="30" cy="32" r="8" fill="#7fd3ff" stroke="#6c5ce7" stroke-width="3"/></svg>`;

const THEMES = {
  course: {
    vehicle: CAR, field: "La route", target: "Route {text}", go: "🏁 Foncer",
    instr: "Choisis la bonne route : touche-la, ou tourne avec ◀ ▶.",
    right: "Bonne route !", wrong: "Pas cette route. Essaie une autre.",
  },
  fusee: {
    vehicle: ROCKET, field: "Le ciel", target: "Rocher {text}", go: "✨ Lancer",
    instr: "Vise le bon rocher : touche-le, ou bouge avec ◀ ▶.",
    right: "Une planète de plus !", wrong: "Pas ce rocher. Essaie un autre.",
  },
};

/**
 * Lance un jeu d'arcade.
 * theme : « course » ou « fusee ». prepare(box) : renvoie les objets d'une partie (voir sources.js) ;
 * elle peut d'abord dessiner un choix dans box (les calculs à faire).
 */
export async function runArcade(ctx, { theme, prepare }) {
  const { el, t, root } = ctx;
  const th = THEMES[theme];
  let alive = true;
  let timer = null;
  let keyHandler = null;
  const wait = (ms, fn) => { clearTimeout(timer); timer = setTimeout(() => { if (alive) fn(); }, ms); };

  const keepBox = el("section", { className: "card arcade-keep arcade-keep-" + theme });
  const stage = el("div", { className: "arcade-stage" });
  root.replaceChildren(keepBox, stage);

  // Ce que l'enfant garde d'une partie à l'autre : des cartes postales (la route), des planètes (la fusée).
  const cards = () => (Array.isArray(ctx.progress.cards) ? ctx.progress.cards : []);
  const planets = () => (Array.isArray(ctx.progress.planets) ? ctx.progress.planets : []);
  const drawKeep = (fresh = 0) => {
    const grow = (i, len) => (i >= len - fresh && !ctx.calm ? " grow" : "");
    if (theme === "course") {
      const list = cards();
      keepBox.setAttribute("aria-label", t("Mes cartes postales"));
      keepBox.replaceChildren(el("h2", { textContent: "📮 " + t("Mes cartes postales") }),
        list.length
          ? el("ul", { className: "arcade-cards" }, ...list.map((c, i) => {
              const p = PLACES[c.p % PLACES.length];
              return el("li", { className: "arcade-card" + grow(i, list.length) },
                el("span", { className: "arcade-card-pic", "aria-hidden": "true", textContent: p[0] }),
                el("span", { className: "arcade-card-name", textContent: t(p[1]) }));
            }))
          : el("p", { className: "hint", textContent: t("Pas encore de carte postale. Fais ton premier voyage !") }));
    } else {
      const list = planets();
      keepBox.setAttribute("aria-label", t("Ma galaxie"));
      keepBox.replaceChildren(el("h2", { textContent: "🌌 " + t("Ma galaxie") }),
        list.length
          ? el("ul", { className: "arcade-planets" }, ...list.map((s, i) => el("li", { className: "arcade-planet" + grow(i, list.length) },
              el("span", { className: "arcade-planet-pic", "aria-hidden": "true", textContent: PLANETS[(s.p || 0) % PLANETS.length] }),
              el("span", { className: "arcade-planet-name", textContent: s.w }))))
          : el("p", { className: "hint", textContent: t("Ta galaxie attend sa première planète.") }));
    }
  };
  drawKeep();

  let items = [];
  let index = 0;
  let found = 0;

  const round = async () => {
    keyHandler = null;
    stage.replaceChildren();
    let list = [];
    try { list = await prepare(stage); } catch (err) { console.error(err); }
    if (!alive) return;
    items = list;
    index = 0;
    found = 0;
    if (!items.length) {
      stage.replaceChildren(el("p", { className: "card empty", textContent: t("Pas de mot pour l'instant.") }));
      return;
    }
    playItem();
  };

  const playItem = () => {
    const item = items[index];
    let step = 0;
    let lane = 1;
    let busy = false;
    let solved = false;
    let message = "";
    let kind = "";
    let wrong = new Set();
    let arrive = true;

    const field = el("div", { className: `arcade-field arcade-${theme}` + (ctx.calm ? " calm" : ""), role: "group", "aria-label": t(th.field) });
    const msg = el("p", { className: "feedback arcade-msg", role: "status" });
    const promptBox = el("div", { className: "arcade-prompt" });
    const actions = el("div", { className: "arcade-actions" });

    const choices = () => item.steps[step].choices;
    const answer = () => choices().find((c) => c.ok);

    const label = (c) => {
      if (c.tile) return el("span", { className: c.tile + " arcade-tile", textContent: c.text });
      if (c.letters) return el("span", { className: "arcade-wordchoice" }, ...c.letters.map((l) => el("span", { className: "arcade-wl" + (l.silent ? " silent" : "") + (l.mirror ? " " + l.mirror : ""), textContent: l.ch })));
      return el("span", { className: "arcade-num", textContent: c.text });
    };

    const draw = () => {
      if (!alive) return;
      const list = choices();
      lane = Math.min(lane, list.length - 1);
      promptBox.replaceChildren(
        el("button", { type: "button", className: "btn btn-listen arcade-listen", "aria-label": item.listenLabel, textContent: "🔊", onclick: () => item.listen() }),
        item.steps[step].prompt(solved));
      const targets = el("div", { className: "arcade-targets" + (arrive && !ctx.calm ? " arrive" : ""), style: `--n:${list.length}` },
        ...list.map((c, i) => el("button", {
          type: "button",
          className: "arcade-target" + (wrong.has(i) ? " wrong" : "") + (solved && c.ok ? " right" : ""),
          disabled: busy || solved || wrong.has(i),
          "aria-label": t(th.target, { text: c.aria || c.text }),
          "data-lane": i,
          onclick: () => choose(i),
          onfocus: () => { if (lane !== i && !busy) { lane = i; moveVehicle(); } },
        }, label(c))));
      arrive = false;
      const vehicle = el("div", { className: "arcade-vehicle", style: `--lane:${lane}; --n:${list.length}` });
      vehicle.innerHTML = th.vehicle; // dessin fixe écrit plus haut, aucun texte venu de l'extérieur
      field.replaceChildren(el("div", { className: "arcade-bg", "aria-hidden": "true" }), targets, vehicle);
      msg.textContent = message;
      msg.className = "feedback arcade-msg " + kind;
      const pace = ctx.settings.pace === "manual" || index + 1 >= items.length;
      actions.replaceChildren(...(solved && step + 1 >= item.steps.length
        ? [pace ? el("button", { type: "button", className: "btn btn-big btn-go arcade-next", textContent: t("➡ Suivant"), onclick: next }) : null]
        : [
            el("div", { className: "arcade-pad" },
              el("button", { type: "button", className: "btn btn-big btn-secondary arcade-left", "aria-label": t("À gauche"), textContent: "◀", disabled: busy || solved, onclick: () => steer(-1) }),
              el("button", { type: "button", className: "btn btn-big btn-validate arcade-go", textContent: t(th.go), disabled: busy || solved || wrong.has(lane), onclick: () => choose(lane) }),
              el("button", { type: "button", className: "btn btn-big btn-secondary arcade-right", "aria-label": t("À droite"), textContent: "▶", disabled: busy || solved, onclick: () => steer(1) })),
            el("button", { type: "button", className: "btn btn-ghost arcade-skip", textContent: t("⏭ Passer"), disabled: busy || solved, onclick: skip }),
          ]).filter(Boolean));
    };

    const moveVehicle = () => {
      const v = field.querySelector(".arcade-vehicle");
      if (v) v.style.setProperty("--lane", lane);
      const go = actions.querySelector(".arcade-go");
      if (go) go.disabled = busy || solved || wrong.has(lane);
    };
    function steer(d) {
      if (busy || solved) return;
      lane = Math.max(0, Math.min(choices().length - 1, lane + d));
      moveVehicle();
    }

    function choose(i) {
      if (busy || solved || wrong.has(i)) return;
      lane = i;
      moveVehicle();
      busy = true;
      const c = choices()[i];
      // Le temps de voir la voiture tourner ou la fusée se placer.
      const delay = ctx.calm ? 0 : 380;
      if (theme === "fusee" && !ctx.calm) field.classList.add("firing");
      wait(delay, () => {
        field.classList.remove("firing");
        busy = false;
        if (c.ok) return right();
        wrong.add(i);
        message = t(th.wrong);
        kind = "";
        draw();
        const free = field.querySelector(".arcade-target:not(:disabled)");
        if (free && document.activeElement && document.activeElement.classList.contains("arcade-target")) free.focus();
      });
    }

    function right() {
      solved = true;
      ctx.sfx.good();
      const last = step + 1 >= item.steps.length;
      message = last ? t(th.right) : "";
      kind = "good";
      if (!ctx.calm) field.classList.add("pass");
      draw();
      if (!last) {
        // Lettre suivante du mot : les routes repartent toutes seules.
        return wait(ctx.calm ? 500 : 750, () => { field.classList.remove("pass"); step++; solved = false; wrong = new Set(); message = ""; arrive = true; draw(); });
      }
      found++;
      if (theme === "fusee") {
        const list = planets().concat([{ w: item.label, p: Math.floor(Math.random() * PLANETS.length) }]).slice(-KEEP_PLANETS);
        ctx.save({ ...ctx.progress, planets: list }, { items: 1 });
        drawKeep(1);
      } else {
        ctx.save({ ...ctx.progress }, { items: 1 });
      }
      if (item.word) item.listen();
      if (ctx.settings.pace !== "manual" && index + 1 < items.length) wait(1700, next);
    }

    function skip() {
      if (busy || solved) return;
      // On montre la fin du mot (ou le résultat) et on passe, sans rien compter.
      const rest = item.steps.slice(step).map((s) => s.choices.find((c) => c.ok).text).join("");
      step = item.steps.length - 1;
      solved = true;
      message = t("C'était : {answer}", { answer: item.word ? item.label : rest });
      kind = "";
      draw();
      item.listen();
      if (ctx.settings.pace !== "manual" && index + 1 < items.length) wait(2500, next);
    }

    function next() {
      clearTimeout(timer);
      index++;
      if (index >= items.length) return finish();
      playItem();
    }

    keyHandler = (e) => {
      if (!alive || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
        e.preventDefault();
        steer(e.key === "ArrowLeft" ? -1 : 1);
        const b = field.querySelector(`.arcade-target[data-lane="${lane}"]`);
        if (b && !b.disabled) b.focus();
      }
    };

    stage.replaceChildren(
      el("p", { className: "arcade-count hint", textContent: t(item.word ? "Mot {i} sur {n}" : "Calcul {i} sur {n}", { i: index + 1, n: items.length }) }),
      el("p", { className: "arcade-instr", textContent: t(th.instr) }),
      promptBox, field, msg, actions);
    draw();
    if (item.autoSay) item.listen();
  };

  const finish = () => {
    if (!alive) return;
    keyHandler = null;
    ctx.sfx.end();
    let title;
    let more = null;
    if (theme === "course") {
      const p = Math.floor(Math.random() * PLACES.length);
      ctx.save({ ...ctx.progress, cards: cards().concat([{ p }]).slice(-KEEP_CARDS) });
      drawKeep(1);
      title = `${PLACES[p][0]} ` + t("Arrivée : {place} !", { place: t(PLACES[p][1]) });
    } else {
      drawKeep(found);
      title = "🌌 " + t("Ta galaxie a grandi.");
      if (found) more = found === 1 ? t("1 planète de plus aujourd'hui.") : t("{n} planètes de plus aujourd'hui.", { n: found });
    }
    stage.replaceChildren(el("div", { className: "card arcade-end" },
      el("p", { className: "arcade-end-title", textContent: title }),
      more ? el("p", { className: "hint", textContent: more }) : null,
      el("div", { className: "arcade-actions" },
        el("button", { type: "button", className: "btn btn-big btn-go", textContent: t("🔁 Rejouer"), onclick: () => { drawKeep(); round(); } }),
        el("button", { type: "button", className: "btn btn-big btn-ghost", textContent: t("⬅ Retour à La Récré"), onclick: () => ctx.exit() }))));
    if (ctx.settings.read_aloud) ctx.say(title.replace(/^\S+\s/, ""));
  };

  const onKey = (e) => { if (keyHandler) keyHandler(e); };
  document.addEventListener("keydown", onKey);
  await round();
  return () => { alive = false; clearTimeout(timer); document.removeEventListener("keydown", onKey); };
}
