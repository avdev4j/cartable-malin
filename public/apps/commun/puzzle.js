/* Moteur des puzzles de La Récré (Le Puzzle des mots, Le Puzzle des calculs), dessinés dans un canvas.
   Une image est découpée en vraies pièces de puzzle. Chaque case du cadre attend une pièce : une lettre du mot
   entendu, ou le résultat d'un calcul. L'enfant glisse la pièce (ou la touche, puis touche la case) : bien placée,
   elle s'emboîte et montre sa part de l'image. Ailleurs, elle revient dans le bac. Rien n'est perdu.
   Pas de score, pas de vie, pas de chrono. Chaque puzzle fini rejoint l'album de l'enfant (les 30 derniers).

   Les pièces du bac ont toutes la même forme : c'est la lettre ou le nombre qui dit où elles vont, pas leur découpe. */
import { SCENES, paintScene } from "./images.js";

/* Textes du moteur en anglais (à ajouter à l'export en de chaque appli). */
export const EN = {
  "Mon album": "My album",
  "Ton album est encore vide. Finis ton premier puzzle !": "Your album is still empty. Finish your first puzzle!",
  "Le puzzle": "The puzzle",
  "Les pièces": "The pieces",
  "Les cases": "The spaces",
  "Pièce {text}": "Piece {text}",
  "Case {i}": "Space {i}",
  "Case {text}": "Space {text}",
  "Case de {text}": "Space for {text}",
  "▶ C'est parti !": "▶ Let's go!",
  "💡 Une pièce": "💡 One piece",
  "⏭ Passer ce mot": "⏭ Skip this word",
  "➡ Mot suivant": "➡ Next word",
  "Mot {i} sur {n}": "Word {i} of {n}",
  "Écoute le mot": "Listen to the word",
  "Pas cette lettre ici. La pièce est revenue dans le bac.": "Not that letter here. The piece went back to the tray.",
  "Pas sur ce calcul. La pièce est revenue dans le bac.": "Not on this sum. The piece went back to the tray.",
  "Le mot est complet !": "The word is done!",
  "Le mot était : {word}": "The word was: {word}",
  "Le puzzle est fini : {name} !": "The puzzle is done: {name}!",
  "Il rejoint ton album.": "It goes into your album.",
  "🧩 Un autre puzzle": "🧩 Another puzzle",
  "⬅ Retour à La Récré": "⬅ Back to Playtime",
  "Pas de mot pour l'instant.": "No words right now.",
  "La mer": "The sea",
  "Le château": "The castle",
  "La forêt": "The forest",
  "L'espace": "Space",
  "La montagne": "The mountains",
  "Les montgolfières": "The hot-air balloons",
  "Sous la mer": "Under the sea",
  "La ferme": "The farm",
};

const KEEP_ALBUM = 30;
const MIRROR_COLORS = { "mir-b": "#1e6fd9", "mir-d": "#d63031", "mir-p": "#1e9e55", "mir-q": "#e17000", "mir-m": "#8e44ad" };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => 1 - Math.pow(1 - x, 3);

/* ---------- La découpe ----------
   Un bord de pièce va d'un point A à un point B. Il peut porter des tenons (knobs) : à la distance c de A,
   de taille k, vers l'extérieur de la pièce (out = 1) ou vers l'intérieur (out = -1). */
const KNOB = [ // un tenon, de -0.5 à 0.5 le long du bord, hauteur vers l'extérieur
  [[-0.15, 0], [-0.3, 0.25], [-0.3, 0.45]],
  [[-0.3, 0.78], [0.3, 0.78], [0.3, 0.45]],
  [[0.3, 0.25], [0.15, 0], [0.5, 0]],
];
const KNOB_DEPTH = 0.78;

function traceSide(p, ax, ay, bx, by, knobs) {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const dx = (bx - ax) / len, dy = (by - ay) / len;
  const nx = dy, ny = -dx; // normale vers l'extérieur (on tourne dans le sens des aiguilles d'une montre)
  const at = (u, v) => [ax + dx * u + nx * v, ay + dy * u + ny * v];
  for (const kn of knobs.slice().sort((a, b) => a.c - b.c)) {
    p.lineTo(...at(kn.c - kn.k / 2, 0));
    for (const seg of KNOB) {
      const pts = seg.map(([u, v]) => at(kn.c + u * kn.k, v * kn.k * kn.out));
      p.bezierCurveTo(...pts[0], ...pts[1], ...pts[2]);
    }
  }
  p.lineTo(bx, by);
}

