/* Lecture d'une photo de page (Tesseract.js, dans le navigateur) : la photo ne quitte pas l'appareil.
 * Le moteur (environ 4 Mo, plus la langue) n'est chargé qu'au premier scan. */
const OCR_BASE = "/vendor/tesseract-7.0.0";

/** Petit module WebAssembly qui n'est valide qu'avec SIMD : choisit la version rapide du moteur quand elle marche. */
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const simd = () => { try { return WebAssembly.validate(SIMD_TEST); } catch (_) { return false; } };

/** Photo réduite (2000 px au plus) et en niveaux de gris : plus rapide à lire, et souvent mieux lue. */
async function prepare(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.filter = "grayscale(1) contrast(1.2)";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

/**
 * Texte lu sur la photo, remis en paragraphes : les lignes d'un même paragraphe sont recollées,
 * et les mots coupés en fin de ligne (« mai-\nson ») sont réunis.
 */
export function cleanOcr(text) {
  return String(text || "")
    .replace(/\r/g, "")
    .replace(/[|¦]/g, "")
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").replace(/[ \t]+/g, " ").trim())
    .filter((p) => /\p{L}/u.test(p))
    // Un « paragraphe » qui ne finit pas une phrase continue souvent au suivant : la photo a mal coupé.
    .reduce((out, p) => {
      if (out.length && !/[.!?…:»"”)]$/u.test(out[out.length - 1])) out[out.length - 1] += " " + p;
      else out.push(p);
      return out;
    }, [])
    .join("\n\n");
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
    const { data } = await worker.recognize(image);
    onProgress(1);
    return cleanOcr(data.text);
  } finally {
    worker.terminate();
  }
}
