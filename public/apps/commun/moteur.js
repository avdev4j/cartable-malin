/* Moteur des jeux d'action de La Récré (La Route… et La Fusée…), dessinés dans un canvas et animés en continu.
   Le moteur s'occupe de tout ce qui est commun : la partie (mots ou calculs), les commandes (clavier, doigt,
   boutons, inclinaison du téléphone), la pause, la vitesse choisie par l'enfant, les particules, et ce que l'enfant
   garde d'une partie à l'autre. Chaque jeu (course.js, fusee.js) ne fait que son décor et sa façon de choisir.

   Règles : on ne perd jamais. Une mauvaise réponse s'éloigne ou rebondit et la question revient.
   Pas de score, pas de vie, pas de chrono. Le mode calme ralentit tout et coupe les secousses et les particules. */

/* Textes du moteur en anglais (à ajouter à l'export en de chaque appli). */
export const EN = {
  "Mes cartes postales": "My postcards",
  "Pas encore de carte postale. Fais ton premier voyage !": "No postcards yet. Go on your first trip!",
  "Ma galaxie": "My galaxy",
  "Ta galaxie attend sa première planète.": "Your galaxy is waiting for its first planet.",
  "Mot {i} sur {n}": "Word {i} of {n}",
  "Calcul {i} sur {n}": "Sum {i} of {n}",
  "▶ C'est parti !": "▶ Let's go!",
  "⏸ Pause": "⏸ Pause",
  "▶ Reprendre": "▶ Resume",
  "C'est la pause.": "Paused.",
  "Vitesse": "Speed",
  "🐢 Tranquille": "🐢 Easy",
  "🐇 Normal": "🐇 Normal",
  "🚀 Rapide": "🚀 Fast",
  "📱 Pencher": "📱 Tilt",
  "⏭ Passer": "⏭ Skip",
  "➡ Suivant": "➡ Next",
  "◀ À gauche": "◀ Left",
  "À droite ▶": "Right ▶",
  "🔥 Tirer": "🔥 Fire",
  "Réponses": "Answers",
  "Réponse {text}": "Answer {text}",
  "La route": "The road",
  "L'espace": "Space",
  "Passe sous le bon portique. Tourne avec les flèches, ton doigt ou les boutons.": "Drive under the right gate. Steer with the arrows, your finger or the buttons.",
  "Vise le bon rocher et tire. Bouge avec les flèches ou ton doigt, tire avec Espace ou 🔥.": "Aim at the right rock and fire. Move with the arrows or your finger, fire with Space or 🔥.",
  "Bonne route !": "Right road!",
  "Une planète de plus !": "One more planet!",
  "Pas ce portique. Il revient plus loin.": "Not that gate. It comes back further on.",
  "Pas ce rocher. Vise un autre.": "Not that rock. Aim at another one.",
  "C'était : {answer}": "It was: {answer}",
  "Arrivée : {place} !": "You've arrived: {place}!",
  "Ta galaxie a grandi.": "Your galaxy has grown.",
  "1 planète de plus aujourd'hui.": "1 more planet today.",
  "{n} planètes de plus aujourd'hui.": "{n} more planets today.",
  "🔁 Rejouer": "🔁 Play again",
  "⬅ Retour à La Récré": "⬅ Back to Playtime",
  "Pas de mot pour l'instant.": "No words right now.",
  "Pencher le téléphone n'est pas possible ici.": "Tilting isn't available here.",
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

export const PLACES = [["🏖️", "la plage"], ["⛰️", "la montagne"], ["🌲", "la forêt"], ["🏰", "le château"], ["🎡", "la fête foraine"],
  ["🌋", "le volcan"], ["🏝️", "l'île"], ["🚜", "la ferme"], ["🏙️", "la ville"], ["🛶", "le lac"]];
export const PLANETS = ["🪐", "🌍", "🌕", "🌎", "🌑", "🌏", "🌖", "☄️"];
const KEEP_CARDS = 30;
const KEEP_PLANETS = 60;
const SPEEDS = { slow: 0.55, normal: 0.8, fast: 1 };
const MIRROR_COLORS = { "mir-b": "#1e6fd9", "mir-d": "#d63031", "mir-p": "#1e9e55", "mir-q": "#e17000", "mir-m": "#8e44ad" };
const MIRROR = { b: "mir-b", d: "mir-d", p: "mir-p", q: "mir-q", m: "mir-m" };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Lance un jeu d'action.
 * theme : « course » ou « fusee ». prepare(box) : renvoie les objets d'une partie (voir sources.js) ; elle peut
 * d'abord dessiner un choix dans box (les calculs). needsStart : afficher « C'est parti ! » avant (les mots).
 * createGame(api) : le jeu lui-même, qui renvoie { update(dt), draw(g, w, h), onQuestion(), onRight(i), onWrong(i) },
 * et s'il le faut destroy(). api.canvas est le canvas du jeu : La Route glisse dessous son canvas 3D.
 */
export async function runAction(ctx, { theme, prepare, needsStart, createGame, instr, levelSize, levelName }) {
  const { el, t, root } = ctx;
  const calm = !!ctx.calm;
  let alive = true;
  let raf = 0;
  let timers = [];
  const later = (ms, fn) => { const id = setTimeout(() => { if (alive) fn(); }, ms); timers.push(id); return id; };

  // ---------- Ce que l'enfant garde ----------
  const cards = () => (Array.isArray(ctx.progress.cards) ? ctx.progress.cards : []);
  const planets = () => (Array.isArray(ctx.progress.planets) ? ctx.progress.planets : []);
  const keepsakes = (fresh = 0) => {
    const grow = (i, len) => (i >= len - fresh && !calm ? " grow" : "");
    if (theme === "course") {
      const list = cards();
      return el("section", { className: "action-keep", "aria-label": t("Mes cartes postales") },
        el("h2", { textContent: "📮 " + t("Mes cartes postales") }),
        list.length
          ? el("ul", { className: "arcade-cards" }, ...list.map((c, i) => {
              const p = PLACES[c.p % PLACES.length];
              return el("li", { className: "arcade-card" + grow(i, list.length) },
                el("span", { className: "arcade-card-pic", "aria-hidden": "true", textContent: p[0] }),
                el("span", { className: "arcade-card-name", textContent: t(p[1]) }));
            }))
          : el("p", { className: "hint", textContent: t("Pas encore de carte postale. Fais ton premier voyage !") }));
    }
    const list = planets();
    return el("section", { className: "action-keep action-keep-space", "aria-label": t("Ma galaxie") },
      el("h2", { textContent: "🌌 " + t("Ma galaxie") }),
      list.length
        ? el("ul", { className: "arcade-planets" }, ...list.map((s, i) => el("li", { className: "arcade-planet" + grow(i, list.length) },
            el("span", { className: "arcade-planet-pic", "aria-hidden": "true", textContent: PLANETS[(s.p || 0) % PLANETS.length] }),
            el("span", { className: "arcade-planet-name", textContent: s.w }))))
        : el("p", { className: "hint", textContent: t("Ta galaxie attend sa première planète.") }));
  };

  // ---------- L'écran ----------
  const count = el("p", { className: "action-count hint" });
  const promptBox = el("div", { className: "arcade-prompt action-prompt" });
  const canvas = el("canvas", { className: "action-canvas", tabindex: "0", role: "img", "aria-label": t(theme === "course" ? "La route" : "L'espace") });
  const banner = el("div", { className: "action-banner", "aria-hidden": "true" });
  const overlay = el("div", { className: "action-overlay" });
  const screen = el("div", { className: "action-screen" }, canvas, banner, overlay);
  const msg = el("p", { className: "feedback arcade-msg action-msg", role: "status" });
  const answers = el("div", { className: "action-answers", role: "group", "aria-label": t("Réponses") });

  const held = { left: false, right: false, up: false, down: false, fire: false };
  const holdButton = (cls, label, key, aria) => {
    const b = el("button", { type: "button", className: "btn btn-big btn-secondary " + cls, textContent: label, "aria-label": aria || null });
    const on = (e) => { e.preventDefault(); held[key] = true; if (key === "fire") input.shots++; };
    const off = () => { held[key] = false; };
    b.addEventListener("pointerdown", on);
    b.addEventListener("pointerup", off);
    b.addEventListener("pointerleave", off);
    b.addEventListener("pointercancel", off);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (key === "fire") input.shots++; else { held[key] = true; later(180, () => (held[key] = false)); } } });
    b.addEventListener("contextmenu", (e) => e.preventDefault());
    return b;
  };
  const pad = el("div", { className: "action-pad" },
    holdButton("action-left", "◀", "left", t("◀ À gauche").replace("◀ ", "")),
    theme === "fusee" ? holdButton("action-fire btn-go", t("🔥 Tirer"), "fire") : null,
    holdButton("action-right", "▶", "right", t("À droite ▶").replace(" ▶", "")));

  const settings = { speed: ["slow", "normal", "fast"].includes(ctx.progress.speed) ? ctx.progress.speed : "normal", tilt: false };
  if (calm && !ctx.progress.speed) settings.speed = "slow";
  const pauseBtn = el("button", { type: "button", className: "btn btn-secondary action-pause", textContent: t("⏸ Pause"), onclick: () => setPaused(!paused) });
  const speedBtns = Object.keys(SPEEDS).map((k) => el("button", {
    type: "button", className: "btn btn-small btn-ghost action-speed", "data-speed": k, "aria-pressed": String(settings.speed === k),
    textContent: t(k === "slow" ? "🐢 Tranquille" : k === "fast" ? "🚀 Rapide" : "🐇 Normal"),
    onclick: () => {
      settings.speed = k;
      speedBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.speed === k)));
      ctx.save({ ...ctx.progress, speed: k });
    },
  }));
  const canTilt = typeof window.DeviceOrientationEvent !== "undefined" && ("ontouchstart" in window);
  const tiltBtn = canTilt ? el("button", { type: "button", className: "btn btn-small btn-ghost action-tilt", "aria-pressed": "false", textContent: t("📱 Pencher"), onclick: () => toggleTilt() }) : null;
  const skipBtn = el("button", { type: "button", className: "btn btn-ghost action-skip", textContent: t("⏭ Passer"), onclick: () => skip() });
  const bar = el("div", { className: "action-bar" },
    pauseBtn,
    el("div", { className: "action-speeds", role: "group", "aria-label": t("Vitesse") }, ...speedBtns),
    tiltBtn, skipBtn);

  const play = el("div", { className: "action action-" + theme + (calm ? " calm" : "") },
    count, el("p", { className: "action-instr", textContent: t(instr) }), promptBox, screen, msg, pad, bar, answers);
  root.replaceChildren(play);

  // ---------- Commandes ----------
  const input = { steer: 0, vy: 0, shots: 0, pointer: null, tilt: 0 };
  let pointerStart = null;
  const toCanvas = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* rien */ }
    const p = toCanvas(e);
    input.pointer = p;
    pointerStart = { ...p, time: performance.now() };
  });
  canvas.addEventListener("pointermove", (e) => { if (input.pointer) input.pointer = toCanvas(e); });
  const pointerEnd = (e) => {
    if (pointerStart && input.pointer) {
      const quick = performance.now() - pointerStart.time < 260 && Math.hypot(input.pointer.x - pointerStart.x, input.pointer.y - pointerStart.y) < 14;
      if (quick) input.shots++;
    }
    input.pointer = null;
    pointerStart = null;
    if (e && e.pointerId !== undefined) { try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* rien */ } }
  };
  canvas.addEventListener("pointerup", pointerEnd);
  canvas.addEventListener("pointercancel", pointerEnd);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  const keys = new Set();
  const onKey = (e) => {
    if (!alive || e.altKey || e.ctrlKey || e.metaKey) return;
    const tag = e.target && e.target.tagName;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
    const k = e.key;
    const down = e.type === "keydown";
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(k)) {
      e.preventDefault();
      if (down) keys.add(k); else keys.delete(k);
    } else if ((k === " " || k === "Enter") && (e.target === canvas || e.target === document.body)) {
      e.preventDefault();
      if (down && !e.repeat) input.shots++;
      if (down) keys.add("fire"); else keys.delete("fire");
    } else if ((k === "p" || k === "P" || k === "Escape") && down && started) {
      setPaused(!paused);
    }
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);

  const onTilt = (e) => {
    if (!settings.tilt || e.gamma == null) return;
    // Téléphone tenu droit : gamma penche à gauche ou à droite. 25° suffisent pour tourner à fond.
    input.tilt = clamp(e.gamma / 25, -1, 1);
  };
  async function toggleTilt() {
    if (settings.tilt) { settings.tilt = false; input.tilt = 0; tiltBtn.setAttribute("aria-pressed", "false"); return; }
    try {
      if (typeof window.DeviceOrientationEvent.requestPermission === "function") {
        const r = await window.DeviceOrientationEvent.requestPermission();
        if (r !== "granted") throw new Error("refus");
      }
      settings.tilt = true;
      tiltBtn.setAttribute("aria-pressed", "true");
    } catch (_) {
      msg.textContent = t("Pencher le téléphone n'est pas possible ici.");
    }
  }
  window.addEventListener("deviceorientation", onTilt);

  const readInput = () => {
    const kx = (keys.has("ArrowRight") || held.right ? 1 : 0) - (keys.has("ArrowLeft") || held.left ? 1 : 0);
    const ky = (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0);
    input.steer = clamp(kx + (settings.tilt ? input.tilt : 0), -1, 1);
    input.vy = ky;
    input.firing = keys.has("fire") || held.fire;
  };

  // ---------- Effets ----------
  const parts = [];
  let shake = 0;
  const fx = {
    burst(x, y, colors, n = 24, power = 220) {
      if (calm) n = Math.min(6, n);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = power * (0.3 + Math.random() * 0.7);
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6 + Math.random() * 0.6, age: 0, size: 3 + Math.random() * 4, color: colors[i % colors.length] });
      }
    },
    shake(n) { if (!calm) shake = Math.max(shake, n); },
    get amount() { return shake; },
  };
  const updateParts = (dt) => {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 260 * dt; p.vx *= 0.98;
    }
    shake = Math.max(0, shake - dt * 30);
  };
  const drawParts = (g) => {
    for (const p of parts) {
      g.globalAlpha = 1 - p.age / p.life;
      g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  };

  // ---------- Texte des réponses dans le canvas (police, couleurs b/d/p/q et lettres muettes de l'enfant) ----------
  const sizeFactor = ctx.settings.size === "xlarge" ? 1.3 : ctx.settings.size === "large" ? 1.15 : 1;
  const font = () => (getComputedStyle(document.body).getPropertyValue("--font-letters") || "Andika, sans-serif").trim();
  const charsOf = (c) => {
    if (c.letters) return c.letters.map((l) => ({ ch: l.ch, silent: l.silent, mirror: l.mirror }));
    if (c.tile !== undefined) return [{ ch: c.text, silent: !!c.silent, mirror: MIRROR[c.text.toLocaleLowerCase("fr-FR")] || "" }];
    return Array.from(c.text).map((ch) => ({ ch, silent: false, mirror: "" }));
  };
  const textWidth = (g, c, size) => { g.font = `700 ${size}px ${font()}`; return g.measureText(charsOf(c).map((x) => x.ch).join("")).width; };
  const drawChoice = (g, c, x, y, size, { color = "#2d3047", dim = false } = {}) => {
    const chars = charsOf(c);
    g.font = `700 ${size}px ${font()}`;
    g.textBaseline = "middle";
    g.textAlign = "left";
    const spacing = ctx.settings.spacing ? size * 0.12 : 0;
    const widths = chars.map((x) => g.measureText(x.ch).width + spacing);
    let cx = x - widths.reduce((a, b) => a + b, 0) / 2;
    chars.forEach((l, i) => {
      g.fillStyle = dim ? "#9a9cab" : l.silent ? "#8a8d9e" : ctx.settings.mirror_colors && MIRROR_COLORS[l.mirror] ? MIRROR_COLORS[l.mirror] : color;
      g.fillText(l.ch, cx, y);
      if (l.silent && !dim) { g.fillRect(cx, y + size * 0.42, widths[i] - spacing, Math.max(2, size * 0.06)); }
      cx += widths[i];
    });
  };

  // ---------- La partie ----------
  let items = [];
  let index = 0;
  let step = 0;
  let solved = true;
  let wrong = new Set();
  let found = 0;
  let paused = false;
  let started = false;
  let waiting = true; // entre deux objets, ou avant de commencer : pas de nouvelle question
  let questionId = 0;
  let level = -1;

  const item = () => items[index];
  const choices = () => (item() && item().steps[step] ? item().steps[step].choices : []);
  const drawPrompt = () => {
    const it = item();
    if (!it) return;
    promptBox.replaceChildren(
      el("button", { type: "button", className: "btn btn-listen arcade-listen", "aria-label": it.listenLabel, textContent: "🔊", onclick: () => it.listen() }),
      it.steps[step].prompt(solved));
    count.textContent = t(it.word ? "Mot {i} sur {n}" : "Calcul {i} sur {n}", { i: index + 1, n: items.length });
    answers.replaceChildren(...choices().map((c, i) => el("button", {
      type: "button", className: "action-answer sr-only", "data-ok": c.ok ? "1" : "0",
      disabled: solved || wrong.has(i), textContent: c.text, "aria-label": t("Réponse {text}", { text: c.aria || c.text }),
      onclick: () => api.hit(i),
    })));
  };
  const showBanner = (text) => {
    banner.textContent = text;
    banner.classList.remove("show");
    void banner.offsetWidth;
    banner.classList.add("show");
  };

  const api = {
    t, ctx, calm, fx, input, drawChoice, textWidth, sizeFactor, canvas,
    get speed() { return SPEEDS[settings.speed] * (calm ? 0.8 : 1); },
    get questionId() { return questionId; },
    get waiting() { return waiting || solved; },
    get level() { return Math.max(0, level); },
    get index() { return index; },
    get isLast() { return item() && step + 1 >= item().steps.length; },
    get boss() { return levelSize && index % levelSize === levelSize - 1; },
    choices,
    isWrong: (i) => wrong.has(i),
    /** Le jeu dit quelle réponse l'enfant a choisie. Renvoie « right », « wrong » ou « off » (rien à choisir). */
    hit(i) {
      if (waiting || solved || !choices()[i]) return "off";
      if (wrong.has(i)) return "wrong";
      if (choices()[i].ok) { right(i); return "right"; }
      wrong.add(i);
      msg.textContent = t(theme === "course" ? "Pas ce portique. Il revient plus loin." : "Pas ce rocher. Vise un autre.");
      msg.className = "feedback arcade-msg action-msg";
      drawPrompt();
      game.onWrong(i);
      return "wrong";
    },
    /** Les réponses sont parties sans que l'enfant choisisse la bonne : la même question revient. */
    missed() { if (!solved && !waiting) { questionId++; game.onQuestion(); } },
  };

  function newQuestion() {
    solved = false;
    waiting = false;
    questionId++;
    drawPrompt();
    game.onQuestion();
  }

  function beginItem() {
    step = 0;
    wrong = new Set();
    msg.textContent = "";
    const lv = levelSize ? Math.floor(index / levelSize) : 0;
    if (lv !== level) {
      level = lv;
      if (levelName) showBanner(levelName(level));
    }
    newQuestion();
    if (item().autoSay) item().listen();
  }

  function right(i) {
    solved = true;
    ctx.sfx.good();
    const last = step + 1 >= item().steps.length;
    msg.textContent = last ? t(theme === "course" ? "Bonne route !" : "Une planète de plus !") : "";
    msg.className = "feedback arcade-msg action-msg good";
    drawPrompt();
    game.onRight(i);
    if (!last) {
      later(calm ? 700 : 900, () => { step++; wrong = new Set(); msg.textContent = ""; newQuestion(); });
      return;
    }
    itemDone(true);
  }

  function itemDone(gotIt) {
    waiting = true;
    if (gotIt) {
      found++;
      if (theme === "fusee") {
        const list = planets().concat([{ w: item().label, p: Math.floor(Math.random() * PLANETS.length) }]).slice(-KEEP_PLANETS);
        ctx.save({ ...ctx.progress, planets: list }, { items: 1 });
      } else {
        ctx.save({ ...ctx.progress }, { items: 1 });
      }
      if (item().word) item().listen();
    }
    if (ctx.settings.pace === "manual") {
      overlay.replaceChildren(el("div", { className: "action-card" },
        el("button", { type: "button", className: "btn btn-big btn-go action-next", textContent: t("➡ Suivant"), onclick: () => { overlay.replaceChildren(); next(); } })));
    } else {
      later(gotIt ? 1600 : 2400, next);
    }
  }

  function skip() {
    if (waiting || solved || !item()) return;
    const it = item();
    const rest = it.steps.slice(step).map((s) => s.choices.find((c) => c.ok).text).join("");
    step = it.steps.length - 1;
    solved = true;
    msg.textContent = t("C'était : {answer}", { answer: it.word ? it.label : rest });
    msg.className = "feedback arcade-msg action-msg";
    drawPrompt();
    game.onSkip && game.onSkip();
    it.listen();
    itemDone(false);
  }

  function next() {
    index++;
    if (index >= items.length) return finish();
    beginItem();
  }

  function setPaused(v) {
    if (!started) return;
    paused = v;
    pauseBtn.textContent = t(paused ? "▶ Reprendre" : "⏸ Pause");
    if (paused) {
      overlay.replaceChildren(el("div", { className: "action-card" },
        el("p", { className: "action-card-title", textContent: t("C'est la pause.") }),
        el("button", { type: "button", className: "btn btn-big btn-go", textContent: t("▶ Reprendre"), onclick: () => setPaused(false) })));
    } else if (overlay.querySelector(".action-card-title")) {
      overlay.replaceChildren();
      canvas.focus({ preventScroll: true });
    }
  }
  const onHide = () => { if (document.hidden && started && !paused) setPaused(true); };
  document.addEventListener("visibilitychange", onHide);

  function finish() {
    waiting = true;
    started = false;
    ctx.sfx.end();
    let title;
    let more = null;
    if (theme === "course") {
      const p = Math.floor(Math.random() * PLACES.length);
      ctx.save({ ...ctx.progress, cards: cards().concat([{ p }]).slice(-KEEP_CARDS) });
      title = `${PLACES[p][0]} ` + t("Arrivée : {place} !", { place: t(PLACES[p][1]) });
    } else {
      title = "🌌 " + t("Ta galaxie a grandi.");
      if (found) more = found === 1 ? t("1 planète de plus aujourd'hui.") : t("{n} planètes de plus aujourd'hui.", { n: found });
    }
    overlay.replaceChildren(el("div", { className: "action-card arcade-end" },
      el("p", { className: "arcade-end-title", textContent: title }),
      more ? el("p", { className: "hint", textContent: more }) : null,
      keepsakes(theme === "course" ? 1 : found),
      el("div", { className: "arcade-actions" },
        el("button", { type: "button", className: "btn btn-big btn-go", textContent: t("🔁 Rejouer"), onclick: () => intro() }),
        el("button", { type: "button", className: "btn btn-big btn-ghost", textContent: t("⬅ Retour à La Récré"), onclick: () => ctx.exit() }))));
    msg.textContent = "";
    if (ctx.settings.read_aloud) ctx.say(title.replace(/^\S+\s/, ""));
  }

  async function startRound(box) {
    let list = [];
    try { list = await prepare(box); } catch (err) { console.error(err); }
    if (!alive) return;
    items = list;
    index = 0;
    found = 0;
    level = -1;
    if (!items.length) {
      overlay.replaceChildren(el("div", { className: "action-card" }, el("p", { textContent: t("Pas de mot pour l'instant.") })));
      return;
    }
    overlay.replaceChildren();
    started = true;
    paused = false;
    canvas.focus({ preventScroll: true });
    beginItem();
  }

  function intro() {
    waiting = true;
    started = false;
    promptBox.replaceChildren();
    answers.replaceChildren();
    count.textContent = "";
    const box = el("div", { className: "action-choose" });
    const card = el("div", { className: "action-card action-intro" }, keepsakes(), box);
    overlay.replaceChildren(card);
    if (needsStart) {
      box.replaceChildren(el("button", { type: "button", className: "btn btn-big btn-go action-start", textContent: t("▶ C'est parti !"), onclick: () => startRound(box) }));
    } else {
      startRound(box);
    }
  }

  // ---------- La boucle ----------
  const g = canvas.getContext("2d");
  let W = 0, H = 0;
  const resize = () => {
    const r = screen.getBoundingClientRect();
    const w = Math.max(240, Math.round(r.width));
    const h = Math.round(clamp(Math.min(window.innerHeight * 0.58, w * 1.15), 300, 560));
    if (w === W && h === H) return;
    W = w; H = h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.height = h + "px";
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (game.resize) game.resize(w, h);
  };
  const game = createGame(api);
  let last = performance.now();
  const frame = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    resize();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    readInput();
    if (!paused) {
      game.update(dt, W, H);
      updateParts(dt);
    }
    g.save();
    if (shake > 0) g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    game.draw(g, W, H);
    drawParts(g);
    g.restore();
  };
  raf = requestAnimationFrame(frame);
  // Pour les tests et les lecteurs d'écran : les réponses sont aussi des boutons (voir .action-answers).
  root.__action = { hit: (i) => api.hit(i), state: () => ({ index, step, solved, waiting, questionId }) };

  intro();
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("keyup", onKey);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("deviceorientation", onTilt);
    if (game.destroy) game.destroy();
    delete root.__action;
  };
}
