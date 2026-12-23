/* Données et petits outils partagés par les onglets de l'espace du guide. */
import { getLang, LANGS, locale, t, tn } from "../i18n.js";
import { $, el, keepFocus, toast } from "../util.js";
import { LEVELS_ORDER } from "../wordlists.js";

/** Même règle que le serveur : un mot ne diffère pas d'un autre par les majuscules ou les espaces. */
export const wordKey = (s) => String(s || "").normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
/** Langue d'un mot : le même texte peut exister en français et en anglais. */
export const langOf = (w) => w.lang || "fr";
export const sameWord = (a, b) => langOf(a) === langOf(b) && wordKey(a.text) === wordKey(b.text);
// Les libellés sont des accesseurs : ils sont traduits au moment où on les lit, dans la langue du moment.
export const LEVELS = { get help() { return t("💡 Avec aide"); }, get normal() { return t("✏️ Normal"); }, get advanced() { return t("🚀 Avancé"); } };
/** Niveaux du bon mot parmi 3, dans un parcours : le nombre de mots proposés. */
export const CHOICE_LEVELS = { get help() { return t("💡 Avec aide (2 mots)"); }, get normal() { return t("✏️ Normal (3 mots)"); }, get advanced() { return t("🚀 Avancé (4 mots)"); } };
/** Écrire le mot : avec aide ou sans, pas de niveau avancé. */
export const WRITE_LEVELS = { get help() { return LEVELS.help; }, get normal() { return LEVELS.normal; } };
export const FONTS = [
  { v: "andika", label: "Andika", css: "Andika" },
  { v: "opendyslexic", label: "OpenDyslexic", css: "OpenDyslexic" },
  { v: "lexend", label: "Lexend", css: "Lexend" },
];
export const SIZES = [{ v: "normal", label: "Normale" }, { v: "large", label: "Grande" }, { v: "xlarge", label: "Très grande" }];
export const THEMES = [
  { v: "cream", label: "Crème" }, { v: "pastel", label: "Pastel" },
  { v: "white", label: "Blanc" }, { v: "contrast", label: "Fort contraste" },
];
export const state = {
  children: [], sessions: [], words: [], sessView: { q: "", filter: "all", shown: {} },
  tab: "sessions", draft: null, editChild: null,
  bank: { q: "", tags: [], shown: 40, tagEdit: null }, // filtres de l'onglet Mots
  wordLang: null,                                       // langue des mots montrés dans l'onglet Mots (fr ou en)
  tagView: { open: null, q: "" },                       // onglet Tags : tag ouvert
};

export const audioUrl = (w) => (w.has_audio ? `/api/words/${w.id}/audio?v=${w.audio_v}` : null);
export const NEW_CODE_MSG = "Un nouveau code déconnecte les appareils déjà ouverts. Continuer ?";
/** « 1 mot », « 3 mots » : traduit ensemble (« {n} mot », « {n} mots »). */
export const plural = (n, s, p = s + "s") => tn(n, "{n} " + s, "{n} " + p);

// Les listes (enfants, mots, tags, missions) sont redessinées après chaque action : au clavier, le focus reste sur l'élément touché
// (ou à sa place) au lieu de repartir en haut de la page.
export const withFocus = (fn) => (...args) => keepFocus($("screen-dashboard"), () => fn(...args));

/** Mots de l'onglet Mots : ceux de la langue choisie (celle de l'interface au départ). */
export const bankLang = () => state.wordLang || getLang();
export const bankWords = () => state.words.filter((w) => langOf(w) === bankLang());
/** Mots qu'on peut mettre dans la mission : une mission ne mélange pas les langues. */
export const draftWords = () => state.words.filter((w) => langOf(w) === state.draft.lang);
/** « 🐼 Léo, 🦄 Mia », ou « 12 enfants » quand il y en a trop pour une ligne. */
export function childNames(ids) {
  const kids = state.children.filter((c) => ids.includes(c.id));
  return kids.length > 3 ? plural(kids.length, "enfant") : kids.map((c) => `${c.avatar} ${c.name}`).join(", ");
}
export const childLang = (id) => state.children.find((c) => c.id === id)?.settings?.lang || getLang();
/** Exemple de mot dans les champs de saisie, dans la langue des mots. */
export const wordExample = (lang) => (lang === "en" ? "a giraffe" : "la girafe");

/** Choix de la langue des mots : Français / English. */
export function wordLangChoice(current, onPick) {
  return el("div", { className: "choices lang-choice", role: "group", "aria-label": t("Langue des mots") },
    el("span", { className: "lang-choice-label", textContent: t("🌍 Mots en") }),
    ...Object.entries(LANGS).map(([code, name]) => el("button", {
      type: "button", className: "choice" + (code === current ? " active" : ""), lang: code, textContent: name,
      "aria-pressed": String(code === current), onclick: () => { if (code !== current) onPick(code); },
    })));
}

// --- Tags et recherche -------------------------------------------------------
export const tagKey = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
/** Recherche sans accents ni majuscules : « ecole » trouve « l'école ». */
export const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function allTags(words) {
  const counts = new Map();
  for (const w of words) for (const t of w.tags || []) {
    const k = tagKey(t);
    const cur = counts.get(k) || { tag: t, n: 0 };
    cur.n++;
    counts.set(k, cur);
  }
  const rank = (t) => { const i = LEVELS_ORDER.indexOf(t); return i < 0 ? 99 : i; };
  return [...counts.values()].sort((a, b) => rank(a.tag) - rank(b.tag) || a.tag.localeCompare(b.tag, locale()));
}

export function filterWords(words, q, tags) {
  const f = fold(q.trim());
  const keys = tags.map(tagKey);
  return words.filter((w) => (!f || fold(w.text).includes(f))
    && keys.every((k) => (w.tags || []).some((t) => tagKey(t) === k)));
}
export const shuffleCopy = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ---------------------------------------------------------------------------
export async function run(fn) {
  try { return await fn(); } catch (err) { if (err.status !== 401) toast(err.message, "bad"); throw err; }
}