/** Le contour d'une pièce : rectangle x0,y0 → x1,y1 et tenons de chaque côté (top, right, bottom, left). */
function piecePath(x0, y0, x1, y1, kn = {}) {
  const p = new Path2D();
  p.moveTo(x0, y0);
  traceSide(p, x0, y0, x1, y0, kn.top || []);
  traceSide(p, x1, y0, x1, y1, kn.right || []);
  traceSide(p, x1, y1, x0, y1, kn.bottom || []);
  traceSide(p, x0, y1, x0, y0, kn.left || []);
  p.closePath();
  return p;
}

/**
 * Lance un puzzle.
 * prepare(box) renvoie le puzzle : { rows: [[{ v, text, letter?, say? }…]…], words?: [{ label, listen, letters }] }.
 *   - rows : les cases, rangée par rangée. v est ce qu'il faut y poser (une lettre, un résultat).
 *   - words : une rangée par mot (Le Puzzle des mots). Les rangées se font alors l'une après l'autre.
 *   Sans words, toutes les cases sont ouvertes en même temps (Le Puzzle des calculs) ; text est le calcul écrit.
 * needsStart : afficher « C'est parti ! » avant (les mots). Les calculs dessinent d'abord leur choix dans box.
 */
export async function runPuzzle(ctx, { prepare, needsStart, instr }) {
  const { el, t, root } = ctx;
  const calm = !!ctx.calm;
  let alive = true;
  let raf = 0;
  const timers = [];
  const later = (ms, fn) => { const id = setTimeout(() => { if (alive) fn(); }, ms); timers.push(id); return id; };

  // ---------- L'album ----------
  const album = () => (Array.isArray(ctx.progress.album) ? ctx.progress.album : []);
  const sceneName = (s) => t(SCENES[((s % SCENES.length) + SCENES.length) % SCENES.length].name);
  const albumBox = (fresh = false) => {
    const list = album();
    return el("section", { className: "puzzle-album", "aria-label": t("Mon album") },
      el("h2", { textContent: "🖼️ " + t("Mon album") }),
      list.length
        ? el("ul", { className: "puzzle-album-list" }, ...list.slice().reverse().map((a, i) => {
            const c = el("canvas", { className: "puzzle-thumb", width: "240", height: "164", "aria-hidden": "true" });
            const g2 = c.getContext("2d");
            g2.scale(2, 2);
            paintScene(g2, a.s, a.seed, 120, 82);
            return el("li", { className: "puzzle-album-item" + (fresh && i === 0 && !calm ? " grow" : "") },
              c, el("span", { className: "puzzle-album-name", textContent: sceneName(a.s) }));
          }))
        : el("p", { className: "hint", textContent: t("Ton album est encore vide. Finis ton premier puzzle !") }));
  };

  // ---------- L'écran ----------
  const count = el("p", { className: "action-count hint" });
  const promptBox = el("div", { className: "arcade-prompt puzzle-prompt" });
  const canvas = el("canvas", { className: "puzzle-canvas", role: "img", "aria-label": t("Le puzzle") });
  const overlay = el("div", { className: "action-overlay" });
  const screen = el("div", { className: "puzzle-screen" }, canvas, overlay);
  const msg = el("p", { className: "feedback arcade-msg puzzle-msg", role: "status" });
  const hintBtn = el("button", { type: "button", className: "btn btn-secondary puzzle-hint", textContent: t("💡 Une pièce"), onclick: () => hint() });
  const skipBtn = el("button", { type: "button", className: "btn btn-ghost puzzle-skip", textContent: t("⏭ Passer ce mot"), onclick: () => skip() });
  const nextBox = el("div", { className: "puzzle-next" });
  const bar = el("div", { className: "puzzle-bar" }, hintBtn, skipBtn);
  // Pour le clavier et les lecteurs d'écran : les pièces et les cases sont aussi des boutons (visibles au clavier).
  const piecesGroup = el("div", { className: "puzzle-access", role: "group", "aria-label": t("Les pièces") });
  const slotsGroup = el("div", { className: "puzzle-access", role: "group", "aria-label": t("Les cases") });
  const endBox = el("div", { className: "puzzle-end-box" });
  const play = el("div", { className: "puzzle" + (calm ? " calm" : "") },
    count, el("p", { className: "action-instr", textContent: t(instr) }), promptBox, screen, msg, nextBox, bar, piecesGroup, slotsGroup, endBox);
  root.replaceChildren(play);

  // ---------- Réglages de lecture de l'enfant, dans le canvas ----------
  const sizeFactor = ctx.settings.size === "xlarge" ? 1.3 : ctx.settings.size === "large" ? 1.15 : 1;
  const font = () => (getComputedStyle(document.body).getPropertyValue("--font-letters") || "Andika, sans-serif").trim();
  const charsOf = (p) => (p.letter ? [p.letter] : Array.from(String(p.text)).map((ch) => ({ ch, silent: false, mirror: "" })));
  /** Écrit une lettre ou un nombre centré en x, y, avec la police, les couleurs b/d/p/q et les lettres muettes. */
  const drawText = (g, p, x, y, size, color = "#2d3047") => {
    const chars = charsOf(p);
    g.font = `700 ${size}px ${font()}`;
    g.textBaseline = "middle";
    g.textAlign = "left";
    const widths = chars.map((c) => g.measureText(c.ch).width);
    let cx = x - widths.reduce((a, b) => a + b, 0) / 2;
    chars.forEach((c, i) => {
      g.fillStyle = c.silent ? "#8a8d9e" : ctx.settings.mirror_colors && MIRROR_COLORS[c.mirror] ? MIRROR_COLORS[c.mirror] : color;
      g.fillText(c.ch, cx, y);
      if (c.silent) g.fillRect(cx, y + size * 0.42, widths[i], Math.max(2, size * 0.06));
      cx += widths[i];
    });
  };
  const fitSize = (g, text, maxW, size) => {
    g.font = `700 ${size}px ${font()}`;
    const w = g.measureText(text).width;
    return w > maxW ? Math.max(12, Math.floor(size * maxW / w)) : size;
  };

  // ---------- Le puzzle ----------
  let puzzle = null; // { rows, words, scene, seed }
  let slots = []; // { r, c, v, text, letter, say, placed, x0, y0, x1, y1, path, img, ox, oy, fly }
  let tray = []; // { id, v, text, letter, placed, x, y, hx, hy }
  let row = 0; // rangée en cours (mots)
  let finished = false;
  let waiting = true;
  let selected = null;
  let drag = null;
  let fade = 1; // étiquettes sur les pièces posées : elles s'effacent quand le puzzle est fini
  let vDir = []; // tenons entre deux cases d'une rangée
  let hDir = []; // tenons entre deux rangées
  let skipped = new Set();

  const sequential = () => !!(puzzle && puzzle.words);
  const activeSlots = () => slots.filter((s) => !s.placed && (!sequential() || s.r === row));

  function newPuzzle(spec) {
    const last = album().length ? album()[album().length - 1].s : -1;
    const next = Number.isInteger(ctx.progress.next) ? ctx.progress.next : (last + 1);
    puzzle = { ...spec, scene: ((next % SCENES.length) + SCENES.length) % SCENES.length, seed: Math.floor(Math.random() * 1e9) };
    slots = [];
    spec.rows.forEach((cells, r) => cells.forEach((cell, c) => slots.push({ ...cell, r, c, placed: false })));
    vDir = spec.rows.map((cells) => cells.map(() => (Math.random() < 0.5 ? 1 : -1)));
    hDir = spec.rows.map((cells) => cells.map(() => (Math.random() < 0.5 ? 1 : -1)));
    row = 0;
    finished = false;
    fade = 1;
    skipped = new Set();
    selected = null;
    drag = null;
    W = 0; // tout redessiner
  }

  function fillTray() {
    const list = sequential() ? slots.filter((s) => s.r === row) : slots;
    // Mots : la pièce porte la lettre (avec ses couleurs et sa lettre muette). Calculs : le résultat.
    tray = ctx.shuffle(list.map((s) => ({ v: s.v, text: String(s.v), letter: sequential() ? s.letter : null, placed: false })));
    layoutTray();
    tray.forEach((p) => { p.x = p.hx; p.y = p.hy; });
  }

  // ---------- Mise en page ----------
  const g = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1;
  const geo = { pad: 10, bx: 10, by: 10, bw: 0, bh: 0, trayY: 0, s: 60, cols: 5 };
  let sceneCanvas = null;

  function layoutBoard() {
    if (!puzzle) return;
    const rows = puzzle.rows;
    const rh = geo.bh / rows.length;
    slots.forEach((s) => {
      const n = rows[s.r].length;
      const cw = geo.bw / n;
      s.x0 = s.c * cw; s.x1 = (s.c + 1) * cw;
      s.y0 = s.r * rh; s.y1 = (s.r + 1) * rh;
    });
    const at = (r, c) => slots.find((s) => s.r === r && s.c === c);
    // Les tenons entre rangées : au milieu de la pièce du dessus, s'il tombe en plein sur une pièce du dessous.
    const hKnob = (r, c) => {
      if (r >= rows.length - 1) return null;
      const up = at(r, c);
      const k = Math.min((up.x1 - up.x0) * 0.36, rh * 0.42);
      const xc = (up.x0 + up.x1) / 2;
      const low = slots.find((s) => s.r === r + 1 && s.x0 + k * 0.62 <= xc && s.x1 - k * 0.62 >= xc);
      return low ? { xc, k, out: hDir[r][c], low } : null;
    };
    const hk = slots.map((s) => ({ s, kn: hKnob(s.r, s.c) }));
    slots.forEach((s) => {
      const n = rows[s.r].length;
      const kn = { top: [], right: [], bottom: [], left: [] };
      const vk = () => Math.min(rh * 0.36, (geo.bw / n) * 0.42);
      if (s.c < n - 1) kn.right.push({ c: rh / 2, k: vk(), out: vDir[s.r][s.c] });
      if (s.c > 0) kn.left.push({ c: rh / 2, k: vk(), out: -vDir[s.r][s.c - 1] });
      const mine = hk.find((h) => h.s === s).kn;
      if (mine) kn.bottom.push({ c: s.x1 - mine.xc, k: mine.k, out: mine.out });
      for (const h of hk) if (h.kn && h.kn.low === s) kn.top.push({ c: h.kn.xc - s.x0, k: h.kn.k, out: -h.kn.out });
      s.path = piecePath(s.x0, s.y0, s.x1, s.y1, kn);
      s.margin = Math.max(4, ...Object.values(kn).flat().map((x) => x.k * KNOB_DEPTH + 3));
    });
    // L'image, puis chaque pièce découpée dedans (dessinées une fois, à chaque changement de taille).
    sceneCanvas = document.createElement("canvas");
    sceneCanvas.width = Math.round(geo.bw * dpr);
    sceneCanvas.height = Math.round(geo.bh * dpr);
    const sg = sceneCanvas.getContext("2d");
    sg.scale(dpr, dpr);
    paintScene(sg, puzzle.scene, puzzle.seed, geo.bw, geo.bh);
    slots.forEach((s) => {
      const m = s.margin;
      const c = document.createElement("canvas");
      c.width = Math.ceil((s.x1 - s.x0 + 2 * m) * dpr);
      c.height = Math.ceil((s.y1 - s.y0 + 2 * m) * dpr);
      const pg = c.getContext("2d");
      pg.scale(dpr, dpr);
      pg.translate(m - s.x0, m - s.y0);
      pg.save();
      pg.clip(s.path);
      pg.drawImage(sceneCanvas, 0, 0, geo.bw, geo.bh);
      pg.restore();
      pg.lineWidth = 2; pg.strokeStyle = "rgba(255,255,255,.75)"; pg.stroke(s.path);
      pg.lineWidth = 1; pg.strokeStyle = "rgba(45,48,71,.35)"; pg.stroke(s.path);
      s.img = c; s.ox = s.x0 - m; s.oy = s.y0 - m;
    });
  }

  /** Range les pièces qui restent dans le bac (elles glissent à leur nouvelle place). */
  function layoutTray() {
    const avail = W - 2 * geo.pad;
    const left = tray.filter((p) => !p.placed);
    const n = Math.max(1, left.length);
    const gap = geo.s * 0.32;
    geo.cols = Math.max(1, Math.min(n, Math.floor((avail + gap) / (geo.s + gap))));
    left.forEach((p, i) => {
      const r = Math.floor(i / geo.cols), c = i % geo.cols;
      const inRow = Math.min(geo.cols, n - r * geo.cols);
      const rowW = inRow * geo.s + (inRow - 1) * gap;
      p.hx = W / 2 - rowW / 2 + c * (geo.s + gap) + geo.s / 2;
      p.hy = geo.trayY + geo.s * 0.62 + r * (geo.s + gap);
    });
  }

  const trayRows = () => {
    const n = Math.max(1, sequential() ? Math.max(...puzzle.rows.map((r) => r.length)) : slots.length || 9);
    const gap = geo.s * 0.32;
    const cols = Math.max(1, Math.floor((W - 2 * geo.pad + gap) / (geo.s + gap)));
    return Math.ceil(n / cols);
  };

  function resize(force) {
    const r = screen.getBoundingClientRect();
    const w = Math.max(260, Math.round(r.width));
    if (w === W && !force) return;
    W = w;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    geo.pad = 10;
    geo.bw = W - 2 * geo.pad;
    geo.bh = Math.round(Math.min(geo.bw * 0.68, Math.max(220, window.innerHeight * 0.42)));
    if (puzzle && sequential()) geo.bh = Math.round(Math.min(geo.bh, puzzle.rows.length * Math.max(64, geo.bw * 0.15) * sizeFactor));
    geo.bx = geo.pad; geo.by = geo.pad;
    geo.s = Math.round(clamp(geo.bw / 6.2, 54, 78) * sizeFactor);
    geo.trayY = geo.by + geo.bh + 16;
    H = finished ? Math.round(geo.by + geo.bh + geo.pad + 4) : Math.round(geo.trayY + (puzzle ? trayRows() : 2) * geo.s * 1.32 + geo.s * 0.1 + 8);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";
    layoutBoard();
    layoutTray();
    tray.forEach((p) => { if (!drag || drag.p !== p) { p.x = p.hx; p.y = p.hy; } });
  }

  // ---------- Dessin ----------
  /** Une pièce du bac : toujours la même forme de pièce de puzzle, avec sa lettre ou son nombre. */
  const trayShape = (s) => {
    const h = s / 2, k = s * 0.28; // tenons vers l'extérieur sur les côtés : la place du texte reste large
    return piecePath(-h, -h, h, h, { top: [{ c: h, k, out: 1 }], right: [{ c: h, k, out: 1 }], bottom: [{ c: h, k, out: -1 }], left: [{ c: h, k, out: 1 }] });
  };
  let shapeCache = { s: 0, p: null };
  const drawTrayPiece = (p, lift) => {
    if (shapeCache.s !== geo.s) shapeCache = { s: geo.s, p: trayShape(geo.s * 0.74) };
    g.save();
    g.translate(p.x, p.y);
    if (lift) g.scale(1.08, 1.08);
    g.shadowColor = "rgba(45,48,71,.28)"; g.shadowBlur = lift ? 14 : 6; g.shadowOffsetY = lift ? 6 : 3;
    g.fillStyle = selected === p ? "#fff6c2" : p.letter && p.letter.silent ? "#eceef3" : "#fffdf7";
    g.fill(shapeCache.p);
    g.shadowColor = "transparent";
    g.lineWidth = selected === p ? 4 : 2.5;
    g.strokeStyle = selected === p ? "#e1a800" : "#6c5ce7";
    g.stroke(shapeCache.p);
    const size = p.letter ? geo.s * 0.5 : fitSize(g, p.text, geo.s * 0.7, geo.s * 0.42);
    drawText(g, p, 0, 0, size);
    g.restore();
  };

  const roundRect = (x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };

  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    // La table
    g.fillStyle = "#f3e9da";
    g.fillRect(0, 0, W, H);
    if (!puzzle) return;
    // Le cadre, avec l'image en très pâle (comme la boîte du puzzle)
    g.save();
    g.translate(geo.bx, geo.by);
    g.shadowColor = "rgba(45,48,71,.2)"; g.shadowBlur = 10; g.shadowOffsetY = 4;
    g.fillStyle = "#ffffff";
    g.fillRect(-4, -4, geo.bw + 8, geo.bh + 8);
    g.shadowColor = "transparent";
    if (sceneCanvas) { g.globalAlpha = 0.14; g.drawImage(sceneCanvas, 0, 0, geo.bw, geo.bh); g.globalAlpha = 1; }
    // Les cases vides
    const active = new Set(activeSlots());
    for (const s of slots) {
      if (s.placed) continue;
      const on = active.has(s);
      if (on) { g.fillStyle = selected ? "rgba(255,211,42,.32)" : "rgba(108,92,231,.1)"; g.fill(s.path); }
      g.setLineDash([6, 5]);
      g.lineWidth = on ? 2.5 : 1.5;
      g.strokeStyle = on ? "#6c5ce7" : "rgba(108,92,231,.3)";
      g.stroke(s.path);
      g.setLineDash([]);
      if (!sequential() && s.text) {
        const cw = s.x1 - s.x0, size = fitSize(g, s.text, cw * 0.72, Math.min((s.y1 - s.y0) * 0.36, 34 * sizeFactor));
        drawText(g, { text: s.text }, (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, size);
      }
    }
    // Les pièces posées, puis leurs étiquettes (par-dessus, pour qu'une pièce voisine ne les cache pas)
    const where = (s) => {
      if (!s.fly) return [s.ox, s.oy];
      const k = ease(s.fly.t);
      return [s.fly.x + (s.ox - s.fly.x) * k, s.fly.y + (s.oy - s.fly.y) * k];
    };
    for (const s of slots) if (s.placed) { const [x, y] = where(s); g.drawImage(s.img, x, y, s.img.width / dpr, s.img.height / dpr); }
    for (const s of slots) {
      if (!s.placed) continue;
      const [x, y] = where(s);
      if (fade > 0) {
        const label = sequential() ? null : `${s.text} = ${s.v}`;
        const cx = x + s.margin + (s.x1 - s.x0) / 2, cy = y + s.margin + (s.y1 - s.y0) / 2;
        const size = label ? fitSize(g, label, (s.x1 - s.x0) * 0.8, Math.min((s.y1 - s.y0) * 0.3, 26 * sizeFactor)) : Math.min((s.y1 - s.y0) * 0.5, (s.x1 - s.x0) * 0.8, 40 * sizeFactor);
        g.globalAlpha = fade;
        g.font = `700 ${size}px ${font()}`;
        const tw = label ? g.measureText(label).width : g.measureText(s.letter ? s.letter.ch : String(s.v)).width;
        g.fillStyle = "rgba(255,255,255,.86)";
        roundRect(cx - tw / 2 - 6, cy - size * 0.62, tw + 12, size * 1.24, 8);
        g.fill();
        drawText(g, label ? { text: label } : s, cx, cy, size);
        g.globalAlpha = 1;
      }
    }
    g.restore();
    // Le bac
    if (!finished && tray.some((p) => !p.placed)) {
      g.fillStyle = "rgba(255,255,255,.55)";
      roundRect(geo.pad, geo.trayY, W - 2 * geo.pad, H - geo.trayY - 6, 16);
      g.fill();
    }
    for (const p of tray) if (!p.placed && (!drag || drag.p !== p)) drawTrayPiece(p, selected === p);
    if (drag) drawTrayPiece(drag.p, true);
  }

  // ---------- Animation ----------
  let lastT = performance.now();
  const frame = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    resize(false);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    for (const s of slots) if (s.fly) { s.fly.t += dt / 0.28; if (s.fly.t >= 1) s.fly = null; }
    for (const p of tray) {
      if (p.placed || (drag && drag.p === p)) continue;
      if (calm) { p.x = p.hx; p.y = p.hy; continue; }
      p.x += (p.hx - p.x) * Math.min(1, dt * 12);
      p.y += (p.hy - p.y) * Math.min(1, dt * 12);
    }
    if (finished && fade > 0) fade = calm ? 0 : Math.max(0, fade - dt * 0.8);
    draw();
  };

  // ---------- Jouer ----------
  const boardPoint = (x, y) => ({ x: x - geo.bx, y: y - geo.by });
  const slotAt = (x, y) => {
    const b = boardPoint(x, y);
    let best = null, bestD = Infinity;
    for (const s of activeSlots()) {
      const cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2;
      const inside = b.x >= s.x0 && b.x <= s.x1 && b.y >= s.y0 && b.y <= s.y1;
      const d = Math.hypot(b.x - cx, b.y - cy);
      const reach = Math.max(s.x1 - s.x0, s.y1 - s.y0) * 0.75;
      if ((inside || d < reach) && d < bestD) { best = s; bestD = d; }
    }
    return best;
  };
  const pieceAt = (x, y) => {
    const h = geo.s * 0.5;
    for (let i = tray.length - 1; i >= 0; i--) {
      const p = tray[i];
      if (!p.placed && Math.abs(x - p.x) <= h && Math.abs(y - p.y) <= h) return p;
    }
    return null;
  };

  /** Essaie de poser la pièce p sur la case s. Renvoie vrai si elle y va. */
  function place(p, s, { help = false } = {}) {
    if (waiting || finished || !p || !s || p.placed || s.placed) return false;
    if (String(p.v) !== String(s.v)) {
      msg.textContent = t(sequential() ? "Pas cette lettre ici. La pièce est revenue dans le bac." : "Pas sur ce calcul. La pièce est revenue dans le bac.");
      msg.className = "feedback arcade-msg puzzle-msg";
      selected = null;
      renderAccess();
      return false;
    }
    p.placed = true;
    s.placed = true;
    layoutTray();
    if (!calm) s.fly = { t: 0, x: p.x - geo.bx - (s.x1 - s.x0) / 2 - s.margin, y: p.y - geo.by - (s.y1 - s.y0) / 2 - s.margin };
    selected = null;
    ctx.sfx.drop();
    msg.textContent = sequential() ? "" : `${s.text} = ${s.v}`;
    msg.className = "feedback arcade-msg puzzle-msg" + (sequential() ? "" : " good");
    if (!sequential()) {
      if (!help) ctx.save({ ...ctx.progress }, { items: 1 });
      drawPrompt();
      if (slots.every((x) => x.placed)) finish();
    } else {
      drawPrompt();
      if (slots.filter((x) => x.r === row).every((x) => x.placed)) wordDone();
    }
    renderAccess();
    return true;
  }

  function select(p) {
    if (waiting || finished || !p || p.placed) return;
    selected = selected === p ? null : p;
    renderAccess();
  }

  function tapSlot(s) {
    if (!s) return;
    if (selected) { place(selected, s); return; }
    if (s.say) s.say();
    else if (sequential()) puzzle.words[row].listen();
  }

  // Doigt, souris, stylet : glisser une pièce, ou la toucher puis toucher la case.
  const toCanvas = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener("pointerdown", (e) => {
    if (waiting || finished) return;
    const pt = toCanvas(e);
    const p = pieceAt(pt.x, pt.y);
    if (p) {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* rien */ }
      drag = { p, dx: p.x - pt.x, dy: p.y - pt.y, sx: pt.x, sy: pt.y, moved: false, time: performance.now() };
      return;
    }
    tapSlot(slotAt(pt.x, pt.y));
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const pt = toCanvas(e);
    if (Math.hypot(pt.x - drag.sx, pt.y - drag.sy) > 8) drag.moved = true;
    drag.p.x = pt.x + drag.dx;
    drag.p.y = pt.y + drag.dy;
  });
  const pointerEnd = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (e && e.pointerId !== undefined) { try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* rien */ } }
    if (!d.moved) { d.p.x = d.p.hx; d.p.y = d.p.hy; select(d.p); return; }
    const s = slotAt(d.p.x, d.p.y);
    if (!s || !place(d.p, s)) { if (calm) { d.p.x = d.p.hx; d.p.y = d.p.hy; } }
  };
  canvas.addEventListener("pointerup", pointerEnd);
  canvas.addEventListener("pointercancel", pointerEnd);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  function renderAccess() {
    if (waiting || finished || !puzzle) { piecesGroup.replaceChildren(); slotsGroup.replaceChildren(); return; }
    piecesGroup.replaceChildren(...tray.filter((p) => !p.placed).map((p) => el("button", {
      type: "button", className: "puzzle-piece-btn sr-only", "data-v": String(p.v), "aria-pressed": String(selected === p),
      textContent: p.letter ? p.letter.ch : p.text,
      "aria-label": p.letter ? t(p.letter.silent ? "Lettre {ch} (muette)" : "Lettre {ch}", { ch: p.letter.ch }) : t("Pièce {text}", { text: p.text }),
      onclick: () => select(p),
    })));
    slotsGroup.replaceChildren(...activeSlots().map((s) => el("button", {
      type: "button", className: "puzzle-slot-btn sr-only", "data-v": String(s.v),
      textContent: sequential() ? String(s.c + 1) : s.text,
      "aria-label": sequential() ? t("Case {i}", { i: s.c + 1 }) : t("Case de {text}", { text: s.text }),
      onclick: () => tapSlot(s),
    })));
  }

  // ---------- Le mot en cours, au-dessus du puzzle ----------
  function drawPrompt() {
    if (!puzzle || !sequential()) { promptBox.replaceChildren(); count.textContent = ""; return; }
    const w = puzzle.words[row];
    if (!w) return;
    count.textContent = t("Mot {i} sur {n}", { i: row + 1, n: puzzle.words.length });
    const rowSlots = slots.filter((s) => s.r === row);
    let k = 0;
    const firstEmpty = rowSlots.findIndex((s) => !s.placed);
    promptBox.replaceChildren(
      el("button", { type: "button", className: "btn btn-listen arcade-listen", "aria-label": t("Écoute le mot"), textContent: "🔊", onclick: () => w.listen() }),
      el("p", { className: "arcade-word", "aria-label": t("Écoute le mot") }, ...w.letters.map((l) => {
        if (l.fixed) return el("span", { className: "arcade-fixed", textContent: l.ch === " " ? " " : l.ch });
        const s = rowSlots[k];
        const me = k++;
        if (s && s.placed) return el("span", { className: ctx.tileClass(l) + " arcade-letter", textContent: l.ch });
        return el("span", { className: "arcade-hole" + (me === firstEmpty ? " current" : ""), textContent: "" });
      })));
  }

  // ---------- Aides ----------
  function hint() {
    if (waiting || finished) return;
    let p = selected && !selected.placed ? selected : null;
    let s = null;
    if (sequential()) {
      s = activeSlots()[0];
      if (s && (!p || String(p.v) !== String(s.v))) p = tray.find((x) => !x.placed && String(x.v) === String(s.v));
    } else {
      p = p || tray.find((x) => !x.placed);
      if (p) s = activeSlots().find((x) => String(x.v) === String(p.v));
    }
    if (p && s) place(p, s, { help: true });
  }

  function skip() {
    if (waiting || finished || !sequential()) return;
    skipped.add(row);
    const w = puzzle.words[row];
    for (const s of activeSlots()) {
      const p = tray.find((x) => !x.placed && String(x.v) === String(s.v));
      if (p) place(p, s, { help: true });
      if (waiting || finished) break;
    }
    msg.textContent = t("Le mot était : {word}", { word: w.label });
    msg.className = "feedback arcade-msg puzzle-msg";
  }

  function wordDone() {
    waiting = true;
    const done = !skipped.has(row);
    const w = puzzle.words[row];
    if (done) {
      ctx.sfx.good();
      msg.textContent = t("Le mot est complet !");
      msg.className = "feedback arcade-msg puzzle-msg good";
      ctx.save({ ...ctx.progress }, { items: 1 });
    }
    w.listen();
    renderAccess();
    const go = () => {
      nextBox.replaceChildren();
      if (row + 1 >= puzzle.rows.length) { finish(); return; }
      row++;
      waiting = false;
      msg.textContent = "";
      fillTray();
      drawPrompt();
      renderAccess();
      puzzle.words[row].listen();
    };
    if (row + 1 >= puzzle.rows.length) { later(calm ? 600 : 900, go); return; }
    if (ctx.settings.pace === "manual") {
      nextBox.replaceChildren(el("button", { type: "button", className: "btn btn-big btn-go puzzle-next-btn", textContent: t("➡ Mot suivant"), onclick: go }));
    } else {
      later(1600, go);
    }
  }

  function finish() {
    waiting = true;
    finished = true;
    selected = null;
    ctx.sfx.end();
    const list = album().concat([{ s: puzzle.scene, seed: puzzle.seed }]).slice(-KEEP_ALBUM);
    ctx.save({ ...ctx.progress, album: list, next: puzzle.scene + 1 });
    const name = sceneName(puzzle.scene);
    const title = t("Le puzzle est fini : {name} !", { name });
    msg.textContent = "";
    count.textContent = "";
    bar.hidden = true;
    promptBox.hidden = true;
    resize(true);
    renderAccess();
    endBox.replaceChildren(el("div", { className: "card puzzle-end arcade-end" },
      el("p", { className: "arcade-end-title", textContent: "🧩 " + title }),
      el("p", { className: "hint", textContent: t("Il rejoint ton album.") }),
      albumBox(true),
      el("div", { className: "arcade-actions" },
        el("button", { type: "button", className: "btn btn-big btn-go puzzle-again", textContent: t("🧩 Un autre puzzle"), onclick: () => intro() }),
        el("button", { type: "button", className: "btn btn-big btn-ghost", textContent: t("⬅ Retour à La Récré"), onclick: () => ctx.exit() }))));
    if (ctx.settings.read_aloud) ctx.say(title);
  }

  async function startRound(box) {
    let spec = null;
    try { spec = await prepare(box); } catch (err) { console.error(err); }
    if (!alive) return;
    if (!spec || !spec.rows || !spec.rows.length) {
      overlay.replaceChildren(el("div", { className: "action-card" }, el("p", { textContent: t("Pas de mot pour l'instant.") })));
      return;
    }
    overlay.replaceChildren();
    newPuzzle(spec);
    resize(true);
    fillTray();
    waiting = false;
    bar.hidden = false;
    skipBtn.hidden = !sequential();
    promptBox.hidden = !sequential();
    drawPrompt();
    renderAccess();
    if (sequential()) puzzle.words[0].listen();
  }

  function intro() {
    waiting = true;
    finished = false;
    puzzle = null;
    slots = [];
    tray = [];
    msg.textContent = "";
    endBox.replaceChildren();
    nextBox.replaceChildren();
    bar.hidden = true;
    promptBox.hidden = !needsStart;
    drawPrompt();
    renderAccess();
    const box = el("div", { className: "action-choose" });
    overlay.replaceChildren(el("div", { className: "action-card action-intro" }, albumBox(), box));
    if (needsStart) box.replaceChildren(el("button", { type: "button", className: "btn btn-big btn-go puzzle-start", textContent: t("▶ C'est parti !"), onclick: () => startRound(box) }));
    else startRound(box);
    resize(true);
  }

  raf = requestAnimationFrame(frame);
  // Pour les tests : l'état du puzzle.
  root.__puzzle = {
    state: () => ({ row, finished, waiting, left: slots.filter((s) => !s.placed).length }),
    // Où sont les pièces du bac et les cases ouvertes, en pixels du canvas (pour glisser une pièce dans les tests).
    spots: () => ({
      pieces: tray.filter((p) => !p.placed).map((p) => ({ v: String(p.v), x: p.hx, y: p.hy })),
      slots: activeSlots().map((s) => ({ v: String(s.v), x: geo.bx + (s.x0 + s.x1) / 2, y: geo.by + (s.y0 + s.y1) / 2 })),
    }),
  };
  intro();
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    delete root.__puzzle;
  };
}
