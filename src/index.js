/**
 * Worker Cartable Malin.
 * - Sert l'app statique (dossier public/).
 * - GET /api/tts?text=... : voix française générée côté serveur (Google Cloud
 *   Text-to-Speech), renvoyée en MP3. Un vrai fichier audio se lit sur iPhone, même en mode silencieux,
 *   contrairement à la synthèse vocale du navigateur.
 */
const CACHE_VERSION = "2";
const DEFAULT_VOICE = "fr-FR-Neural2-F"; // modifiable via la variable GOOGLE_TTS_VOICE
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

  if (!env.GOOGLE_TTS_API_KEY) return json({ error: "Aucune voix serveur configurée (secret GOOGLE_TTS_API_KEY)" }, 503);
  let bytes;
  try {
    bytes = await googleTts(text, env);
  } catch (err) {
    return json({ error: "Synthèse indisponible", detail: String((err && err.message) || err) }, 503);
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

/** Google Cloud Text-to-Speech : renvoie le MP3 en octets. */
async function googleTts(text, env) {
  const name = env.GOOGLE_TTS_VOICE || DEFAULT_VOICE;
  const body = (voice) => JSON.stringify({
    input: { text },
    voice,
    audioConfig: { audioEncoding: "MP3", speakingRate: 0.9 },
  });
  const call = (voice) => fetch(
    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(env.GOOGLE_TTS_API_KEY)}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: body(voice) },
  );
  let res = await call({ languageCode: "fr-FR", name });
  // Si la voix choisie n'existe pas/plus, on laisse Google choisir une voix française.
  if (res.status === 400) res = await call({ languageCode: "fr-FR", ssmlGender: "FEMALE" });
  if (!res.ok) throw new Error(`Google TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const { audioContent } = await res.json();
  if (!audioContent) return null;
  const bin = atob(audioContent);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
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
