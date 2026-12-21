/* La Route : une course vue de derrière la voiture, sur une route avec des virages, des côtes et un décor qui défile.
   Ce fichier tient les règles du jeu et la piste. L'image est en 3D (course3d.js, WebGL), chargée à part ;
   tant qu'elle n'est pas là, ou si l'appareil ne sait pas faire de 3D, la route est dessinée ici en 2D.
   Des portiques portent les réponses : on passe sous le bon. La voiture ralentit toute seule avant chaque portique
   pour laisser le temps de lire. Plots et flaques ralentissent la voiture, sans jamais l'abîmer.
   Un niveau = un paysage (forêt, plage, montagne, nuit), qui change tous les 3 mots ou calculs. */

export const EN = {
  "Niveau {n} : {name}": "Level {n}: {name}",
  "la nuit": "the night",
};

export const LEVEL_SIZE = 3;
const LANDS = [
  { name: "la forêt", sky: ["#8fd3ff", "#e6f7ff"], far: "#6fae6a", near: "#4e9a55", grass: ["#5cb85c", "#52ab52"], rumble: ["#ffffff", "#d64541"], road: ["#6b6f80", "#666a7b"], lane: "#ffffff", deco: "pine" },
  { name: "la plage", sky: ["#5fc2ff", "#fff1c9"], far: "#2f9bd6", near: "#f2d398", grass: ["#f2d398", "#ead08c"], rumble: ["#ffffff", "#2f9bd6"], road: ["#7a7e8f", "#74788a"], lane: "#fffbe6", deco: "palm" },
  { name: "la montagne", sky: ["#9ec9ff", "#eef4ff"], far: "#8e9bb3", near: "#6f9a55", grass: ["#7cb342", "#74a83e"], rumble: ["#ffffff", "#6c5ce7"], road: ["#62667a", "#5d6175"], lane: "#ffffff", deco: "rock" },
  { name: "la nuit", sky: ["#0c1240", "#2b2f6e"], far: "#1c2456", near: "#1f3b2a", grass: ["#24482f", "#20412a"], rumble: ["#ffd32a", "#2d3047"], road: ["#3c3f52", "#383b4d"], lane: "#ffd32a", deco: "lamp" },
];
export const levelName = (t) => (level) => t("Niveau {n} : {name}", { n: level + 1, name: t(LANDS[level % LANDS.length].name) });

const SEG = 200;           // longueur d'un segment de route
const ROAD = 2000;         // demi-largeur de la route
const CAM_H = 1000;        // hauteur de la caméra
const DEPTH = 1 / Math.tan((100 / 2) * Math.PI / 180);
const DRAW = 160;          // segments dessinés devant
const PLAYER_Z = CAM_H * DEPTH;
const MAX = 5200;          // vitesse la plus rapide (réglage « Rapide »)

// ---------- La piste : une boucle de virages et de côtes qui revient à plat ----------
const segs = [];
const lastY = () => (segs.length ? segs[segs.length - 1].y2 : 0);
const easeIn = (a, b, p) => a + (b - a) * p * p;
const easeInOut = (a, b, p) => a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);
function addRoad(enter, hold, leave, curve, hill) {
  const y0 = lastY(), y1 = y0 + hill * SEG, total = enter + hold + leave;
  for (let n = 0; n < enter; n++) segs.push({ curve: easeIn(0, curve, n / enter), y1: lastY(), y2: easeInOut(y0, y1, (n + 1) / total) });
  for (let n = 0; n < hold; n++) segs.push({ curve, y1: lastY(), y2: easeInOut(y0, y1, (enter + n + 1) / total) });
  for (let n = 0; n < leave; n++) segs.push({ curve: easeInOut(curve, 0, n / leave), y1: lastY(), y2: easeInOut(y0, y1, (enter + hold + n + 1) / total) });
}
[[20, 20, 20, 0, 0], [25, 30, 25, 2.5, 0], [25, 25, 25, 0, 18], [20, 30, 20, -3, 0], [25, 25, 25, 0, -18], [20, 25, 20, 2, 10],
 [20, 20, 20, -2, 0], [25, 30, 25, 3, -10], [30, 30, 30, 0, 14], [20, 30, 20, -3.5, 0], [20, 20, 20, 0, 0]].forEach((r) => addRoad(...r));
addRoad(25, 0, 25, 0, -lastY() / SEG);
const N = segs.length;
const seg = (i) => segs[((i % N) + N) % N];
const hash = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };

