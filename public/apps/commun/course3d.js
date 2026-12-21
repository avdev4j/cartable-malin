/* La Route en 3D : la même course que course.js (mêmes règles, même piste, mêmes portiques), dessinée avec WebGL
   (three.js) : voiture, arbres et portiques en volume, lumière, ombres et brume au loin.
   course.js garde toute la logique du jeu et donne ici, à chaque image, où en sont la voiture, le portique et
   les obstacles. Si WebGL manque ou si ce fichier ne charge pas, course.js dessine la route en 2D comme avant.

   Repère : 1 unité 3D = 100 unités de la piste. La voiture avance vers -z, la droite est +x. Tout est placé par
   rapport à la voiture, qui reste près de l'origine : la route est reconstruite à chaque image devant elle. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Fog, Color, HemisphereLight, DirectionalLight, SpotLight, Group, Mesh, InstancedMesh,
  BufferGeometry, BufferAttribute, DynamicDrawUsage, MeshLambertMaterial, MeshPhongMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, ConeGeometry, IcosahedronGeometry, SphereGeometry, CircleGeometry, ExtrudeGeometry, Shape,
  CanvasTexture, RepeatWrapping, SRGBColorSpace, Matrix4, Vector3, Quaternion, Euler, AdditiveBlending, Points, PointsMaterial,
  PCFShadowMap, BackSide,
} from "./vendor/three-0.188.0.min.js";

const U = 0.01;
const BEHIND = 12;   // segments dessinés derrière la caméra d'origine (la caméra 3D est plus en arrière)
const AHEAD = 150;   // segments dessinés devant
const ROWS = BEHIND + AHEAD + 1;
const TILE = 6;      // la texture de la route se répète tous les 6 segments
const MAX_PROPS = 220;

/* Ce que chaque paysage ajoute à la 3D. L'ordre suit LANDS dans course.js : forêt, plage, montagne, nuit. */
const LOOKS = [
  { sun: "#fff3d6", sunPower: 2.6, skyLight: "#dff2ff", groundLight: "#6f9a55", ambient: 1.7, near: ["pine", "pine", "tree", "bush", "flowers", "tree"], far: ["pine", "tree", "pine"], back: "hills" },
  { sun: "#fff0c9", sunPower: 2.8, skyLight: "#e6f6ff", groundLight: "#f2d398", ambient: 1.8, near: ["palm", "palm", "parasol", "rock", "bush", "palm"], far: ["palm", "rock", "palm"], back: "sea" },
  { sun: "#ffffff", sunPower: 2.6, skyLight: "#e8f0ff", groundLight: "#6f9a55", ambient: 1.7, near: ["snowpine", "rock", "snowpine", "bush", "rock", "flowers"], far: ["snowpine", "bigrock", "snowpine"], back: "peaks" },
  { sun: "#9fb4ff", sunPower: 0.9, skyLight: "#5a66c4", groundLight: "#1f3b2a", ambient: 0.9, near: ["pine", "tree", "bush", "pine"], far: ["pine", "tree"], back: "night", lamps: true },
];

