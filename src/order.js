/* Missions « remettre la phrase en ordre » : les phrases du guide, gardées dans la mission. */
import { cleanSentence, MAX_SENTENCES, sentenceIssue } from "../public/js/sentence.js";

/** Identifiant d'une phrase, tiré de son texte : il ne change pas si le guide ajoute ou enlève d'autres phrases. */
function phraseId(text) {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(text)) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return "phrase:" + h.toString(16).padStart(8, "0");
}
const phrasesOf = (config) => (Array.isArray(config.sentences) ? config.sentences : []);

/** Réglages de la mission, vérifiés. wrong(message) refuse la demande. */
export function orderConfig(c, wrong) {
  const list = [...new Set((Array.isArray(c.sentences) ? c.sentences : []).slice(0, 200).map((s) => cleanSentence(typeof s === "string" ? s.slice(0, 1000) : "")).filter(Boolean))];
  if (!list.length) wrong("Écris au moins une phrase");
  if (list.length > MAX_SENTENCES) wrong("20 phrases au plus par mission");
  if (list.some((s) => sentenceIssue(s) === "short")) wrong("Chaque phrase a au moins 3 mots");
  if (list.some(sentenceIssue)) wrong("Une phrase est trop longue (12 mots et 160 caractères au plus)");
  return { sentences: list, lang: c.lang === "en" ? "en" : "fr" };
}

export const orderCount = (config) => phrasesOf(config).length;
/** Les phrases envoyées au jeu. */
export const orderItems = (config) => phrasesOf(config).map((text) => ({ id: phraseId(text), text, lang: config.lang === "en" ? "en" : "fr", silent: [], has_audio: false, audio_v: 0 }));
/** Le texte d'une phrase jouée, d'après son identifiant. Le guide l'a changée depuis (partie sans internet) : celui envoyé
 *  par l'appareil convient s'il correspond à l'identifiant. Sinon null. */
export function orderText(config, id, sent) {
  const text = phrasesOf(config).find((x) => phraseId(x) === id);
  if (text) return text;
  const other = cleanSentence(typeof sent === "string" ? sent.slice(0, 1000) : "");
  return other && !sentenceIssue(other) && phraseId(other) === id ? other : null;
}
