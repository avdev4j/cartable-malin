/* Interface language: French (the language the app is written in) or English.
 * Texts stay written in French in the code: t("Se connecter") returns the English
 * translation (i18n-en.js) when the interface is in English, otherwise the text as is.
 * A missing translation falls back to French: nothing breaks.
 * The server returns its error messages in French: api.js passes them through t() too. */
import { EN, EN_PATTERNS } from "./i18n-en.js";

export const LANGS = { fr: "Français", en: "English" };
const STORE = "cm-lang";
let lang = "fr";

/** Language of the device: the one the adult picked on this device, otherwise the browser's. */
export function deviceLang() {
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch (_) { /* storage blocked */ }
  if (saved && LANGS[saved]) return saved;
  const nav = (navigator.languages && navigator.languages[0]) || navigator.language || "fr";
  return /^fr/i.test(nav) ? "fr" : /^en/i.test(nav) ? "en" : "fr";
}
/** Remembers the language the adult picked on this device. */
export function saveDeviceLang(l) {
  try { localStorage.setItem(STORE, l); } catch (_) { /* never mind */ }
}

export const getLang = () => lang;
/** For dates and sorting (toLocaleDateString, localeCompare). */
export const locale = () => (lang === "en" ? "en-GB" : "fr-FR");
/** For the voice (browser or server speech). */
export const voiceLang = (l = lang) => (l === "en" ? "en-GB" : "fr-FR");

/** Texts without an English translation, seen while the app is used (read by the tests). */
export const missing = new Set();
if (typeof window !== "undefined") window.__i18nMissing = missing;

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)) : s);
const norm = (s) => s.replace(/\s+/g, " ").trim();

/** Translates a text written in French. vars replaces the {nom} parts of the text. */
export function t(fr, vars) {
  if (lang === "fr" || fr == null) return fill(String(fr ?? ""), vars);
  const s = String(fr);
  let out = EN[s];
  if (out === undefined && EN[norm(s)] !== undefined) {
    // Key found without the spaces at the edges: we put them back (« Connecté avec  » + email).
    out = s.match(/^\s*/)[0] + EN[norm(s)] + s.match(/\s*$/)[0];
  }
  if (out === undefined) {
    // Texts already put together (server messages with a word or a number in them).
    for (const [re, en] of EN_PATTERNS) if (re.test(s)) { out = s.replace(re, en); break; }
  }
  // Without a lowercase letter (emoji, number, « XXXX-XXXX »), the text is the same in both languages.
  if (out === undefined && /\p{Ll}/u.test(s)) missing.add(s);
  return fill(out ?? s, vars);
}

/** Singular or plural depending on n (« 1 mot », « 0 mot », « 2 mots »; in English "0 words"). */
export function tn(n, one, many, vars = {}) {
  const single = lang === "fr" ? n <= 1 : n === 1;
  return t(single ? one : many, { n, ...vars });
}

// --- Texts written in index.html -----------------------------------------------------------
// Each text node keeps its original French text: the language can be changed as many times as we like.
const ATTRS = ["placeholder", "aria-label", "title"];
const original = new WeakMap(); // text node -> { fr, out }
const originalAttr = new WeakMap(); // element -> { attr: { fr, out } }

function translateText(node) {
  const cur = node.data;
  let rec = original.get(node);
  if (!rec || rec.out !== cur) rec = { fr: cur }; // text changed by the code: it becomes the new reference
  const core = norm(rec.fr);
  if (!core) return;
  const lead = rec.fr.match(/^\s*/)[0], trail = rec.fr.match(/\s*$/)[0];
  const out = lang === "fr" ? rec.fr : lead + t(core) + trail;
  rec.out = out;
  original.set(node, rec);
  if (cur !== out) node.data = out;
}
function translateAttrs(elm) {
  const recs = originalAttr.get(elm) || {};
  for (const a of ATTRS) {
    if (!elm.hasAttribute(a)) continue;
    const cur = elm.getAttribute(a);
    let rec = recs[a];
    if (!rec || rec.out !== cur) rec = { fr: cur };
    rec.out = lang === "fr" ? rec.fr : t(rec.fr);
    recs[a] = rec;
    if (cur !== rec.out) elm.setAttribute(a, rec.out);
  }
  originalAttr.set(elm, recs);
}

/** Translates the page's fixed texts (those of index.html). */
export function translateDom(root = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === 1 && (n.tagName === "SCRIPT" || n.tagName === "STYLE" || n.hasAttribute("data-no-i18n"))
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.currentNode; n; n = walker.nextNode()) {
    if (n.nodeType === 3) translateText(n);
    else translateAttrs(n);
  }
}

/** Changes the interface language (without reloading) and translates the page's fixed texts. */
export function setLang(l) {
  const next = LANGS[l] ? l : "fr";
  document.documentElement.lang = next;
  if (next === lang && translateDom.done) return;
  lang = next;
  translateDom();
  translateDom.done = true;
}
