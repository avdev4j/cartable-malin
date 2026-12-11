/* La Fusée : un jeu de tir vu de dessus, dans un espace qui défile. Des rochers portent les réponses : ils descendent
   puis flottent devant la fusée en attendant qu'on tire sur le bon. Le bon rocher éclate et devient une planète.
   Des Bloups (petites créatures rondes) passent en vagues : on peut les chasser d'un tir, ils s'enfuient en
   étincelles et reviennent plus tard. Ils ne font jamais de mal.
   Un niveau = un secteur de l'espace (sa couleur, ses vagues) ; la dernière question du secteur sort d'un gros rocher. */

export const EN = {
  "Secteur {n} : {name}": "Sector {n}: {name}",
  "la nébuleuse violette": "the purple nebula",
  "le nuage bleu": "the blue cloud",
  "l'aurore verte": "the green aurora",
  "le soleil orange": "the orange sun",
};

export const LEVEL_SIZE = 4;
const SECTORS = [
  { name: "la nébuleuse violette", bg: ["#1d1650", "#3b2a7a"], glow: "rgba(190, 120, 255, .25)", bloup: "#ff8bd1" },
  { name: "le nuage bleu", bg: ["#0b1d4a", "#1f4f8f"], glow: "rgba(110, 200, 255, .25)", bloup: "#7cf0c8" },
  { name: "l'aurore verte", bg: ["#082a2a", "#145a48"], glow: "rgba(120, 255, 170, .22)", bloup: "#ffd166" },
  { name: "le soleil orange", bg: ["#2a1230", "#7a3420"], glow: "rgba(255, 170, 90, .25)", bloup: "#9be7ff" },
];
export const levelName = (t) => (level) => t("Secteur {n} : {name}", { n: level + 1, name: t(SECTORS[level % SECTORS.length].name) });

const hash = (i) => { const x = Math.sin(i * 91.7) * 43758.5453; return x - Math.floor(x); };