export function createCourse(api) {
  let pos = 0, speed = 0, playerX = 0, sky = 0, boost = 0, slow = 0, wobble = 0, time = 0, respawn = 0;
  let gate = null;
  let obstacles = [];
  let nextObstacle = 40 * SEG;
  const land = () => LANDS[api.level % LANDS.length];
  // La vue 3D arrive un instant après le début (gros fichier, chargé seulement ici). Sans elle, on dessine en 2D.
  let view = null, closed = false;
  if (api.canvas) {
    import("./course3d.js").then((m) => {
      if (closed) return;
      view = m.createView3D({ canvas2d: api.canvas, api, lands: LANDS, track: { SEG, ROAD, PLAYER_Z, MAX, N, seg, hash }, onLost: () => { if (view) { view.destroy(); view = null; } } });
    }).catch(() => { /* pas de 3D : la 2D reste */ });
  }
  const state = {
    get pos() { return pos; }, get speed() { return speed; }, get playerX() { return playerX; }, get sky() { return sky; },
    get boost() { return boost; }, get wobble() { return wobble; }, get time() { return time; },
    get gate() { return gate; }, get obstacles() { return obstacles; }, get level() { return api.level; },
  };
  // Où partent les étincelles : sur la voiture, là où elle est à l'écran.
  const carAt = (dy) => (view ? view.carScreen : { x: W / 2, y: H - dy });
  let lastDt = 0;
  const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

  function onQuestion() {
    const n = api.choices().length;
    const xs = n >= 3 ? [-0.66, 0, 0.66] : n === 2 ? [-0.45, 0.45] : [0];
    const order = shuffle(api.choices().map((_, i) => i));
    gate = { z: pos + PLAYER_Z + 55 * SEG, lanes: order.map((idx, k) => ({ idx, x: xs[k] })), done: false, result: null, qid: api.questionId };
    // Pas d'obstacle juste avant ou juste après le portique : on doit pouvoir le viser tranquillement.
    obstacles = obstacles.filter((o) => Math.abs(o.z - gate.z) > 22 * SEG);
  }
  function onRight() {
    if (gate) gate.result = "right";
    boost = api.calm ? 0.6 : 1.4;
    api.fx.burst(carAt(60).x, carAt(60).y, ["#ffd32a", "#ff9f43", "#2ecc71", "#ffffff"], 30, 320);
    api.fx.shake(5);
  }
  function onWrong() {
    if (gate) gate.result = "wrong";
    api.fx.burst(carAt(50).x, carAt(50).y, ["#b8bccc", "#8fd3ff", "#ffffff"], 16, 160);
    wobble = 0.5;
    respawn = 0.9;
  }
  function onSkip() { if (gate) { gate.done = true; gate.result = "skip"; } }

  let W = 360, H = 400;
  function update(dt, w, h) {
    W = w; H = h; time += dt; lastDt = dt;
    const top = MAX * api.speed;
    let target = top;
    if (gate && !gate.done) {
      const d = gate.z - (pos + PLAYER_Z);
      if (d < 32 * SEG) target = top * (api.calm ? 0.38 : 0.48);
    }
    if (boost > 0) { target *= 1.35; boost -= dt; }
    if (Math.abs(playerX) > 1.05) target *= 0.55;
    if (slow > 0) { target *= 0.5; slow -= dt; }
    speed += (target - speed) * Math.min(1, dt * 1.6);
    pos += speed * dt;
    const pct = speed / MAX;

    // Pilotage : flèches, boutons, inclinaison, ou le doigt (la voiture va vers lui).
    playerX += api.input.steer * dt * 1.7 * (0.45 + pct);
    if (api.input.pointer) {
      const want = (api.input.pointer.x / w - 0.5) * 2.6;
      playerX += Math.max(-1, Math.min(1, want - playerX)) * dt * 3.2;
    }
    const s = seg(Math.floor((pos + PLAYER_Z) / SEG));
    playerX -= s.curve * pct * dt * 0.28; // les virages poussent un peu vers l'extérieur
    playerX = Math.max(-1.5, Math.min(1.5, playerX));
    sky += s.curve * pct * dt * 0.012;
    wobble = Math.max(0, wobble - dt);

    // Le portique.
    if (gate && !gate.done && pos + PLAYER_Z >= gate.z) {
      gate.done = true;
      let best = gate.lanes[0];
      for (const l of gate.lanes) if (Math.abs(playerX - l.x) < Math.abs(playerX - best.x)) best = l;
      gate.result = api.hit(best.idx);
      // Repasser sous un panneau déjà grisé ne prévient pas onWrong : sans ça, plus aucun portique ne reviendrait.
      if (gate.result === "wrong" && respawn <= 0) respawn = 0.9;
    }
    if (respawn > 0) { respawn -= dt; if (respawn <= 0) api.missed(); }
    if (gate && gate.done && gate.z < pos - 4 * SEG && gate.qid !== api.questionId) gate = null;

    // Obstacles.
    if (pos + 90 * SEG > nextObstacle) {
      const z = nextObstacle;
      if (!gate || Math.abs(z - gate.z) > 22 * SEG) {
        const types = api.level % LANDS.length === 1 ? ["puddle", "crab"] : api.level % LANDS.length === 0 ? ["cone", "log"] : ["cone", "puddle"];
        obstacles.push({ z, x: [-0.66, 0, 0.66][Math.floor(Math.random() * 3)], type: types[Math.floor(Math.random() * types.length)], hit: false });
      }
      nextObstacle += (api.calm ? 55 : 30 + Math.random() * 25) * SEG;
    }
    for (const o of obstacles) {
      if (!o.hit && pos + PLAYER_Z >= o.z && pos + PLAYER_Z < o.z + SEG * 2) {
        o.hit = true;
        if (Math.abs(playerX - o.x) < 0.3) {
          slow = 0.8; wobble = 0.6;
          api.ctx.sfx.drop();
          api.fx.burst(carAt(50).x, carAt(50).y, o.type === "puddle" ? ["#8fd3ff", "#4aa3df", "#ffffff"] : ["#ff9f43", "#ffd32a", "#8a5a2b"], 14, 180);
          api.fx.shake(7);
        }
      }
    }
    obstacles = obstacles.filter((o) => o.z > pos - 2 * SEG);
  }

  // ---------- Dessin ----------
  function background(g, w, h) {
    const L = land();
    const sk = g.createLinearGradient(0, 0, 0, h * 0.6);
    sk.addColorStop(0, L.sky[0]); sk.addColorStop(1, L.sky[1]);
    g.fillStyle = sk; g.fillRect(0, 0, w, h);
    const k = api.level % LANDS.length;
    if (k === 3) {
      g.fillStyle = "#ffffff";
      for (let i = 0; i < 40; i++) { const x = ((hash(i) * w * 2 - sky * 200) % w + w) % w; g.fillRect(x, hash(i + 99) * h * 0.4, 2, 2); }
      g.fillStyle = "#fff6c8"; g.beginPath(); g.arc(w * 0.78, h * 0.14, 22, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = "rgba(255, 236, 140, .95)"; g.beginPath(); g.arc(w * 0.8, h * 0.13, 26, 0, Math.PI * 2); g.fill();
    }
    const horizon = h * 0.5;
    if (k === 1) { g.fillStyle = L.far; g.fillRect(0, horizon - 26, w, 60); }
    else if (k === 2) {
      g.fillStyle = L.far;
      for (let i = -1; i < 6; i++) {
        const x = (((i * 170 - sky * 300) % (w + 340)) + w + 340) % (w + 340) - 170;
        g.beginPath(); g.moveTo(x - 110, horizon + 10); g.lineTo(x, horizon - 120 - (i % 2) * 40); g.lineTo(x + 110, horizon + 10); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(x - 28, horizon - 90 - (i % 2) * 30); g.lineTo(x, horizon - 120 - (i % 2) * 40); g.lineTo(x + 28, horizon - 90 - (i % 2) * 30); g.fill();
        g.fillStyle = L.far;
      }
    } else {
      g.fillStyle = L.far;
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, horizon - 30 - Math.sin((x + sky * 400) / 70) * 18 - Math.sin((x + sky * 400) / 31) * 6);
      g.lineTo(w, h); g.fill();
    }
    g.fillStyle = L.near;
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, horizon - 6 - Math.sin((x + sky * 800) / 90) * 10);
    g.lineTo(w, h); g.fill();
  }

  const poly = (g, x1, y1, x2, y2, x3, y3, x4, y4, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4); g.closePath(); g.fill(); };

  function deco(g, type, x, y, k, night) {
    // k : pixels par unité du monde à cette distance.
    const s = k * 900;
    if (s < 2) return;
    if (type === "pine") {
      g.fillStyle = "#7a4e2a"; g.fillRect(x - s * 0.06, y - s * 0.3, s * 0.12, s * 0.3);
      g.fillStyle = "#2e7d32";
      for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(x - s * (0.38 - j * 0.08), y - s * (0.25 + j * 0.3)); g.lineTo(x, y - s * (0.75 + j * 0.3)); g.lineTo(x + s * (0.38 - j * 0.08), y - s * (0.25 + j * 0.3)); g.fill(); }
    } else if (type === "palm") {
      g.strokeStyle = "#8a5a2b"; g.lineWidth = Math.max(1, s * 0.07);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + s * 0.15, y - s * 0.6, x + s * 0.05, y - s * 1.1); g.stroke();
      g.fillStyle = "#2e9d4a";
      for (let j = 0; j < 5; j++) { const a = -Math.PI / 2 + (j - 2) * 0.6; g.beginPath(); g.ellipse(x + s * 0.05 + Math.cos(a) * s * 0.3, y - s * 1.1 + Math.sin(a) * s * 0.12 + s * 0.08, s * 0.32, s * 0.08, a, 0, Math.PI * 2); g.fill(); }
    } else if (type === "rock") {
      g.fillStyle = "#8d8f9c"; g.beginPath(); g.moveTo(x - s * 0.4, y); g.lineTo(x - s * 0.25, y - s * 0.4); g.lineTo(x + s * 0.1, y - s * 0.5); g.lineTo(x + s * 0.4, y); g.fill();
      g.fillStyle = "#a9abb8"; g.beginPath(); g.moveTo(x - s * 0.25, y - s * 0.4); g.lineTo(x + s * 0.1, y - s * 0.5); g.lineTo(x, y - s * 0.2); g.fill();
    } else if (type === "lamp") {
      g.fillStyle = "#555a70"; g.fillRect(x - s * 0.03, y - s * 1.1, s * 0.06, s * 1.1);
      g.fillStyle = night ? "rgba(255, 220, 120, .35)" : "transparent"; g.beginPath(); g.arc(x, y - s * 1.1, s * 0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffe08a"; g.beginPath(); g.arc(x, y - s * 1.1, s * 0.09, 0, Math.PI * 2); g.fill();
    }
  }

  function obstacle(g, o, x, y, k) {
    const s = k * 500;
    if (s < 2) return;
    if (o.type === "cone") {
      g.fillStyle = "#ff7a1a"; g.beginPath(); g.moveTo(x - s * 0.3, y); g.lineTo(x, y - s * 0.8); g.lineTo(x + s * 0.3, y); g.fill();
      g.fillStyle = "#ffffff"; g.fillRect(x - s * 0.17, y - s * 0.42, s * 0.34, s * 0.1);
    } else if (o.type === "puddle") {
      g.fillStyle = "rgba(90, 170, 230, .85)"; g.beginPath(); g.ellipse(x, y - s * 0.05, s * 0.55, s * 0.14, 0, 0, Math.PI * 2); g.fill();
    } else if (o.type === "log") {
      g.fillStyle = "#8a5a2b"; g.fillRect(x - s * 0.5, y - s * 0.22, s, s * 0.22);
      g.fillStyle = "#c48a4f"; g.beginPath(); g.ellipse(x + s * 0.5, y - s * 0.11, s * 0.06, s * 0.11, 0, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = "#e8553d"; g.beginPath(); g.ellipse(x, y - s * 0.15, s * 0.3, s * 0.18, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffffff"; g.beginPath(); g.arc(x - s * 0.1, y - s * 0.34, s * 0.06, 0, Math.PI * 2); g.arc(x + s * 0.1, y - s * 0.34, s * 0.06, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#2d3047"; g.beginPath(); g.arc(x - s * 0.1, y - s * 0.34, s * 0.03, 0, Math.PI * 2); g.arc(x + s * 0.1, y - s * 0.34, s * 0.03, 0, Math.PI * 2); g.fill();
    }
  }

  function drawGate(g, x, y, k, w) {
    const post = 1.18 * ROAD * k;
    const beamY = y - 1500 * k;
    if (1500 * k < 3) return;
    g.fillStyle = "#4b3cc4";
    g.fillRect(x - post - 40 * k, beamY, 80 * k, 1500 * k);
    g.fillRect(x + post - 40 * k, beamY, 80 * k, 1500 * k);
    g.fillRect(x - post, beamY, post * 2, 90 * k);
    for (const l of gate.lanes) {
      const c = api.choices()[l.idx];
      if (!c) continue;
      const px = x + l.x * ROAD * k;
      const pw = 0.56 * ROAD * k, ph = 560 * k;
      const top = beamY + 90 * k;
      const isRight = gate.result === "right" && c.ok;
      const dim = api.isWrong(l.idx);
      g.fillStyle = isRight ? "#dcfce7" : dim ? "#d9dae2" : "#fff8e1";
      g.strokeStyle = isRight ? "#1e9e55" : dim ? "#9a9cab" : "#ff9f43";
      g.lineWidth = Math.max(1, 40 * k);
      roundRect(g, px - pw / 2, top, pw, ph, 60 * k);
      g.fill(); g.stroke();
      const size = Math.min(ph * 0.62, (pw * 0.86) / Math.max(1, api.textWidth(g, c, 100) / 100)) * api.sizeFactor;
      if (size > 6) api.drawChoice(g, c, px, top + ph / 2, Math.min(size, ph * 0.75), { dim });
    }
  }

  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  function car(g, w, h) {
    const cw = Math.min(150, w * 0.3), ch = cw * 0.55;
    const bob = api.calm ? 0 : Math.sin(time * 18) * (speed / MAX) * 1.5;
    const lean = (api.input.steer + (api.input.pointer ? 0.0 : 0)) * 0.06 + (wobble > 0 && !api.calm ? Math.sin(time * 40) * 0.08 : 0);
    const cx = w / 2, cy = h - ch / 2 - 14 + bob;
    g.save();
    g.translate(cx, cy); g.rotate(lean);
    g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(0, ch * 0.5, cw * 0.55, ch * 0.14, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#2d3047"; roundRect(g, -cw * 0.5, ch * 0.05, cw * 0.18, ch * 0.42, 6); g.fill(); roundRect(g, cw * 0.32, ch * 0.05, cw * 0.18, ch * 0.42, 6); g.fill();
    g.fillStyle = "#ff6b4a"; roundRect(g, -cw * 0.46, -ch * 0.2, cw * 0.92, ch * 0.62, 14); g.fill();
    g.fillStyle = "#e5533a"; roundRect(g, -cw * 0.3, -ch * 0.55, cw * 0.6, ch * 0.42, 12); g.fill();
    g.fillStyle = "#bfe9ff"; roundRect(g, -cw * 0.24, -ch * 0.48, cw * 0.48, ch * 0.28, 8); g.fill();
    g.fillStyle = "#ffd32a"; g.fillRect(-cw * 0.05, -ch * 0.15, cw * 0.1, ch * 0.5);
    g.fillStyle = boost > 0 ? "#fff6a8" : "#c0392b"; roundRect(g, -cw * 0.42, ch * 0.02, cw * 0.16, ch * 0.12, 4); g.fill(); roundRect(g, cw * 0.26, ch * 0.02, cw * 0.16, ch * 0.12, 4); g.fill();
    if (boost > 0 && !api.calm) {
      g.fillStyle = "rgba(255, 176, 59, .9)";
      for (const sx of [-0.25, 0.25]) { g.beginPath(); g.moveTo(cw * sx - 6, ch * 0.42); g.lineTo(cw * sx, ch * (0.62 + Math.random() * 0.25)); g.lineTo(cw * sx + 6, ch * 0.42); g.fill(); }
    }
    g.restore();
  }

  function speedLines(g, w, h) {
    if (boost > 0 && !api.calm) {
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const a = hash(i + Math.floor(time * 20)) * Math.PI * 2;
        const r0 = 60 + hash(i * 3 + Math.floor(time * 20)) * 80;
        g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * r0, h * 0.5 + Math.sin(a) * r0 * 0.6); g.lineTo(w / 2 + Math.cos(a) * (r0 + 70), h * 0.5 + Math.sin(a) * (r0 + 70) * 0.6); g.stroke();
      }
    }
  }

  function draw(g, w, h) {
    W = w; H = h;
    if (view) {
      // La 3D est dessinée dessous, dans son propre canvas. Celui-ci ne garde que les étincelles et les traits de vitesse.
      g.clearRect(-30, -30, w + 60, h + 60);
      view.render(state, w, h, lastDt);
      lastDt = 0; // en pause, update() ne tourne plus : la voiture ne doit plus bouger
      speedLines(g, w, h);
      return;
    }
    background(g, w, h);
    const L = land();
    const night = api.level % LANDS.length === 3;
    const base = Math.floor(pos / SEG);
    const basePct = (pos % SEG) / SEG;
    const pIdx = Math.floor((pos + PLAYER_Z) / SEG);
    const ps = seg(pIdx);
    const playerY = ps.y1 + (ps.y2 - ps.y1) * (((pos + PLAYER_Z) % SEG) / SEG);
    const camY = playerY + CAM_H;
    let maxy = h, x = 0, dx = -(seg(base).curve * basePct);
    const drawn = [];
    for (let n = 0; n < DRAW; n++) {
      const i = base + n;
      const s = seg(i);
      const z1 = i * SEG - pos, z2 = (i + 1) * SEG - pos;
      const cx1 = playerX * ROAD - x, cx2 = playerX * ROAD - x - dx;
      x += dx; dx += s.curve;
      if (z1 <= DEPTH) continue;
      const k1 = DEPTH / z1, k2 = DEPTH / z2;
      const X1 = w / 2 - k1 * cx1 * w / 2, Y1 = h / 2 - k1 * (s.y1 - camY) * h / 2, R1 = k1 * ROAD * w / 2;
      const X2 = w / 2 - k2 * cx2 * w / 2, Y2 = h / 2 - k2 * (s.y2 - camY) * h / 2, R2 = k2 * ROAD * w / 2;
      drawn.push({ i, X1, Y1, k: k1 * w / 2, clip: maxy });
      if (Y2 >= Y1 || Y2 >= maxy) continue;
      const alt = Math.floor(i / 3) % 2;
      g.fillStyle = L.grass[alt]; g.fillRect(0, Y2, w, Y1 - Y2 + 1);
      const r1 = R1 / 6, r2 = R2 / 6;
      // Un pixel de recouvrement entre deux segments : pas de fine ligne d'herbe à travers la route.
      const B = Y1 + 1;
      poly(g, X1 - R1 - r1, B, X1 - R1, B, X2 - R2, Y2, X2 - R2 - r2, Y2, L.rumble[alt]);
      poly(g, X1 + R1 + r1, B, X1 + R1, B, X2 + R2, Y2, X2 + R2 + r2, Y2, L.rumble[alt]);
      poly(g, X1 - R1, B, X1 + R1, B, X2 + R2, Y2, X2 - R2, Y2, L.road[alt]);
      if (alt) {
        const l1 = R1 / 40, l2 = R2 / 40;
        for (const f of [-1 / 3, 1 / 3]) poly(g, X1 + R1 * 2 * f - l1, Y1, X1 + R1 * 2 * f + l1, Y1, X2 + R2 * 2 * f + l2, Y2, X2 + R2 * 2 * f - l2, Y2, L.lane);
      }
      maxy = Y2;
    }
    // Décor, obstacles et portique, du plus loin au plus près, cachés derrière les côtes.
    for (let j = drawn.length - 1; j >= 0; j--) {
      const d = drawn[j];
      g.save();
      g.beginPath(); g.rect(0, 0, w, d.clip); g.clip();
      if (d.i % 3 === 0) {
        const side = hash(d.i) < 0.5 ? -1 : 1;
        const off = side * (1.45 + hash(d.i + 7) * 1.4);
        deco(g, L.deco, d.X1 + off * ROAD * d.k, d.Y1, d.k, night);
        if (hash(d.i + 3) < 0.4) deco(g, L.deco, d.X1 - off * ROAD * d.k * 1.1, d.Y1, d.k, night);
      }
      for (const o of obstacles) if (Math.floor(o.z / SEG) === d.i) obstacle(g, o, d.X1 + o.x * ROAD * d.k, d.Y1, d.k);
      if (gate && Math.floor(gate.z / SEG) === d.i) drawGate(g, d.X1, d.Y1, d.k, w);
      g.restore();
    }
    speedLines(g, w, h);
    if (night) { g.fillStyle = "rgba(255, 240, 180, .12)"; g.beginPath(); g.moveTo(w / 2 - 40, h - 40); g.lineTo(w / 2 - 160, h * 0.55); g.lineTo(w / 2 + 160, h * 0.55); g.lineTo(w / 2 + 40, h - 40); g.fill(); }
    car(g, w, h);
  }

  function destroy() { closed = true; if (view) { view.destroy(); view = null; } }

  return { update, draw, onQuestion, onRight, onWrong, onSkip, destroy };
}
