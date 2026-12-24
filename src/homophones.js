/* "Choose the word" missions (homophones): settings and drawing of the sentences from the app's bank. */
import { HOMO_COUNTS, HOMOPHONES, homoQuestions, homoTotal } from "../public/js/homophones.js";

/** The mission's settings, checked. wrong(message) refuses the request. */
export function homoConfig(c, wrong) {
  const asked = Array.isArray(c.sets) ? c.sets : [];
  // An assistant may forget the language: it can be read from the groups asked for.
  const langs = new Set(HOMOPHONES.filter((s) => asked.includes(s.id)).map((s) => s.lang));
  if (langs.size > 1) wrong("Une mission garde une seule langue : choisis des groupes de mots français ou anglais");
  const lang = langs.size ? [...langs][0] : c.lang === "en" ? "en" : "fr";
  const sets = HOMOPHONES.filter((s) => s.lang === lang && asked.includes(s.id)).map((s) => s.id);
  if (!sets.length) wrong("Choisis au moins un groupe de mots");
  return { sets, lang, count: HOMO_COUNTS.includes(Number(c.count)) ? Number(c.count) : 10 };
}

export const homoCount = (config) => homoTotal(config.sets || [], config.count || 10);

const shuffled = (list) => {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
/** The sentences of a game: as evenly as possible from each group, at random, never the same one twice. */
export function homoItems(config) {
  const piles = shuffled(HOMOPHONES.filter((s) => (config.sets || []).includes(s.id))).map((s) => shuffled(homoQuestions(s)));
  const out = [], total = homoCount(config);
  for (let k = 0; out.length < total; k++) for (const pile of piles) if (pile[k] && out.length < total) out.push(pile[k]);
  return shuffled(out).map((q) => ({ ...q, silent: [], has_audio: false, audio_v: 0 }));
}