// ---------- Petites formes : des pièces simples, colorées, fondues en un seul objet ----------
const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _p = new Vector3(), _s = new Vector3(), _c = new Color();
/** Une pièce : une forme, sa couleur, sa place (p), son orientation (r) et sa taille (s). */
const piece = (geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => ({ geo, color, p, r, s });
function fuse(pieces) {
  const pos = [], nor = [], col = [];
  for (const it of pieces) {
    const g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
    _m.compose(_p.set(...it.p), _q.setFromEuler(_e.set(...it.r)), _s.set(...it.s));
    g.applyMatrix4(_m);
    g.computeVertexNormals();
    _c.set(it.color);
    const P = g.attributes.position.array, Nn = g.attributes.normal.array;
    for (let i = 0; i < P.length; i += 3) { pos.push(P[i], P[i + 1], P[i + 2]); nor.push(Nn[i], Nn[i + 1], Nn[i + 2]); col.push(_c.r, _c.g, _c.b); }
    g.dispose(); it.geo.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return out;
}
const box = (w, h, d) => new BoxGeometry(w, h, d);
const cyl = (rt, rb, h, n = 8) => new CylinderGeometry(rt, rb, h, n);
const cone = (r, h, n = 7) => new ConeGeometry(r, h, n);
const blob = (r, d = 0) => new IcosahedronGeometry(r, d);
const ball = (r) => new SphereGeometry(r, 12, 8);

function pine(top, greens) {
  return fuse([
    piece(cyl(0.5, 0.75, 3, 6), "#7a4e2a", [0, 1.5, 0]),
    piece(cone(4.3, 5.6), greens[0], [0, 5.2, 0]),
    piece(cone(3.4, 5), greens[1], [0, 8.4, 0], [0, 0.5, 0]),
    piece(cone(2.4, 4.6), top, [0, 11.5, 0], [0, 1, 0]),
  ]);
}
function palm() {
  const parts = [];
  let x = 0, y = 0;
  for (let i = 0; i < 5; i++) {
    const lean = 0.07 + i * 0.05;
    parts.push(piece(cyl(0.42 - i * 0.03, 0.5 - i * 0.03, 2.5, 6), i % 2 ? "#9a6a38" : "#8a5a2b", [x + Math.sin(lean) * 1.2, y + 1.2, 0], [0, 0, -lean]));
    x += Math.sin(lean) * 2.4; y += Math.cos(lean) * 2.4;
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const leaf = cone(1, 6.5, 4);
    leaf.translate(0, 3.25, 0);          // la feuille part du sommet du tronc
    leaf.scale(1, 1, 0.22);
    leaf.rotateZ(-(Math.PI / 2 + 0.38)); // elle retombe vers l'extérieur
    leaf.rotateY(a);
    parts.push(piece(leaf, i % 2 ? "#2e9d4a" : "#3bb35a", [x, y - 0.1, 0]));
  }
  parts.push(piece(ball(0.5), "#6b4423", [x + 0.5, y - 0.6, 0.3]), piece(ball(0.5), "#6b4423", [x - 0.4, y - 0.7, -0.3]));
  return fuse(parts);
}
const MODELS = {
  pine: () => pine("#4caf50", ["#2e7d32", "#388e3c"]),
  snowpine: () => pine("#f4f8ff", ["#2a6b3a", "#347a45"]),
  tree: () => fuse([
    piece(cyl(0.6, 0.85, 4.4, 6), "#7a4e2a", [0, 2.2, 0]),
    piece(blob(3.7), "#4caf50", [0, 7, 0]),
    piece(blob(2.7), "#66bb6a", [2.1, 8.7, 0.6], [0.4, 0.3, 0]),
    piece(blob(2.5), "#43a047", [-1.9, 9, -0.8], [0, 0.8, 0.3]),
  ]),
  bush: () => fuse([piece(blob(1.7), "#4caf50", [0, 1.1, 0]), piece(blob(1.25), "#66bb6a", [1.4, 0.9, 0.3], [0.3, 0.5, 0])]),
  flowers: () => fuse([
    piece(blob(0.42), "#ff7eb6", [0, 0.6, 0]), piece(blob(0.42), "#ffd32a", [0.9, 0.5, 0.5]), piece(blob(0.42), "#ffffff", [-0.8, 0.55, 0.4]),
    piece(blob(0.42), "#ff7eb6", [0.3, 0.5, -0.9]), piece(blob(0.42), "#ffd32a", [-0.6, 0.6, -0.6]),
    piece(blob(0.9), "#4caf50", [0, 0.15, 0], [0, 0, 0], [1.6, 0.4, 1.6]),
  ]),
  rock: () => fuse([piece(blob(1.9), "#8d8f9c", [0, 0.9, 0], [0.3, 0.2, 0], [1.25, 0.8, 1]), piece(blob(1.1), "#a9abb8", [1.7, 0.5, 0.5], [0.5, 0, 0.4])]),
  bigrock: () => fuse([piece(blob(5), "#8e9bb3", [0, 3, 0], [0.2, 0.4, 0], [1.3, 1.1, 1]), piece(blob(2.8), "#a9b3c7", [1.5, 6.6, 0.4], [0.6, 0, 0.2]), piece(blob(1.6), "#f4f8ff", [1.7, 8.7, 0.4], [0.3, 0.3, 0], [1, 0.6, 1])]),
  palm,
  parasol: () => fuse([
    piece(cyl(0.13, 0.13, 5.2, 6), "#ffffff", [0, 2.6, 0]),
    piece(cone(3.6, 1.5, 8), "#ff6b4a", [0, 5.6, 0]),
    piece(cone(1.5, 0.7, 8), "#ffffff", [0, 6.1, 0]),
    piece(box(2.3, 0.12, 4.4), "#4aa3df", [2.4, 0.08, 0.8], [0, 0.3, 0]),
  ]),
  post: () => fuse([piece(box(0.36, 1.7, 0.36), "#ffffff", [0, 0.85, 0]), piece(box(0.42, 0.34, 0.42), "#e5533a", [0, 1.3, 0])]),
  lamp: () => fuse([piece(cyl(0.18, 0.26, 11, 6), "#555a70", [0, 5.5, 0]), piece(box(2.6, 0.22, 0.22), "#555a70", [1.2, 11, 0]), piece(box(1, 0.28, 0.7), "#3d4158", [2.3, 10.9, 0])]),
};
const OBSTACLES = {
  cone: () => fuse([
    piece(box(3.2, 0.3, 3.2), "#e0600a", [0, 0.15, 0]),
    piece(cone(1.35, 3.4, 14), "#ff7a1a", [0, 2, 0]),
    piece(cyl(0.56, 0.82, 0.65, 14), "#ffffff", [0, 2.05, 0]),
  ]),
  log: () => fuse([
    piece(cyl(1.05, 1.05, 9.5, 10), "#8a5a2b", [0, 1.05, 0], [0, 0, Math.PI / 2]),
    piece(cyl(0.8, 0.8, 9.7, 10), "#c48a4f", [0, 1.05, 0], [0, 0, Math.PI / 2]),
    piece(cyl(0.3, 0.3, 1.2, 6), "#8a5a2b", [1.8, 2.1, 0], [0, 0, -0.5]),
  ]),
  crab: () => fuse([
    piece(ball(1), "#e8553d", [0, 1.2, 0], [0, 0, 0], [2.3, 1.1, 1.6]),
    piece(ball(0.9), "#e8553d", [-2.9, 1.7, 0.5], [0, 0, 0], [1, 1.2, 0.7]), piece(ball(0.9), "#e8553d", [2.9, 1.7, 0.5], [0, 0, 0], [1, 1.2, 0.7]),
    piece(cyl(0.12, 0.12, 0.9, 5), "#e8553d", [-0.7, 2.4, 0.8]), piece(cyl(0.12, 0.12, 0.9, 5), "#e8553d", [0.7, 2.4, 0.8]),
    piece(ball(0.4), "#ffffff", [-0.7, 3, 0.8]), piece(ball(0.4), "#ffffff", [0.7, 3, 0.8]),
    piece(ball(0.2), "#2d3047", [-0.7, 3, 1.14]), piece(ball(0.2), "#2d3047", [0.7, 3, 1.14]),
  ]),
};

// ---------- Textures dessinées à la main (aucune image à télécharger) ----------
function canvasOf(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function speckle(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${alpha * Math.random()})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
function roadTexture(L, aniso) {
  const w = 512, h = 256, c = canvasOf(w, h), g = c.getContext("2d");
  g.fillStyle = L.road[0]; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 5000, 0.1);
  const curb = w / 14; // la bordure : 1/6 de la demi-route de chaque côté
  for (let k = 0; k < 2; k++) {
    g.fillStyle = L.rumble[k];
    g.fillRect(0, (k * h) / 2, curb, h / 2); g.fillRect(w - curb, (k * h) / 2, curb, h / 2);
  }
  g.fillStyle = L.lane;
  g.fillRect(curb + 5, 0, 5, h); g.fillRect(w - curb - 10, 0, 5, h);
  for (const f of [-1 / 3, 1 / 3]) g.fillRect(w / 2 + f * (w / 2 - curb) - 3, h * 0.25, 6, h * 0.5);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.wrapT = RepeatWrapping; t.anisotropy = aniso;
  return t;
}
function groundTexture(L) {
  const s = 128, c = canvasOf(s, s), g = c.getContext("2d");
  g.fillStyle = L.grass[0]; g.fillRect(0, 0, s, s / 2);
  g.fillStyle = L.grass[1]; g.fillRect(0, s / 2, s, s / 2);
  speckle(g, s, s, 1400, 0.09);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4;
  return t;
}
function skyTexture(L) {
  const c = canvasOf(4, 256), g = c.getContext("2d");
  const k = g.createLinearGradient(0, 0, 0, 256);
  k.addColorStop(0, L.sky[0]); k.addColorStop(0.5, L.sky[1]); k.addColorStop(1, L.sky[1]);
  g.fillStyle = k; g.fillRect(0, 0, 4, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * Crée la vue 3D. Renvoie null si WebGL n'est pas disponible.
 * canvas2d : le canvas du moteur (particules), qui reste par-dessus. track : la piste de course.js.
 * lands : les paysages de course.js. api : le moteur (réponses, texte des réponses, mode calme). onLost : WebGL perdu.
 */
export function createView3D({ canvas2d, track, lands, api, onLost }) {
  const { SEG, ROAD, PLAYER_Z, MAX, seg, hash } = track;
  const R = ROAD * U;
  const glCanvas = document.createElement("canvas");
  glCanvas.className = "action-gl";
  glCanvas.setAttribute("aria-hidden", "true");
  let renderer;
  try { renderer = new WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" }); } catch (_) { return null; }
  canvas2d.parentNode.insertBefore(glCanvas, canvas2d);
  canvas2d.classList.add("action-over");
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const lost = (e) => { e.preventDefault(); onLost(); };
  glCanvas.addEventListener("webglcontextlost", lost);

  const scene = new Scene();
  scene.fog = new Fog("#ffffff", 130, 290);
  const camera = new PerspectiveCamera(58, 1, 0.5, 1600);
  const hemi = new HemisphereLight("#ffffff", "#888888", 1.6);
  const sun = new DirectionalLight("#ffffff", 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 70, bottom: -70, near: 1, far: 260 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.4;
  scene.add(hemi, sun, sun.target);

  // ---------- La route et le sol : deux rubans refaits à chaque image ----------
  const rx = new Float32Array(ROWS), ry = new Float32Array(ROWS);
  const ribbon = (cols) => {
    const g = new BufferGeometry();
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]]) {
      const a = new BufferAttribute(new Float32Array(ROWS * cols * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    return g;
  };
  const strip = (cols, pairs) => {
    const idx = [];
    for (let k = 0; k < ROWS - 1; k++) for (const [a, b] of pairs) {
      const p = k * cols + a, q = k * cols + b, p2 = p + cols, q2 = q + cols;
      idx.push(p, q, p2, q, q2, p2);
    }
    return idx;
  };
  const roadGeo = ribbon(2); roadGeo.setIndex(strip(2, [[0, 1]]));
  const groundGeo = ribbon(4); groundGeo.setIndex(strip(4, [[0, 1], [2, 3]]));
  const roadMat = new MeshLambertMaterial({ color: "#ffffff" });
  const groundMat = new MeshLambertMaterial({ color: "#ffffff" });
  const road = new Mesh(roadGeo, roadMat), ground = new Mesh(groundGeo, groundMat);
  road.receiveShadow = ground.receiveShadow = true;
  road.frustumCulled = ground.frustumCulled = false;
  scene.add(road, ground);
  const RW = R * (7 / 6), GW = 620;

  // ---------- Le décor au bord de la route : chaque sorte d'objet est dessinée en une fois ----------
  const propMat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const props = {};
  for (const name of Object.keys(MODELS)) {
    const m = new InstancedMesh(MODELS[name](), propMat, MAX_PROPS);
    m.castShadow = name !== "flowers" && name !== "post";
    m.receiveShadow = false; m.frustumCulled = false; m.count = 0;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    props[name] = m; scene.add(m);
  }
  const bulbs = new InstancedMesh(ball(0.42), new MeshBasicMaterial({ color: "#ffe9a8" }), 60);
  const glows = new InstancedMesh(ball(1.7), new MeshBasicMaterial({ color: "#ffd66b", transparent: true, opacity: 0.28, blending: AdditiveBlending, depthWrite: false }), 60);
  for (const m of [bulbs, glows]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(m); }
  const put = (mesh, x, y, z, rot, scale) => {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, rot, 0)), _s.set(scale, scale, scale));
    mesh.setMatrixAt(mesh.count++, _m);
  };

  // ---------- Le lointain : collines, sommets, mer, nuages, soleil, étoiles. Il tourne dans les virages. ----------
  const farGroup = new Group();
  scene.add(farGroup);
  const backs = {};
  const farMat = (color) => new MeshLambertMaterial({ color, flatShading: true, fog: false });
  const hazy = (color, sky, k) => new Color(color).lerp(new Color(sky), k);
  const ringOf = (n, radius, make) => {
    const pieces = [];
    for (let i = 0; i < n; i++) {
      const a = ((i + hash(i + 31) * 0.6) / n) * Math.PI * 2;
      pieces.push(...make(i, Math.sin(a) * radius, -Math.cos(a) * radius, hash(i + 5), hash(i + 17)));
    }
    return fuse(pieces);
  };
  const lumpRing = (L, k, color) => new Mesh(ringOf(26, 520, (i, x, z, h1, h2) => [
    piece(blob(70, 1), hazy(color, L.sky[1], k), [x, -14, z], [0, h1 * 6, 0], [1.7, 0.45 + h2 * 0.5, 1]),
  ]), new MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false }));
  {
    const [forest, beach, mountain, night] = lands;
    backs.hills = new Group().add(lumpRing(forest, 0.35, forest.far));
    backs.sea = new Group().add(
      new Mesh(new CylinderGeometry(560, 560, 16, 48, 1, true), new MeshBasicMaterial({ color: hazy(beach.far, beach.sky[1], 0.25), side: BackSide, fog: false })),
      lumpRing(beach, 0.45, "#4f9d6a"));
    backs.sea.children[0].position.y = 1;
    backs.sea.children[1].scale.set(1, 0.55, 1);
    backs.peaks = new Group().add(new Mesh(ringOf(20, 540, (i, x, z, h1, h2) => {
      const h = 130 + h1 * 110, r = 80 + h2 * 50;
      return [
        piece(cone(r, h, 5), hazy(mountain.far, mountain.sky[1], 0.25), [x, h / 2 - 12, z], [0, h2 * 6, 0]),
        piece(cone(r * 0.34, h * 0.34, 5), "#ffffff", [x, h * 0.83 - 11, z], [0, h2 * 6, 0]),
      ];
    }), new MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false })), lumpRing(mountain, 0.2, mountain.near));
    backs.peaks.children[1].scale.set(0.9, 0.6, 0.9);
    backs.night = new Group().add(lumpRing(night, 0.1, night.far));
    const stars = new Float32Array(360 * 3);
    for (let i = 0; i < 360; i++) {
      const a = hash(i + 1) * Math.PI * 2, e = 0.08 + hash(i + 400) * 1.3;
      stars.set([Math.sin(a) * Math.cos(e) * 900, Math.sin(e) * 900, -Math.cos(a) * Math.cos(e) * 900], i * 3);
    }
    const sg = new BufferGeometry(); sg.setAttribute("position", new BufferAttribute(stars, 3));
    backs.night.add(new Points(sg, new PointsMaterial({ color: "#ffffff", size: 2.2, sizeAttenuation: false, fog: false })));
    for (const b of Object.values(backs)) { b.visible = false; farGroup.add(b); }
  }
  const cloudMat = new MeshLambertMaterial({ color: "#ffffff", emissive: "#aab6c8", flatShading: true, fog: false });
  const clouds = new Mesh(ringOf(9, 480, (i, x, z, h1, h2) => {
    const y = 120 + h1 * 90, s = 0.8 + h2 * 0.8;
    return [
      piece(blob(26, 1), "#ffffff", [x, y, z], [0, 0, 0], [1.7 * s, 0.7 * s, 1.1 * s]),
      piece(blob(20, 1), "#ffffff", [x + 30 * s, y - 4, z + 10], [0, 1, 0], [1.4 * s, 0.6 * s, 1 * s]),
      piece(blob(17, 1), "#ffffff", [x - 28 * s, y - 3, z - 8], [0, 2, 0], [1.3 * s, 0.6 * s, 1 * s]),
    ];
  }), cloudMat);
  farGroup.add(clouds);
  const disc = (r, color, opacity) => new Mesh(new CircleGeometry(r, 40), new MeshBasicMaterial({ color, fog: false, transparent: opacity < 1, opacity, depthWrite: false }));
  const star = new Group().add(disc(74, "#fff3b0", 0.22), disc(44, "#fff8d2", 1));
  star.position.set(Math.sin(0.55) * 880, 330, -Math.cos(0.55) * 880);
  star.lookAt(0, 330, 0);
  farGroup.add(star);

  // ---------- La voiture ----------
  const car = new Group(), body = new Group();
  car.add(body); scene.add(car);
  const paint = new MeshPhongMaterial({ color: "#ff5a3c", shininess: 90, specular: "#666666" });
  const hubMat = new MeshPhongMaterial({ color: "#d9dce8", shininess: 80, flatShading: true });
  const dark = new MeshPhongMaterial({ color: "#2d3047", shininess: 30 });
  const glass = new MeshPhongMaterial({ color: "#16233f", shininess: 140, specular: "#bcd8ff" });
  const stripe = new MeshPhongMaterial({ color: "#ffd32a", shininess: 60 });
  const tailMat = new MeshBasicMaterial({ color: "#c0392b" });
  const headMat = new MeshBasicMaterial({ color: "#fff6c8" });
  const sideShape = (pts, width, bevel) => {
    const s = new Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const g = new ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(Math.PI / 2); // le profil (avant vers +x) se retrouve avec l'avant vers -z
    return g;
  };
  const addTo = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  addTo(body, sideShape([[-5.8, 1.15], [-5.9, 2.5], [-4.9, 2.95], [2.7, 2.95], [5.4, 2.5], [5.9, 1.9], [5.8, 1.15]], 6.4, 0.3), paint);
  addTo(body, sideShape([[-4.3, 2.9], [-3.1, 4.15], [0.6, 4.15], [2.5, 2.9]], 5.3, 0.22), glass);
  addTo(body, box(5.05, 0.2, 3.5), paint, 0, 4.36, 1.3);
  addTo(body, box(6.75, 0.5, 12), dark, 0, 1.1, 0);
  addTo(body, box(0.9, 0.06, 3.9), stripe, 0, 4.48, 1.3);
  addTo(body, box(0.9, 0.06, 1), stripe, 0, 3.27, 4.5);
  const hood = addTo(body, box(0.9, 0.06, 2.9), stripe, 0, 3.03, -4.1); hood.rotation.x = -0.165;
  addTo(body, box(5.4, 0.18, 1.3), dark, 0, 4.25, 5.3);
  addTo(body, box(0.25, 1.1, 0.5), dark, -2.2, 3.7, 5.3); addTo(body, box(0.25, 1.1, 0.5), dark, 2.2, 3.7, 5.3);
  addTo(body, box(1.9, 0.5, 0.16), tailMat, -2, 2.42, 6.13); addTo(body, box(1.9, 0.5, 0.16), tailMat, 2, 2.42, 6.13);
  addTo(body, box(1.7, 0.75, 0.12), new MeshPhongMaterial({ color: "#f4f6ff", shininess: 40 }), 0, 1.95, 6.13);
  addTo(body, box(5.2, 0.5, 0.3), dark, 0, 1.45, 6.05);
  for (const x of [-1.6, 1.6]) { const pipe = addTo(body, cyl(0.3, 0.3, 0.8, 10), hubMat, x, 1.25, 6.2); pipe.rotation.x = Math.PI / 2; }
  for (const x of [-3.35, 3.35]) addTo(body, box(0.5, 0.35, 0.8), paint, x, 3.25, -1.9);
  addTo(body, box(1.3, 0.5, 0.2), headMat, -2.1, 2.2, -6.1); addTo(body, box(1.3, 0.5, 0.2), headMat, 2.1, 2.2, -6.1);
  const flameMat = new MeshBasicMaterial({ color: "#ffb03b", transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false });
  const flames = [-1.6, 1.6].map((x) => { const f = new Mesh(cone(0.55, 3.4, 8), flameMat); f.rotation.x = Math.PI / 2; f.position.set(x, 1.3, 7.6); f.visible = false; body.add(f); return f; });
  const wheelGeo = cyl(1.2, 1.2, 1.25, 16); wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = cyl(0.62, 0.62, 1.32, 6); hubGeo.rotateZ(Math.PI / 2);
  const wheels = [[-3.25, -3.7], [3.25, -3.7], [-3.25, 3.8], [3.25, 3.8]].map(([x, z]) => {
    const pivot = new Group(), spin = new Group();
    pivot.position.set(x, 1.2, z); pivot.add(spin);
    addTo(spin, wheelGeo, dark); addTo(spin, hubGeo, hubMat);
    car.add(pivot);
    return { pivot, spin, front: z < 0 };
  });
  const under = new Mesh(new CircleGeometry(1, 24), new MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.16, depthWrite: false }));
  under.rotation.x = -Math.PI / 2; under.scale.set(3.6, 6.6, 1); under.position.y = 0.06;
  car.add(under);
  const beam = new SpotLight("#fff1c2", 0, 150, 0.5, 0.6, 1.2);
  beam.position.set(0, 2.6, -5); beam.target.position.set(0, 0, -60);
  car.add(beam, beam.target);

  // ---------- Les obstacles ----------
  const obMat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const puddleMat = new MeshPhongMaterial({ color: "#5aaae6", shininess: 160, specular: "#ffffff", transparent: true, opacity: 0.86, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const obGeo = {};
  const obMeshes = new Map();
  const obstacleMesh = (o) => {
    let m = obMeshes.get(o);
    if (m) return m;
    if (o.type === "puddle") {
      m = new Mesh(obGeo.puddle || (obGeo.puddle = new CircleGeometry(1, 28)), puddleMat);
      m.rotation.x = -Math.PI / 2; m.scale.set(5, 2.6, 1);
    } else {
      m = new Mesh(obGeo[o.type] || (obGeo[o.type] = OBSTACLES[o.type]()), obMat);
      m.castShadow = true;
    }
    scene.add(m); obMeshes.set(o, m);
    return m;
  };

  // ---------- Le portique : un panneau par réponse, écrit avec la police et les couleurs de l'enfant ----------
  const gateMat = new MeshPhongMaterial({ color: "#4b3cc4", shininess: 50 });
  const gateLight = new MeshLambertMaterial({ color: "#ffffff" });
  const PW = 12.4, PH = 7.6, PY = 8.9; // panneau : largeur, hauteur, bas du panneau (la voiture et la caméra passent dessous)
  let gateView = null;
  const panelGeo = new BoxGeometry(PW, PH, 0.3);
  function buildGate(gate) {
    const group = new Group();
    const top = PY + PH + 1;
    const half = 1.22 * R;
    for (const sx of [-1, 1]) {
      addTo(group, cyl(0.6, 0.6, top + 0.6, 10), gateMat, sx * half, (top + 0.6) / 2, 0);
      addTo(group, box(2.2, 0.8, 2.2), gateLight, sx * half, 0.4, 0);
    }
    addTo(group, box(half * 2 + 1.2, 1.3, 1.3), gateMat, 0, top, 0);
    const panels = gate.lanes.map((lane) => {
      const cv = canvasOf(512, Math.round((512 * PH) / PW));
      const tex = new CanvasTexture(cv);
      tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
      const face = new MeshBasicMaterial({ map: tex });
      const mesh = new Mesh(panelGeo, [gateLight, gateLight, gateLight, gateLight, face, gateLight]);
      mesh.position.set(lane.x * R, PY + PH / 2, 0);
      mesh.castShadow = true;
      group.add(mesh);
      for (const dx of [-PW * 0.32, PW * 0.32]) addTo(group, box(0.3, 1, 0.3), gateMat, lane.x * R + dx, PY + PH + 0.4, 0);
      return { lane, cv, tex, face, key: "" };
    });
    scene.add(group);
    return { gate, group, panels };
  }
  function paintPanel(p, gate) {
    const c = api.choices()[p.lane.idx];
    // Après la bonne réponse, le moteur passe à la suite : le panneau garde alors ce qui était écrit dessus.
    if (!c || (p.key && gate.qid !== api.questionId)) return;
    const isRight = gate.result === "right" && c.ok;
    const dim = api.isWrong(p.lane.idx);
    const key = `${c.text}|${isRight}|${dim}|${document.fonts ? document.fonts.status : ""}`;
    if (key === p.key) return;
    p.key = key;
    const g = p.cv.getContext("2d"), w = p.cv.width, h = p.cv.height, b = 16;
    g.clearRect(0, 0, w, h);
    g.fillStyle = isRight ? "#1e9e55" : dim ? "#9a9cab" : "#ff9f43";
    g.fillRect(0, 0, w, h);
    g.fillStyle = isRight ? "#dcfce7" : dim ? "#d9dae2" : "#fff8e1";
    g.beginPath(); g.roundRect(b, b, w - b * 2, h - b * 2, 26); g.fill();
    const size = Math.min(h * 0.62, (w * 0.8) / Math.max(1, api.textWidth(g, c, 100) / 100)) * api.sizeFactor;
    api.drawChoice(g, c, w / 2, h / 2 + 6, Math.min(size, h * 0.74), { dim });
    p.tex.needsUpdate = true;
  }
  function dropGate() {
    if (!gateView) return;
    scene.remove(gateView.group);
    gateView.group.traverse((o) => { if (o.isMesh && o.geometry !== panelGeo) o.geometry.dispose(); });
    for (const p of gateView.panels) { p.tex.dispose(); p.face.dispose(); }
    gateView = null;
  }

  // ---------- Le paysage du niveau ----------
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const skins = [];
  let landIdx = -1;
  function setLand(k) {
    landIdx = k;
    const L = lands[k], look = LOOKS[k];
    const skin = skins[k] || (skins[k] = { road: roadTexture(L, aniso), ground: groundTexture(L), sky: skyTexture(L) });
    roadMat.map = skin.road; groundMat.map = skin.ground;
    roadMat.needsUpdate = groundMat.needsUpdate = true;
    scene.background = skin.sky;
    scene.fog.color.set(L.sky[1]);
    hemi.color.set(look.skyLight); hemi.groundColor.set(look.groundLight); hemi.intensity = look.ambient;
    sun.color.set(look.sun); sun.intensity = look.sunPower;
    for (const [name, b] of Object.entries(backs)) b.visible = name === look.back;
    const night = !!look.lamps;
    clouds.visible = !night;
    cloudMat.color.set(k === 1 ? "#fff8ea" : "#ffffff");
    star.children[0].material.color.set(night ? "#cfd8ff" : "#fff3b0");
    star.children[1].material.color.set(night ? "#fff6c8" : "#fff8d2");
    star.scale.setScalar(night ? 0.6 : 1);
    beam.intensity = night ? 260 : 0;
    headMat.color.set(night ? "#ffffff" : "#fff6c8");
  }

  // ---------- Une image ----------
  let W = 0, H = 0, ratio = 0;
  let lastX = 0, lean = 0, camX = 0, fovKick = 0, lastSpeed = 0, wheelTurn = 0;
  let frames = 0, slowMs = 0, lastNow = 0, quality = 2;
  const rowAt = (f) => Math.max(0, Math.min(ROWS - 2, Math.floor(f)));
  const cxAt = (f) => { const k = rowAt(f); return rx[k] + (rx[k + 1] - rx[k]) * (f - k); };
  const yAt = (f) => { const k = rowAt(f); return ry[k] + (ry[k + 1] - ry[k]) * (f - k); };
  const carScreen = { x: 0, y: 0 };

  function render(st, w, h, dt) {
    const dpr = Math.min(quality > 0 ? 2 : 1.25, window.devicePixelRatio || 1);
    if (w !== W || h !== H || dpr !== ratio) {
      W = w; H = h; ratio = dpr;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
    }
    const k4 = st.level % lands.length;
    if (k4 !== landIdx) setLand(k4);
    const L = LOOKS[k4];
    const calm = api.calm;

    // La piste devant la voiture : même calcul que la 2D (les virages décalent la route de plus en plus).
    const base = Math.floor(st.pos / SEG), i0 = base - BEHIND, frac = (st.pos % SEG) / SEG;
    let dx = -(seg(base).curve * frac);
    rx[BEHIND] = 0;
    for (let k = BEHIND; k < ROWS - 1; k++) { rx[k + 1] = rx[k] + dx; dx += seg(i0 + k).curve; }
    dx = -(seg(base).curve * frac);
    for (let k = BEHIND - 1; k >= 0; k--) { dx -= seg(i0 + k).curve; rx[k] = rx[k + 1] - dx; }
    for (let k = 0; k < ROWS - 1; k++) ry[k] = seg(i0 + k).y1;
    ry[ROWS - 1] = seg(i0 + ROWS - 2).y2;
    const carF = (st.pos + PLAYER_Z) / SEG - i0;
    const cx0 = cxAt(carF), y0 = yAt(carF);
    const X = (k) => (rx[k] - cx0) * U, Y = (k) => (ry[k] - y0) * U, Z = (k) => -((i0 + k) * SEG - st.pos) * U;
    const place = (z) => { const f = z / SEG - i0, k = rowAt(f); return { x: (cxAt(f) - cx0) * U, y: (yAt(f) - y0) * U, z: -(z - st.pos) * U, yaw: -Math.atan2(rx[k + 1] - rx[k], SEG), f }; };

    const rp = roadGeo.attributes.position.array, rn = roadGeo.attributes.normal.array, ru = roadGeo.attributes.uv.array;
    const gp = groundGeo.attributes.position.array, gn = groundGeo.attributes.normal.array, gu = groundGeo.attributes.uv.array;
    const v0 = Math.floor(i0 / TILE) * TILE;
    for (let k = 0; k < ROWS; k++) {
      const x = X(k), y = Y(k), z = Z(k), v = (i0 + k - v0) / TILE;
      const a = Math.min(ROWS - 1, k + 1), b = Math.max(0, k - 1);
      const slope = (ry[a] - ry[b]) / ((a - b) * SEG);
      const ny = 1 / Math.hypot(1, slope), nz = slope * ny;
      rp.set([x - RW, y, z, x + RW, y, z], k * 6);
      rn.set([0, ny, nz, 0, ny, nz], k * 6);
      ru.set([0, v, 1, v], k * 4);
      gp.set([x - GW, y, z, x - RW, y, z, x + RW, y, z, x + GW, y, z], k * 12);
      gn.set([0, ny, nz, 0, ny, nz, 0, ny, nz, 0, ny, nz], k * 12);
      gu.set([(x - GW) / 14, v, (x - RW) / 14, v, (x + RW) / 14, v, (x + GW) / 14, v], k * 8);
    }
    for (const g of [roadGeo, groundGeo]) for (const n of ["position", "normal", "uv"]) g.attributes[n].needsUpdate = true;

    // Le décor : toujours au même endroit de la piste (tiré du numéro du segment).
    for (const m of Object.values(props)) m.count = 0;
    bulbs.count = glows.count = 0;
    for (let k = 0; k < ROWS - 1; k++) {
      const i = i0 + k, x = X(k), y = Y(k), z = Z(k);
      const j = ((i % track.N) + track.N) % track.N;
      const h1 = hash(j), h2 = hash(j + 7), h3 = hash(j + 3), h4 = hash(j + 11);
      if (j % 6 === 0) { put(props.post, x - 1.27 * R, y, z, 0, 1); put(props.post, x + 1.27 * R, y, z, 0, 1); }
      if (L.lamps && j % 10 === 5) {
        for (const s of [-1, 1]) {
          put(props.lamp, x + s * 1.45 * R, y, z, s < 0 ? 0 : Math.PI, 1);
          put(bulbs, x + s * (1.45 * R - 2.3), y + 10.6, z, 0, 1); put(glows, x + s * (1.45 * R - 2.3), y + 10.6, z, 0, 1);
        }
      } else if (j % 2 === 0) {
        const side = h1 < 0.5 ? -1 : 1, off = side * (1.55 + h2 * 1.5);
        put(props[L.near[Math.floor(h4 * L.near.length)]], x + off * R, y, z, h3 * 6.28, 0.85 + h4 * 0.5);
        if (h3 < 0.5) put(props[L.near[Math.floor(h2 * L.near.length)]], x - off * 1.15 * R, y, z, h1 * 6.28, 0.85 + h3 * 0.6);
      } else {
        put(props[L.far[Math.floor(h1 * L.far.length)]], x + (3.3 + h2 * 6) * R, y, z, h3 * 6.28, 1 + h4 * 0.7);
        put(props[L.far[Math.floor(h3 * L.far.length)]], x - (3.3 + h4 * 6) * R, y, z, h1 * 6.28, 1 + h2 * 0.7);
      }
    }
    for (const m of [...Object.values(props), bulbs, glows]) m.instanceMatrix.needsUpdate = true;

    // Les obstacles.
    for (const [o, m] of obMeshes) if (!st.obstacles.includes(o)) { scene.remove(m); obMeshes.delete(o); }
    for (const o of st.obstacles) {
      const m = obstacleMesh(o), p = place(o.z);
      m.visible = p.f > 0 && p.f < ROWS - 2;
      m.position.set(p.x + o.x * R, p.y + (o.type === "puddle" ? 0.05 : 0), p.z);
      if (o.type !== "puddle") m.rotation.y = p.yaw; else m.rotation.z = p.yaw;
    }

    // Le portique.
    if (gateView && gateView.gate !== st.gate) dropGate();
    if (st.gate && !gateView) gateView = buildGate(st.gate);
    if (gateView) {
      const p = place(st.gate.z);
      gateView.group.visible = p.f > 0 && p.f < ROWS - 2;
      gateView.group.position.set(p.x, p.y, p.z);
      gateView.group.rotation.y = p.yaw;
      for (const panel of gateView.panels) paintPanel(panel, st.gate);
    }

    // La voiture.
    const pct = st.speed / MAX;
    const carX = st.playerX * R, carZ = -PLAYER_Z * U;
    const vx = dt > 0 ? (st.playerX - lastX) / dt : 0;
    lastX = st.playerX;
    lean += (Math.max(-1, Math.min(1, vx * 0.9)) - lean) * Math.min(1, dt * 8);
    const shiver = st.wobble > 0 && !calm ? Math.sin(st.time * 40) * 0.1 : 0;
    const kc = rowAt(carF);
    const pitch = Math.atan2(ry[kc + 1] - ry[kc], SEG);
    car.position.set(carX, 0, carZ);
    car.rotation.set(pitch, -lean * 0.3 + shiver, 0, "YXZ");
    body.rotation.z = calm ? 0 : lean * 0.07;
    body.position.y = calm ? 0 : Math.sin(st.time * 18) * pct * 0.05;
    wheelTurn -= (st.speed * U * dt) / 1.2;
    for (const wl of wheels) { wl.spin.rotation.x = wheelTurn; wl.pivot.rotation.y = wl.front ? -lean * 0.45 : 0; }
    const boosting = st.boost > 0 && !calm;
    for (const f of flames) { f.visible = boosting; if (boosting) f.scale.set(1, 0.7 + Math.random() * 0.7, 1); }
    tailMat.color.set(st.boost > 0 ? "#fff6a8" : st.speed < lastSpeed - 2 ? "#ff3b2f" : "#c0392b");
    lastSpeed = st.speed;

    // La caméra suit la voiture à moitié : la voiture bouge à l'écran et le portique reste visible, même au bord de la route.
    camX += (carX * 0.55 - camX) * Math.min(1, dt * 6);
    fovKick += ((boosting ? 1 : 0) - fovKick) * Math.min(1, dt * 3);
    const aspect = w / h;
    // Écran étroit (téléphone) : on ouvre l'angle pour garder les trois panneaux à l'écran.
    const fov = Math.max(56, Math.min(74, (2 * Math.atan(Math.tan((66 * Math.PI) / 360) / aspect) * 180) / Math.PI)) + fovKick * 5;
    if (Math.abs(camera.fov - fov) > 0.01) camera.fov = fov;
    camera.updateProjectionMatrix();
    const ahead = yAt(carF + 22) - y0, behindY = yAt(Math.max(0, carF - 11)) - y0;
    const shake = calm ? 0 : (api.fx.amount || 0) * 0.03;
    camera.position.set(camX + (Math.random() - 0.5) * shake, 8.7 + behindY * U * 0.6 + (Math.random() - 0.5) * shake, carZ + 21);
    camera.up.set(calm ? 0 : lean * 0.035, 1, 0);
    camera.lookAt(carX * 0.5 + (cxAt(carF + 22) - cx0) * U * 0.35, 4.4 + ahead * U * 0.6, carZ - 34);
    farGroup.position.set(camera.position.x, 0, camera.position.z);
    farGroup.rotation.y = st.sky * 2.5;

    sun.position.set(carX + 42, 78, carZ - 6);
    sun.target.position.set(carX, 0, carZ - 46);

    renderer.render(scene, camera);

    _p.set(carX, 2, carZ).project(camera);
    carScreen.x = (_p.x * 0.5 + 0.5) * w; carScreen.y = (-_p.y * 0.5 + 0.5) * h;

    // Appareil qui peine : on retire d'abord les ombres, puis de la finesse. Le jeu reste fluide.
    const now = performance.now();
    if (lastNow && !st.paused) { frames++; slowMs += Math.min(100, now - lastNow); }
    lastNow = now;
    if (frames >= 90) {
      if (slowMs / frames > 30 && quality > 0) {
        quality--;
        if (quality === 1) { renderer.shadowMap.enabled = false; sun.castShadow = false; for (const m of [roadMat, groundMat, propMat, obMat]) m.needsUpdate = true; }
      }
      frames = 0; slowMs = 0;
    }
  }

  function destroy() {
    glCanvas.removeEventListener("webglcontextlost", lost);
    dropGate();
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const s of skins) if (s) { s.road.dispose(); s.ground.dispose(); s.sky.dispose(); }
    renderer.dispose();
    renderer.forceContextLoss();
    glCanvas.remove();
    canvas2d.classList.remove("action-over");
  }

  return { render, destroy, carScreen };
}