export function createFusee(api) {
  let W = 360, H = 400, time = 0;
  let ship = { x: 180, y: 340, vx: 0 };
  let bullets = [];
  let rocks = [];
  let bloups = [];
  let flying = []; // planètes qui partent vers la galaxie
  let boss = null;
  let reload = 0;
  let nextWave = 2;
  let scroll = 0;
  let shotsSeen = 0;
  const sector = () => SECTORS[api.level % SECTORS.length];

  function onQuestion() {
    const list = api.choices();
    const n = list.length;
    if (api.boss && !boss) boss = { x: W / 2, y: -100, r: Math.min(95, W * 0.22), hp: 0, cracks: [] };
    const from = boss && api.boss ? { x: boss.x, y: Math.max(40, boss.y) } : null;
    const order = list.map((_, i) => i).map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    rocks = order.map((idx, k) => {
      const c = list[idx];
      const tw = api.textWidth(ctx2d(), c, 30 * api.sizeFactor);
      const r = Math.max(34, Math.min(W / (2 * (n + 1)) - 6, tw / 2 + 20));
      const x = (W * (k + 1)) / (n + 1);
      return {
        idx, x: from ? from.x : x, home: x, y: from ? from.y : -r - k * 40, r, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 0.6,
        phase: Math.random() * 6, dim: false, gone: false, flash: 0, bump: 0, shape: Array.from({ length: 9 }, () => 0.82 + Math.random() * 0.3),
      };
    });
  }
  let measure = null;
  const ctx2d = () => (measure = measure || document.createElement("canvas").getContext("2d"));

  function onRight(i) {
    const r = rocks.find((x) => x.idx === i);
    if (r) {
      r.gone = true;
      api.fx.burst(r.x, r.y, ["#ffd32a", "#ffffff", "#8fd3ff", "#ff8bd1"], 40, 300);
      api.fx.shake(8);
      flying.push({ x: r.x, y: r.y, emoji: ["🪐", "🌍", "🌕", "🌎"][Math.floor(Math.random() * 4)], t: 0 });
    }
    for (const o of rocks) if (o !== r) o.leaving = true;
    if (boss && api.isLast && api.boss) {
      api.fx.burst(boss.x, boss.y, ["#b9a48c", "#8a7560", "#ffd32a", "#ffffff"], 60, 380);
      api.fx.shake(12);
      boss = null;
    }
  }
  function onWrong(i) {
    const r = rocks.find((x) => x.idx === i);
    if (r) { r.dim = true; r.flash = 0.4; r.bump = 1; api.fx.burst(r.x, r.y, ["#b8bccc", "#ffffff"], 10, 120); }
  }
  function onSkip() { for (const o of rocks) { o.leaving = true; } }

  function resize(w, h) {
    W = w; H = h;
    ship.x = Math.min(Math.max(ship.x, 30), w - 30);
    ship.y = h - 70;
  }

  function fire() {
    bullets.push({ x: ship.x, y: ship.y - 40, vy: -620 });
    if (!api.calm) api.fx.burst(ship.x, ship.y - 42, ["#fff6a8"], 3, 60);
  }

  function update(dt, w, h) {
    W = w; H = h; time += dt;
    const sp = api.speed;
    scroll += dt * 60 * sp;

    // La fusée : flèches, boutons, inclinaison, ou suivre le doigt (un peu au-dessus de lui, pour bien la voir).
    const minY = h * 0.5, maxY = h - 50;
    let ax = api.input.steer * 420;
    if (api.input.pointer) {
      ship.x += (api.input.pointer.x - ship.x) * Math.min(1, dt * 10);
      ship.y += (Math.max(minY, Math.min(maxY, api.input.pointer.y - 70)) - ship.y) * Math.min(1, dt * 10);
      ship.vx = 0;
    } else {
      ship.vx += (ax - ship.vx) * Math.min(1, dt * 8);
      ship.x += ship.vx * dt;
      ship.y += api.input.vy * 300 * dt;
    }
    ship.x = Math.max(28, Math.min(w - 28, ship.x));
    ship.y = Math.max(minY, Math.min(maxY, ship.y));

    // Tirs : une touche ou un toucher = un tir ; le bouton tenu tire en continu, sans aller trop vite.
    reload -= dt;
    while (shotsSeen < api.input.shots) { shotsSeen++; if (reload <= 0) { fire(); reload = 0.18; } }
    if (api.input.firing && reload <= 0) { fire(); reload = api.calm ? 0.45 : 0.3; }
    for (const b of bullets) b.y += b.vy * dt;
    bullets = bullets.filter((b) => b.y > -20 && !b.dead);

    // Les rochers descendent puis flottent devant la fusée et attendent.
    const hover = h * 0.3;
    for (const r of rocks) {
      r.rot += r.spin * dt * (api.calm ? 0.3 : 1);
      r.flash = Math.max(0, r.flash - dt);
      r.bump = Math.max(0, r.bump - dt * 2);
      if (r.leaving) { r.y += 260 * dt; r.x += (r.x < w / 2 ? -1 : 1) * 120 * dt; continue; }
      r.x += (r.home - r.x) * Math.min(1, dt * 1.5);
      const target = hover + Math.sin(time * 1.3 + r.phase) * (api.calm ? 0 : 14) - r.bump * 40;
      r.y += (r.y < target - 4 ? Math.max(40, 140 * sp) * dt : (target - r.y) * Math.min(1, dt * 2));
      if (!api.calm) r.x += Math.sin(time * 0.9 + r.phase) * 12 * dt;
    }
    rocks = rocks.filter((r) => !r.gone && r.y < h + 80 && r.x > -80 && r.x < w + 80);

    // Le gros rocher de fin de secteur.
    if (boss) {
      boss.y += (60 - boss.y) * Math.min(1, dt * 1.2);
      boss.x = w / 2 + Math.sin(time * 0.6) * (api.calm ? 0 : w * 0.18);
    }

    // Les Bloups arrivent en vagues et dansent.
    nextWave -= dt;
    if (nextWave <= 0 && bloups.length < 6) {
      const n = api.calm ? 3 : 5, dir = Math.random() < 0.5 ? 1 : -1, y0 = h * (0.12 + Math.random() * 0.12);
      for (let i = 0; i < n; i++) bloups.push({ x: dir > 0 ? -30 - i * 46 : w + 30 + i * 46, y0, y: y0, dir, t: i * 0.4, popped: false, hue: sector().bloup });
      nextWave = (api.calm ? 9 : 5) + Math.random() * 4;
    }
    for (const b of bloups) {
      b.t += dt;
      b.x += b.dir * 90 * sp * dt;
      b.y = b.y0 + Math.sin(b.t * 2.4) * 26;
    }
    bloups = bloups.filter((b) => !b.popped && b.x > -300 && b.x < w + 300);

    // Collisions des tirs.
    for (const s of bullets) {
      for (const b of bloups) {
        if (!b.popped && Math.hypot(s.x - b.x, s.y - b.y) < 22) {
          b.popped = true; s.dead = true;
          api.ctx.sfx.drop();
          api.fx.burst(b.x, b.y, [b.hue, "#ffffff", "#fff6a8"], 14, 160);
        }
      }
      if (s.dead) continue;
      for (const r of rocks) {
        if (r.leaving || r.gone) continue;
        if (Math.hypot(s.x - r.x, s.y - r.y) < r.r) {
          s.dead = true;
          if (r.dim) { r.bump = 0.6; api.fx.burst(s.x, s.y, ["#c9cbd6"], 5, 90); }
          else api.hit(r.idx);
          break;
        }
      }
      if (s.dead || !boss) continue;
      if (Math.hypot(s.x - boss.x, s.y - boss.y) < boss.r) {
        s.dead = true;
        boss.hp++;
        if (boss.cracks.length < 8 && boss.hp % 3 === 0) boss.cracks.push(Math.random() * Math.PI * 2);
        api.fx.burst(s.x, s.y, ["#b9a48c", "#8a7560", "#fff6a8"], 6, 140);
      }
    }
    // Un Bloup qui touche la fusée rebondit, c'est tout.
    for (const b of bloups) if (!b.popped && Math.hypot(ship.x - b.x, ship.y - b.y) < 34) { b.y0 -= 40; b.dir *= -1; }

    for (const f of flying) f.t += dt;
    flying = flying.filter((f) => f.t < 1.2);
  }

  // ---------- Dessin ----------
  function background(g, w, h) {
    const S = sector();
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, S.bg[0]); bg.addColorStop(1, S.bg[1]);
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const glow = g.createRadialGradient(w * 0.3, h * 0.3, 10, w * 0.3, h * 0.3, w * 0.7);
    glow.addColorStop(0, S.glow); glow.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    for (let layer = 1; layer <= 3; layer++) {
      g.fillStyle = layer === 3 ? "#ffffff" : layer === 2 ? "#d6d9ff" : "#8f93c9";
      for (let i = 0; i < 26; i++) {
        const x = hash(i * 7 + layer) * w;
        const y = ((hash(i * 13 + layer * 5) * h + scroll * layer * 0.6) % h);
        const s = layer * 0.7;
        g.fillRect(x, y, s, s);
      }
    }
  }

  function rock(g, r) {
    g.save();
    g.translate(r.x, r.y);
    g.rotate(r.rot);
    g.fillStyle = r.dim ? "#6d6f80" : r.flash > 0 ? "#e6e7ee" : "#b9a48c";
    g.strokeStyle = r.dim ? "#4d4f60" : "#8a7560";
    g.lineWidth = 4;
    g.beginPath();
    r.shape.forEach((k, i) => { const a = (i / r.shape.length) * Math.PI * 2; const px = Math.cos(a) * r.r * k, py = Math.sin(a) * r.r * k; if (i) g.lineTo(px, py); else g.moveTo(px, py); });
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "rgba(0,0,0,.12)";
    g.beginPath(); g.arc(-r.r * 0.35, -r.r * 0.3, r.r * 0.16, 0, Math.PI * 2); g.arc(r.r * 0.4, r.r * 0.35, r.r * 0.12, 0, Math.PI * 2); g.fill();
    g.restore();
    // Une plaque claire sous le texte, pour bien lire.
    g.fillStyle = r.dim ? "rgba(220, 221, 230, .7)" : "rgba(255, 250, 238, .92)";
    g.beginPath(); g.ellipse(r.x, r.y, r.r * 0.8, r.r * 0.52, 0, 0, Math.PI * 2); g.fill();
    const c = api.choices()[r.idx];
    if (c) {
      const size = Math.min(34 * api.sizeFactor, (r.r * 1.45) / Math.max(1, api.textWidth(g, c, 100) / 100));
      api.drawChoice(g, c, r.x, r.y + 1, size, { dim: r.dim });
    }
  }

  function drawBoss(g) {
    g.save();
    g.translate(boss.x, boss.y);
    g.rotate(time * 0.15);
    g.fillStyle = "#9c8770"; g.strokeStyle = "#6e5c48"; g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, k = 0.86 + hash(i + 50) * 0.2; const px = Math.cos(a) * boss.r * k, py = Math.sin(a) * boss.r * k; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = "#ffd32a"; g.lineWidth = 3;
    for (const a of boss.cracks) { g.beginPath(); g.moveTo(Math.cos(a) * boss.r * 0.2, Math.sin(a) * boss.r * 0.2); g.lineTo(Math.cos(a + 0.3) * boss.r * 0.6, Math.sin(a + 0.3) * boss.r * 0.6); g.lineTo(Math.cos(a) * boss.r * 0.9, Math.sin(a) * boss.r * 0.9); g.stroke(); }
    g.restore();
    // Deux yeux endormis : c'est un gros rocher paresseux, pas un monstre.
    g.strokeStyle = "#3b2f25"; g.lineWidth = 4;
    for (const s of [-1, 1]) { g.beginPath(); g.arc(boss.x + s * boss.r * 0.3, boss.y - boss.r * 0.05, boss.r * 0.12, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
  }

  function bloup(g, b) {
    const s = 18 + Math.sin(b.t * 6) * (api.calm ? 0 : 1.5);
    g.fillStyle = b.hue;
    g.beginPath(); g.ellipse(b.x, b.y, s, s * 0.85, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath(); g.arc(b.x - 6, b.y - 3, 5, 0, Math.PI * 2); g.arc(b.x + 6, b.y - 3, 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#2d3047";
    g.beginPath(); g.arc(b.x - 6 + b.dir * 1.5, b.y - 3, 2.4, 0, Math.PI * 2); g.arc(b.x + 6 + b.dir * 1.5, b.y - 3, 2.4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#2d3047"; g.lineWidth = 2; g.beginPath(); g.arc(b.x, b.y + 4, 4, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
  }

  function rocket(g) {
    const lean = Math.max(-0.35, Math.min(0.35, ship.vx / 1200 + api.input.steer * 0.12));
    g.save();
    g.translate(ship.x, ship.y);
    g.rotate(lean);
    const fl = api.calm ? 1 : 0.8 + Math.random() * 0.4;
    g.fillStyle = "#ffb03b"; g.beginPath(); g.moveTo(-9, 22); g.lineTo(0, 22 + 22 * fl); g.lineTo(9, 22); g.fill();
    g.fillStyle = "#ff6b4a";
    g.beginPath(); g.moveTo(-14, 4); g.lineTo(-26, 26); g.lineTo(-12, 20); g.fill();
    g.beginPath(); g.moveTo(14, 4); g.lineTo(26, 26); g.lineTo(12, 20); g.fill();
    g.fillStyle = "#f4f6ff"; g.strokeStyle = "#6c5ce7"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -38); g.bezierCurveTo(16, -24, 17, 0, 14, 22); g.lineTo(-14, 22); g.bezierCurveTo(-17, 0, -16, -24, 0, -38); g.fill(); g.stroke();
    g.fillStyle = "#7fd3ff"; g.beginPath(); g.arc(0, -12, 7, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  }

  function draw(g, w, h) {
    W = w; H = h;
    background(g, w, h);
    if (boss) drawBoss(g);
    for (const b of bloups) bloup(g, b);
    for (const r of rocks) rock(g, r);
    g.fillStyle = "#fff6a8";
    for (const s of bullets) { g.beginPath(); g.ellipse(s.x, s.y, 3, 9, 0, 0, Math.PI * 2); g.fill(); }
    if (!api.calm) {
      // Ligne de visée : aide à voir quel rocher on va toucher.
      g.strokeStyle = "rgba(255, 246, 168, .18)"; g.setLineDash([6, 10]); g.lineWidth = 2;
      g.beginPath(); g.moveTo(ship.x, ship.y - 44); g.lineTo(ship.x, 0); g.stroke(); g.setLineDash([]);
    }
    rocket(g);
    for (const f of flying) {
      const p = f.t / 1.2;
      g.globalAlpha = 1 - p * 0.6;
      g.font = `${Math.round(42 - p * 22)}px sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(f.emoji, f.x + (24 - f.x) * p, f.y + (24 - f.y) * p);
      g.globalAlpha = 1;
    }
  }

  return { update, draw, resize, onQuestion, onRight, onWrong, onSkip };
}
