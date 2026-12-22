/* Lecture d'une photo de page (Tesseract.js, dans le navigateur) : la photo ne quitte pas l'appareil.
 * Le moteur (environ 4 Mo, plus la langue) n'est chargé qu'au premier scan. */
const OCR_BASE = "/vendor/tesseract-7.0.0";

/** Petit module WebAssembly qui n'est valide qu'avec SIMD : choisit la version rapide du moteur quand elle marche. */
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const simd = () => { try { return WebAssembly.validate(SIMD_TEST); } catch (_) { return false; } };

/** Photo décodée par une balise image : le sens de la photo (portrait, paysage) est respecté partout, Safari compris. */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image illisible")); };
    img.src = url;
  });
}

/**
 * Photo préparée pour la lecture : 2000 px au plus, en niveaux de gris, ombres effacées
 * (chaque point est comparé au papier autour de lui), puis contraste étiré. Calculé à la main,
 * pour donner la même image sur iPhone et ailleurs.
 */
export async function prepare(file) {
  const img = await loadImage(file);
  const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;

  // Le papier : une petite image où chaque case garde un point parmi les plus clairs (les lettres disparaissent), lissée.
  const cell = Math.max(8, Math.round(Math.max(w, h) / 60));
  const bw = Math.ceil(w / cell), bh = Math.ceil(h / cell);
  const paper = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const vals = [];
    for (let y = by * cell; y < Math.min(h, (by + 1) * cell); y += 2) for (let x = bx * cell; x < Math.min(w, (bx + 1) * cell); x += 2) vals.push(gray[y * w + x]);
    vals.sort((a, b) => a - b);
    paper[by * bw + bx] = vals[Math.floor(vals.length * 0.9)] || 255;
  }
  const smooth = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = bx + dx, y = by + dy;
      if (x >= 0 && y >= 0 && x < bw && y < bh) { s += paper[y * bw + x]; n++; }
    }
    smooth[by * bw + bx] = s / n;
  }
  // Chaque point, divisé par le papier sous lui (interpolé entre les cases) : l'ombre d'une main ou d'un pli s'efface.
  const flat = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, y / cell - 0.5)), y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, x / cell - 0.5)), x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
      const p = (smooth[y0 * bw + x0] * (1 - tx) + smooth[y0 * bw + x1] * tx) * (1 - ty) + (smooth[y1 * bw + x0] * (1 - tx) + smooth[y1 * bw + x1] * tx) * ty;
      flat[y * w + x] = Math.min(1.2, gray[y * w + x] / Math.max(24, p));
    }
  }
  // Contraste : le texte bien noir, le papier bien blanc.
  const sample = [];
  for (let i = 0; i < flat.length; i += 7) sample.push(flat[i]);
  sample.sort((a, b) => a - b);
  const lo = sample[Math.floor(sample.length * 0.01)], hi = Math.max(lo + 0.05, Math.min(1, sample[Math.floor(sample.length * 0.6)]));
  for (let i = 0, j = 0; j < flat.length; i += 4, j++) {
    const v = Math.max(0, Math.min(255, ((flat[j] - lo) / (hi - lo)) * 255));
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/** Un mot : des lettres (ou des chiffres), ou une ponctuation seule (« ! » et « ; » sont séparés en français). */
const HAS_LETTER = /[\p{L}\p{N}]/u;
const PUNCT_ALONE = /^[!?;:«»—–-]$/u;

/**
 * Garde les mots sûrs. Les taches d'ombre ou les bords de page donnent des mots que le moteur lit
 * avec peu de confiance (« û roscg », « Ï _ ») : ils sont retirés, comme les lignes qui n'en ont presque que.
 */
function goodWords(line) {
  const words = (line.words || []).filter((w) => {
    const text = (w.text || "").trim();
    if (!text) return false;
    if (!HAS_LETTER.test(text)) return PUNCT_ALONE.test(text) && w.confidence >= 50;
    // Un mot d'une ou deux lettres, peu sûr, est le plus souvent une tache. Un mot plus long est gardé
    // même lu avec moins de confiance (« t’appelle », à cause de l'apostrophe), s'il est fait surtout de lettres.
    const letters = (text.match(/\p{L}/gu) || []).length;
    if (letters <= 2) return w.confidence >= 60;
    return w.confidence >= 25 && letters / Array.from(text).length >= 0.6;
  });
  const real = words.filter((w) => (w.text.match(/\p{L}/gu) || []).length >= 2);
  if (!real.length) return [];
  const avg = real.reduce((s, w) => s + w.confidence, 0) / real.length;
  return avg >= 55 ? words : [];
}

/** Retouches de typographie : apostrophes lues comme des guillemets, espaces oubliés après une virgule ou avant « ! ». */
export function tidy(text, lang = "fr") {
  let s = String(text || "")
    .replace(/(\p{L})\s*["”“'’`´]{1,2}\s*(?=\p{L})/gu, (m, a) => a + "’")
    .replace(/[|¦_]/g, "")
    .replace(/,(?=\p{L})/gu, ", ")
    .replace(/[ \t]{2,}/g, " ");
  // « Il » est parfois lu « I ! » : un « I » seul suivi d'un mot en minuscules n'existe pas en français.
  if (lang === "fr") s = s.replace(/(^|\s)I ?!(?= \p{Ll})/gu, "$1Il");
  if (lang === "fr") s = s.replace(/(\p{L})([!?;:»])/gu, "$1 $2").replace(/(«)(\p{L})/gu, "$1 $2");
  return s.replace(/ +\n/g, "\n").replace(/\n +/g, "\n").trim();
}

/**
 * Texte d'une page à partir des blocs du moteur : une ligne de la page reste une ligne (un poème garde ses vers),
 * sauf si la ligne suivante commence par une minuscule (la phrase continue) ou si un mot était coupé (« mai-son »).
 * Une ligne vide sépare les paragraphes.
 */
export function pageText(blocks, lang = "fr") {
  const pars = [];
  for (const block of blocks || []) {
    for (const par of block.paragraphs || []) {
      let out = "";
      for (const line of par.lines || []) {
        const text = goodWords(line).map((w) => w.text.trim()).join(" ");
        if (!text) continue;
        if (!out) out = text;
        else if (/\p{L}-$/u.test(out)) out = out.slice(0, -1) + text;
        else if (/^[\p{Ll}]/u.test(text)) out += " " + text;
        else out += "\n" + text;
      }
      if (out) pars.push(tidy(out, lang));
    }
  }
  // Un « paragraphe » qui ne finit pas une phrase continue souvent au suivant : la photo a mal coupé.
  return pars.reduce((acc, p) => {
    if (acc.length && !/[.!?…:»"”)]$/u.test(acc[acc.length - 1])) acc[acc.length - 1] += "\n" + p;
    else acc.push(p);
    return acc;
  }, []).join("\n\n");
}

/** Note d'une lecture : les mots de 3 lettres ou plus, pondérés par la confiance du moteur. */
function score(blocks) {
  let s = 0;
  for (const b of blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) {
    if (((w.text || "").match(/\p{L}/gu) || []).length >= 3) s += w.confidence;
  }
  return s;
}

/** La photo tournée d'un quart de tour (dir = 1 : sens des aiguilles d'une montre, -1 : l'inverse). */
function turned(canvas, dir) {
  const c = document.createElement("canvas");
  c.width = canvas.height; c.height = canvas.width;
  const ctx = c.getContext("2d");
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((dir * Math.PI) / 2);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return c;
}

/** Lit le texte d'une photo. onProgress(0..1) suit l'avancement. */
export async function readPhoto(file, lang = "fr", onProgress = () => {}) {
  onProgress(0);
  const [{ default: Tesseract }, image] = await Promise.all([import(`${OCR_BASE}/tesseract.esm.min.js`), prepare(file)]);
  const worker = await Tesseract.createWorker(lang === "en" ? "eng" : "fra", 1, {
    workerPath: `${OCR_BASE}/worker.min.js`,
    corePath: `${OCR_BASE}/${simd() ? "tesseract-core-simd-lstm.wasm.js" : "tesseract-core-lstm.wasm.js"}`,
    langPath: `${OCR_BASE}/lang`,
    workerBlobURL: false,
    logger: (m) => {
      // Chargement du moteur, puis lecture de la page : deux moitiés de la barre.
      if (m.status === "recognizing text") onProgress(0.5 + m.progress / 2);
      else if (typeof m.progress === "number") onProgress(Math.min(0.5, m.progress / 2));
    },
  });
  try {
    let { data } = await worker.recognize(image, {}, { text: true, blocks: true });
    // Peu de mots sûrs : la page est peut-être de travers (photo prise en paysage). On essaie tournée d'un quart de tour.
    const words = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
    const sure = words.filter((w) => w.confidence >= 80 && ((w.text || "").match(/\p{L}/gu) || []).length >= 3).length;
    if (sure < Math.max(5, words.length * 0.4)) {
      for (const dir of [1, -1]) {
        const other = (await worker.recognize(turned(image, dir), {}, { text: true, blocks: true })).data;
        if (score(other.blocks) > score(data.blocks) * 1.5) data = other;
      }
    }
    onProgress(1);
    return pageText(data.blocks, lang);
  } finally {
    worker.terminate();
  }
}
