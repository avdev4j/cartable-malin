/* Les images des puzzles de La Récré, dessinées par le code (pas de fichier image, rien venu d'un autre site).
   Chaque image est une fonction paint(g, w, h, r) : g le contexte 2D, w × h la taille, r un tirage au sort
   qui donne toujours la même image pour la même graine (l'album redessine les puzzles finis). */

/** Tirage au sort reproductible (mulberry32) : même graine, même suite de nombres entre 0 et 1. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const sky = (g, w, h, top, bottom, upto = 1) => {
  const gr = g.createLinearGradient(0, 0, 0, h * upto);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bottom);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h * upto);
};
const disc = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
const cloud = (g, x, y, s, color = "#ffffff") => {
  disc(g, x, y, s * 0.5, color);
  disc(g, x + s * 0.45, y - s * 0.2, s * 0.55, color);
  disc(g, x + s * 0.95, y, s * 0.45, color);
  g.fillStyle = color;
  g.fillRect(x, y - s * 0.05, s * 0.95, s * 0.5);
};
const sun = (g, x, y, r) => {
  g.strokeStyle = "#ffd84d";
  g.lineWidth = Math.max(2, r * 0.12);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25);
    g.lineTo(x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r * 1.6);
    g.stroke();
  }
  disc(g, x, y, r, "#ffd84d");
};
const hill = (g, w, h, y, amp, color, phase = 0) => {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += w / 24) g.lineTo(x, y + Math.sin(x / w * Math.PI * 2 + phase) * amp);
  g.lineTo(w, h);
  g.closePath();
  g.fill();
};
const pine = (g, x, y, s, color = "#2f7d4a") => {
  g.fillStyle = "#7a4e2d";
  g.fillRect(x - s * 0.06, y - s * 0.2, s * 0.12, s * 0.2);
  g.fillStyle = color;
  for (let i = 0; i < 3; i++) {
    const yy = y - s * 0.15 - i * s * 0.26;
    const ww = s * (0.42 - i * 0.1);
    g.beginPath(); g.moveTo(x - ww, yy); g.lineTo(x + ww, yy); g.lineTo(x, yy - s * 0.42); g.closePath(); g.fill();
  }
};
const flower = (g, x, y, s, color) => {
  g.strokeStyle = "#3f9b4f"; g.lineWidth = Math.max(1, s * 0.15);
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - s * 1.6); g.stroke();
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; disc(g, x + Math.cos(a) * s * 0.45, y - s * 1.6 + Math.sin(a) * s * 0.45, s * 0.38, color); }
  disc(g, x, y - s * 1.6, s * 0.3, "#ffd84d");
};
const pick = (r, list) => list[Math.floor(r() * list.length)];

/* Les images. name : le nom montré dans l'album (traduit dans l'export EN de puzzle.js). */
export const SCENES = [
  {
    name: "La mer",
    paint(g, w, h, r) {
      sky(g, w, h, "#7cc8ff", "#d8f1ff", 0.6);
      sun(g, w * (0.12 + r() * 0.15), h * 0.18, h * 0.08);
      for (let i = 0; i < 3; i++) cloud(g, w * (0.35 + i * 0.22 + r() * 0.05), h * (0.12 + r() * 0.15), h * 0.11);
      const sea = g.createLinearGradient(0, h * 0.55, 0, h);
      sea.addColorStop(0, "#2e86de"); sea.addColorStop(1, "#1b4f9c");
      g.fillStyle = sea; g.fillRect(0, h * 0.55, w, h * 0.45);
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = Math.max(1.5, h * 0.008);
      for (let row = 0; row < 5; row++) {
        const y = h * (0.62 + row * 0.08);
        for (let x = (row % 2) * w * 0.06; x < w; x += w * 0.12) { g.beginPath(); g.arc(x, y, w * 0.025, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      }
      // Le voilier
      const bx = w * (0.5 + r() * 0.2), by = h * 0.66;
      g.fillStyle = "#c0392b";
      g.beginPath(); g.moveTo(bx - w * 0.12, by); g.lineTo(bx + w * 0.12, by); g.lineTo(bx + w * 0.08, by + h * 0.07); g.lineTo(bx - w * 0.08, by + h * 0.07); g.closePath(); g.fill();
      g.fillStyle = "#5d4037"; g.fillRect(bx - w * 0.005, by - h * 0.3, w * 0.01, h * 0.3);
      g.fillStyle = "#ffffff";
      g.beginPath(); g.moveTo(bx + w * 0.008, by - h * 0.28); g.lineTo(bx + w * 0.1, by - h * 0.03); g.lineTo(bx + w * 0.008, by - h * 0.03); g.closePath(); g.fill();
      g.fillStyle = "#ffe08a";
      g.beginPath(); g.moveTo(bx - w * 0.008, by - h * 0.24); g.lineTo(bx - w * 0.08, by - h * 0.03); g.lineTo(bx - w * 0.008, by - h * 0.03); g.closePath(); g.fill();
      // Les mouettes
      g.strokeStyle = "#34495e"; g.lineWidth = Math.max(1.5, h * 0.01);
      for (let i = 0; i < 3; i++) {
        const x = w * (0.2 + r() * 0.6), y = h * (0.3 + r() * 0.12), s = w * 0.025;
        g.beginPath(); g.arc(x - s, y, s, Math.PI * 1.15, Math.PI * 1.85); g.arc(x + s, y, s, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      }
    },
  },
  {
    name: "Le château",
    paint(g, w, h, r) {
      sky(g, w, h, "#9ad0ff", "#fdf1d6", 0.7);
      cloud(g, w * 0.08, h * 0.16, h * 0.12);
      cloud(g, w * 0.7, h * 0.1, h * 0.1);
      hill(g, w, h, h * 0.72, h * 0.04, "#7bc96f", r() * 3);
      hill(g, w, h, h * 0.84, h * 0.03, "#5aae52", r() * 3);
      const cx = w * 0.5, base = h * 0.76, cw = w * 0.36, ch = h * 0.32;
      const stone = "#c9c3d6", dark = "#a39cb6";
      g.fillStyle = stone; g.fillRect(cx - cw / 2, base - ch, cw, ch);
      for (let i = 0; i < 6; i++) g.fillRect(cx - cw / 2 + i * cw / 5.5, base - ch - h * 0.035, cw / 11, h * 0.035);
      const roofs = pick(r, [["#e74c3c", "#c0392b"], ["#3867d6", "#2d4fa8"], ["#8e44ad", "#6c3483"]]);
      for (const side of [-1, 1]) {
        const tx = cx + side * cw / 2, tw = w * 0.1, th = h * 0.44;
        g.fillStyle = dark; g.fillRect(tx - tw / 2, base - th, tw, th);
        g.fillStyle = roofs[0];
        g.beginPath(); g.moveTo(tx - tw * 0.65, base - th); g.lineTo(tx + tw * 0.65, base - th); g.lineTo(tx, base - th - h * 0.16); g.closePath(); g.fill();
        g.fillStyle = "#4a3b6b"; g.fillRect(tx - tw * 0.15, base - th * 0.7, tw * 0.3, h * 0.06);
        g.strokeStyle = "#5d4037"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(tx, base - th - h * 0.16); g.lineTo(tx, base - th - h * 0.24); g.stroke();
        g.fillStyle = roofs[1];
        g.beginPath(); g.moveTo(tx, base - th - h * 0.24); g.lineTo(tx + w * 0.04, base - th - h * 0.215); g.lineTo(tx, base - th - h * 0.19); g.closePath(); g.fill();
      }
      g.fillStyle = "#6d4c41";
      g.beginPath(); g.moveTo(cx - w * 0.05, base); g.lineTo(cx - w * 0.05, base - h * 0.1); g.arc(cx, base - h * 0.1, w * 0.05, Math.PI, 0); g.lineTo(cx + w * 0.05, base); g.closePath(); g.fill();
      g.fillStyle = "#4a3b6b";
      for (const x of [-0.11, 0.11]) g.fillRect(cx + x * w - w * 0.018, base - ch * 0.75, w * 0.036, h * 0.06);
      for (let i = 0; i < 9; i++) flower(g, w * (0.04 + i * 0.115 + r() * 0.03), h * (0.93 + r() * 0.04), h * 0.025, pick(r, ["#ff6b81", "#ffd84d", "#ffffff", "#a29bfe"]));
    },
  },
  {
    name: "La forêt",
    paint(g, w, h, r) {
      sky(g, w, h, "#bfe6ff", "#f2fbe8", 0.6);
      sun(g, w * 0.82, h * 0.16, h * 0.07);
      hill(g, w, h, h * 0.5, h * 0.05, "#9ed98f", r() * 3);
      for (let i = 0; i < 9; i++) pine(g, w * (i / 8) + (r() - 0.5) * w * 0.05, h * 0.62, h * (0.32 + r() * 0.08), "#4f9d5d");
      hill(g, w, h, h * 0.7, h * 0.03, "#6cbf5f", r() * 3);
      for (let i = 0; i < 6; i++) pine(g, w * (0.05 + i * 0.19) + (r() - 0.5) * w * 0.04, h * 0.86, h * (0.42 + r() * 0.1), "#2f7d4a");
      // La petite maison
      const hx = w * (0.38 + r() * 0.2), hy = h * 0.86, hw = w * 0.16;
      g.fillStyle = "#f5d6a8"; g.fillRect(hx - hw / 2, hy - h * 0.16, hw, h * 0.16);
      g.fillStyle = "#c0392b";
      g.beginPath(); g.moveTo(hx - hw * 0.65, hy - h * 0.16); g.lineTo(hx + hw * 0.65, hy - h * 0.16); g.lineTo(hx, hy - h * 0.3); g.closePath(); g.fill();
      g.fillStyle = "#8d5a3b"; g.fillRect(hx - hw * 0.12, hy - h * 0.09, hw * 0.24, h * 0.09);
      g.fillStyle = "#7ec8e3"; g.fillRect(hx + hw * 0.2, hy - h * 0.13, hw * 0.18, h * 0.05);
      g.fillStyle = "#6cbf5f"; g.fillRect(0, h * 0.86, w, h * 0.14);
      // Les champignons
      for (let i = 0; i < 4; i++) {
        const mx = w * (0.08 + r() * 0.84), my = h * (0.93 + r() * 0.04), s = h * 0.03;
        g.fillStyle = "#fff3e0"; g.fillRect(mx - s * 0.3, my - s, s * 0.6, s);
        g.fillStyle = "#e74c3c"; g.beginPath(); g.arc(mx, my - s, s * 0.9, Math.PI, 0); g.fill();
        disc(g, mx - s * 0.35, my - s * 1.35, s * 0.15, "#fff"); disc(g, mx + s * 0.3, my - s * 1.25, s * 0.13, "#fff");
      }
    },
  },
  {
    name: "L'espace",
    paint(g, w, h, r) {
      sky(g, w, h, "#0b0f3a", "#2b1d6b");
      for (let i = 0; i < 90; i++) disc(g, r() * w, r() * h, r() * Math.max(1, h * 0.006) + 0.6, r() > 0.8 ? "#fff6a8" : "#ffffff");
      // La planète à anneau
      const px = w * (0.22 + r() * 0.1), py = h * 0.35, pr = h * 0.17;
      disc(g, px, py, pr, "#ff9f43");
      g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(px - pr, py - pr * 0.25, pr * 2, pr * 0.2);
      g.strokeStyle = "#ffd3a1"; g.lineWidth = Math.max(2, h * 0.018);
      g.beginPath(); g.ellipse(px, py, pr * 1.7, pr * 0.42, -0.25, 0, Math.PI * 2); g.stroke();
      // La lune
      disc(g, w * 0.82, h * 0.2, h * 0.09, "#e8e6f0");
      disc(g, w * 0.8, h * 0.18, h * 0.02, "#c9c5d9"); disc(g, w * 0.85, h * 0.24, h * 0.015, "#c9c5d9");
      // La fusée
      const rx = w * 0.66, ry = h * 0.62, s = h * 0.2;
      g.save(); g.translate(rx, ry); g.rotate(0.5);
      g.fillStyle = "#ff7f50"; g.beginPath(); g.moveTo(-s * 0.18, s * 0.5); g.lineTo(0, s * 0.95); g.lineTo(s * 0.18, s * 0.5); g.closePath(); g.fill();
      g.fillStyle = "#ffd84d"; g.beginPath(); g.moveTo(-s * 0.1, s * 0.5); g.lineTo(0, s * 0.75); g.lineTo(s * 0.1, s * 0.5); g.closePath(); g.fill();
      g.fillStyle = "#f1f2f6"; g.beginPath(); g.ellipse(0, 0, s * 0.22, s * 0.55, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#e74c3c"; g.beginPath(); g.moveTo(-s * 0.2, -s * 0.3); g.quadraticCurveTo(0, -s * 0.85, s * 0.2, -s * 0.3); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-s * 0.2, s * 0.2); g.lineTo(-s * 0.4, s * 0.55); g.lineTo(-s * 0.18, s * 0.45); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(s * 0.2, s * 0.2); g.lineTo(s * 0.4, s * 0.55); g.lineTo(s * 0.18, s * 0.45); g.closePath(); g.fill();
      disc(g, 0, -s * 0.05, s * 0.1, "#74b9ff");
      g.restore();
      // Une comète
      g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = Math.max(1.5, h * 0.01);
      const cx = w * (0.4 + r() * 0.2), cy = h * 0.82;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - w * 0.12, cy + h * 0.06); g.stroke();
      disc(g, cx, cy, h * 0.018, "#fff6a8");
    },
  },
  {
    name: "La montagne",
    paint(g, w, h, r) {
      sky(g, w, h, "#8fd3ff", "#fff3e6", 0.6);
      cloud(g, w * 0.6, h * 0.12, h * 0.1);
      const peaks = [[0.2, 0.18, 0.32], [0.55, 0.1, 0.36], [0.85, 0.22, 0.3]];
      for (const [px, py, pw] of peaks) {
        const x = w * px, y = h * py, half = w * pw;
        g.fillStyle = "#7f8fa6";
        g.beginPath(); g.moveTo(x - half, h * 0.62); g.lineTo(x, y); g.lineTo(x + half, h * 0.62); g.closePath(); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath(); g.moveTo(x, y); g.lineTo(x - half * 0.28, y + (h * 0.62 - y) * 0.28); g.lineTo(x - half * 0.1, y + (h * 0.62 - y) * 0.22);
        g.lineTo(x + half * 0.05, y + (h * 0.62 - y) * 0.3); g.lineTo(x + half * 0.28, y + (h * 0.62 - y) * 0.28); g.closePath(); g.fill();
      }
      g.fillStyle = "#79c46b"; g.fillRect(0, h * 0.6, w, h * 0.06);
      const lake = g.createLinearGradient(0, h * 0.66, 0, h);
      lake.addColorStop(0, "#4aa3df"); lake.addColorStop(1, "#2a6fb0");
      g.fillStyle = lake; g.fillRect(0, h * 0.66, w, h * 0.34);
      g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = Math.max(1, h * 0.006);
      for (let i = 0; i < 10; i++) { const y = h * (0.7 + r() * 0.26), x = r() * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.08, y); g.stroke(); }
      for (let i = 0; i < 7; i++) pine(g, w * (0.03 + i * 0.16) + (r() - 0.5) * w * 0.04, h * 0.66, h * (0.2 + r() * 0.06), "#2f7d4a");
      // La barque
      const bx = w * (0.3 + r() * 0.3), by = h * 0.82;
      g.fillStyle = "#e67e22";
      g.beginPath(); g.moveTo(bx - w * 0.08, by); g.lineTo(bx + w * 0.08, by); g.lineTo(bx + w * 0.055, by + h * 0.04); g.lineTo(bx - w * 0.055, by + h * 0.04); g.closePath(); g.fill();
    },
  },
  {
    name: "Les montgolfières",
    paint(g, w, h, r) {
      sky(g, w, h, "#ffb88c", "#ffe9c7", 0.75);
      sun(g, w * 0.5, h * 0.7, h * 0.12);
      for (let i = 0; i < 3; i++) cloud(g, w * (0.05 + i * 0.33 + r() * 0.05), h * (0.1 + r() * 0.2), h * 0.09, "rgba(255,255,255,.85)");
      hill(g, w, h, h * 0.78, h * 0.03, "#a3cb38", r() * 3);
      hill(g, w, h, h * 0.88, h * 0.025, "#7fb03b", r() * 3);
      const colors = [["#e84393", "#fd79a8"], ["#0984e3", "#74b9ff"], ["#00b894", "#55efc4"], ["#fdcb6e", "#ffeaa7"], ["#6c5ce7", "#a29bfe"]];
      const spots = [[0.18, 0.3, 0.09], [0.45, 0.22, 0.12], [0.75, 0.35, 0.1], [0.62, 0.6, 0.06], [0.3, 0.6, 0.05]];
      spots.forEach(([x0, y0, s0], i) => {
        const x = w * (x0 + (r() - 0.5) * 0.04), y = h * y0, s = w * s0;
        const [c1, c2] = colors[(i + Math.floor(r() * 5)) % colors.length];
        g.strokeStyle = "#5d4037"; g.lineWidth = Math.max(1, s * 0.04);
        g.beginPath(); g.moveTo(x - s * 0.45, y + s * 0.6); g.lineTo(x - s * 0.18, y + s * 1.25); g.moveTo(x + s * 0.45, y + s * 0.6); g.lineTo(x + s * 0.18, y + s * 1.25); g.stroke();
        g.fillStyle = "#a0522d"; g.fillRect(x - s * 0.2, y + s * 1.2, s * 0.4, s * 0.3);
        g.fillStyle = c1; g.beginPath(); g.arc(x, y, s * 0.75, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(x, y + s * 1.05); g.closePath(); g.fill();
        g.fillStyle = c2; g.beginPath(); g.ellipse(x, y, s * 0.28, s * 0.74, 0, 0, Math.PI * 2); g.fill();
      });
    },
  },
  {
    name: "Sous la mer",
    paint(g, w, h, r) {
      sky(g, w, h, "#48c6ef", "#1e5aa8");
      g.fillStyle = "rgba(255,255,255,.12)";
      for (let i = 0; i < 4; i++) { const x = w * (0.1 + i * 0.25); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w * 0.08, 0); g.lineTo(x + w * 0.2, h * 0.8); g.lineTo(x + w * 0.1, h * 0.8); g.closePath(); g.fill(); }
      g.fillStyle = "#f6d7a7"; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 20) g.lineTo(x, h * 0.86 + Math.sin(x / w * 7) * h * 0.02);
      g.lineTo(w, h); g.closePath(); g.fill();
      // Les algues
      g.strokeStyle = "#20bf6b"; g.lineCap = "round"; g.lineWidth = Math.max(3, w * 0.014);
      for (let i = 0; i < 7; i++) {
        const x = w * (0.04 + i * 0.15 + r() * 0.03), top = h * (0.5 + r() * 0.2);
        g.beginPath(); g.moveTo(x, h * 0.9);
        g.bezierCurveTo(x - w * 0.04, h * 0.78, x + w * 0.04, h * 0.66, x - w * 0.01, top); g.stroke();
      }
      g.lineCap = "butt";
      // Les poissons
      const fish = (x, y, s, c, dir) => {
        g.fillStyle = c;
        g.beginPath(); g.ellipse(x, y, s, s * 0.6, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(x - dir * s * 0.8, y); g.lineTo(x - dir * s * 1.5, y - s * 0.55); g.lineTo(x - dir * s * 1.5, y + s * 0.55); g.closePath(); g.fill();
        disc(g, x + dir * s * 0.5, y - s * 0.12, s * 0.16, "#ffffff"); disc(g, x + dir * s * 0.53, y - s * 0.12, s * 0.08, "#2d3047");
      };
      for (let i = 0; i < 5; i++) fish(w * (0.15 + r() * 0.7), h * (0.18 + i * 0.13), h * (0.05 + r() * 0.03), pick(r, ["#ff9f43", "#ff6b81", "#ffd84d", "#a29bfe", "#ff7f50"]), r() > 0.5 ? 1 : -1);
      // Les bulles
      g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.5;
      for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(r() * w, r() * h * 0.8, h * (0.008 + r() * 0.015), 0, Math.PI * 2); g.stroke(); }
      // Le coquillage et l'étoile de mer
      const sx = w * (0.6 + r() * 0.25), sy = h * 0.92;
      g.fillStyle = "#ff6b6b";
      g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2, rr = i % 2 ? h * 0.018 : h * 0.045; g.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); }
      g.closePath(); g.fill();
      g.fillStyle = "#fab1a0"; g.beginPath(); g.arc(w * 0.25, h * 0.94, h * 0.04, Math.PI, 0); g.fill();
    },
  },
  {
    name: "La ferme",
    paint(g, w, h, r) {
      sky(g, w, h, "#9fd8ff", "#eaf7ff", 0.55);
      sun(g, w * 0.14, h * 0.15, h * 0.07);
      cloud(g, w * 0.55, h * 0.1, h * 0.1);
      hill(g, w, h, h * 0.5, h * 0.03, "#b8e994", r() * 3);
      // Les champs en bandes
      const fields = ["#f6e58d", "#badc58", "#f9ca24", "#6ab04c"];
      for (let i = 0; i < 4; i++) { g.fillStyle = fields[i]; g.fillRect(0, h * (0.55 + i * 0.07), w, h * 0.07); }
      g.fillStyle = "#78c850"; g.fillRect(0, h * 0.83, w, h * 0.17);
      // La grange
      const gx = w * (0.55 + r() * 0.12), gy = h * 0.84, gw = w * 0.26, gh = h * 0.26;
      g.fillStyle = "#d63031"; g.fillRect(gx - gw / 2, gy - gh, gw, gh);
      g.fillStyle = "#6d214f";
      g.beginPath(); g.moveTo(gx - gw * 0.6, gy - gh); g.lineTo(gx, gy - gh - h * 0.13); g.lineTo(gx + gw * 0.6, gy - gh); g.closePath(); g.fill();
      g.fillStyle = "#ffffff"; g.fillRect(gx - gw * 0.18, gy - gh * 0.6, gw * 0.36, gh * 0.6);
      g.strokeStyle = "#d63031"; g.lineWidth = Math.max(2, w * 0.006);
      g.beginPath(); g.moveTo(gx - gw * 0.18, gy - gh * 0.6); g.lineTo(gx + gw * 0.18, gy); g.moveTo(gx + gw * 0.18, gy - gh * 0.6); g.lineTo(gx - gw * 0.18, gy); g.stroke();
      // La barrière
      g.fillStyle = "#f5f0e1";
      for (let x = 0; x < w * 0.42; x += w * 0.05) g.fillRect(x, h * 0.86, w * 0.012, h * 0.08);
      g.fillRect(0, h * 0.88, w * 0.42, h * 0.012); g.fillRect(0, h * 0.92, w * 0.42, h * 0.012);
      // Les bottes de foin
      for (let i = 0; i < 2; i++) { const x = w * (0.12 + i * 0.16), y = h * 0.78; disc(g, x, y, h * 0.035, "#e1b12c"); g.strokeStyle = "#c2981a"; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, h * 0.02, 0, Math.PI * 2); g.stroke(); }
      for (let i = 0; i < 6; i++) flower(g, w * (0.05 + r() * 0.9), h * (0.97 + r() * 0.02), h * 0.02, pick(r, ["#ff6b81", "#ffffff", "#ffd84d"]));
    },
  },
];

/** Dessine l'image n° idx (avec sa graine) dans g, sur w × h. */
export function paintScene(g, idx, seed, w, h) {
  const scene = SCENES[((idx % SCENES.length) + SCENES.length) % SCENES.length];
  g.save();
  g.beginPath(); g.rect(0, 0, w, h); g.clip();
  scene.paint(g, w, h, seeded(seed));
  g.restore();
}
