/**
 * Worker Cartable Malin.
 * - Sert l'app statique (dossier public/).
 * - GET /api/tts?text=... : voix française générée côté serveur (Workers AI, MeloTTS),
 *   renvoyée en MP3. Un vrai fichier audio se lit sur iPhone, même en mode silencieux,
 *   contrairement à la synthèse vocale du navigateur.
 */
const TTS_MODEL = "@cf/myshell-ai/melotts";
const CACHE_VERSION = "1";
const MAX_LEN = 80;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/tts") return tts(request, url, env, ctx);
    return env.ASSETS.fetch(request);
  },
};

async function tts(request, url, env, ctx) {
  const text = (url.searchParams.get("text") || "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!text || text.length > MAX_LEN) return json({ error: "Texte vide ou trop long" }, 400);

  // Cache par texte : un mot n'est généré qu'une fois.
  const cacheKey = new Request(`${url.origin}/api/tts?v=${CACHE_VERSION}&text=${encodeURIComponent(text)}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return withRange(request, hit);

  if (!env.AI) return json({ error: "Binding AI absent" }, 503);
  let bytes;
  try {
    const out = await env.AI.run(TTS_MODEL, { prompt: text, lang: "fr" });
    bytes = await toBytes(out);
  } catch (err) {
    return json({ error: "Synthèse indisponible", detail: String(err && err.message || err) }, 503);
  }
  if (!bytes || !bytes.byteLength) return json({ error: "Audio vide" }, 503);

  const res = new Response(bytes, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
    },
  });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return withRange(request, res);
}

/** MeloTTS peut renvoyer { audio: base64 } ou directement le binaire. */
async function toBytes(out) {
  if (!out) return null;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  if (ArrayBuffer.isView(out)) return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  if (out instanceof ReadableStream) return new Uint8Array(await new Response(out).arrayBuffer());
  if (typeof out.audio === "string") {
    const bin = atob(out.audio);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  return null;
}

/** Safari demande l'audio par plages (Range) : on y répond pour qu'il accepte de le lire. */
async function withRange(request, res) {
  const range = request.headers.get("Range");
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m) return res;
  const buf = new Uint8Array(await res.arrayBuffer());
  const size = buf.byteLength;
  let start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  let end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
