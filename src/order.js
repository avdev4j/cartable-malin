/* "Put the sentence in order" missions: the guide's sentences, kept in the mission. */
import { cleanSentence, MAX_SENTENCES, sentenceIssue, textHash } from "../public/js/sentence.js";

/** A sentence's id, taken from its text: it does not change if the guide adds or removes other sentences. */
const phraseId = (text) => "phrase:" + textHash(text);
const phrasesOf = (config) => (Array.isArray(config.sentences) ? config.sentences : []);

/** The mission's settings, checked. wrong(message) refuses the request. */
export function orderConfig(c, wrong) {
  const list = [...new Set((Array.isArray(c.sentences) ? c.sentences : []).slice(0, 200).map((s) => cleanSentence(typeof s === "string" ? s.slice(0, 1000) : "")).filter(Boolean))];
  if (!list.length) wrong("Écris au moins une phrase");
  if (list.length > MAX_SENTENCES) wrong("20 phrases au plus par mission");
  if (list.some((s) => sentenceIssue(s) === "short")) wrong("Chaque phrase a au moins 3 mots");
  if (list.some(sentenceIssue)) wrong("Une phrase est trop longue (12 mots et 160 caractères au plus)");
  return { sentences: list, lang: c.lang === "en" ? "en" : "fr" };
}

export const orderCount = (config) => phrasesOf(config).length;
/** The sentences sent to the game. */
export const orderItems = (config) => phrasesOf(config).map((text) => ({ id: phraseId(text), text, lang: config.lang === "en" ? "en" : "fr", silent: [], has_audio: false, audio_v: 0 }));
/** The text of a played sentence, from its id. If the guide has changed it since (game without internet): the one sent
 *  by the device is fine if it matches the id. Otherwise null. */
export function orderText(config, id, sent) {
  const text = phrasesOf(config).find((x) => phraseId(x) === id);
  if (text) return text;
  const other = cleanSentence(typeof sent === "string" ? sent.slice(0, 1000) : "");
  return other && !sentenceIssue(other) && phraseId(other) === id ? other : null;
}
