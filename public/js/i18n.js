/* Langue de l'interface : français (langue d'écriture de l'app) ou anglais.
 * Les textes restent écrits en français dans le code : t("Se connecter") renvoie la traduction
 * anglaise (i18n-en.js) quand l'interface est en anglais, sinon le texte tel quel.
 * Une traduction qui manque retombe sur le français : rien ne casse.
 * Le serveur renvoie ses messages d'erreur en français : api.js les fait passer par t() aussi. */
import { EN, EN_PATTERNS } from "./i18n-en.js";

export const LANGS = { fr: "Français", en: "English" };
const STORE = "cm-lang";
let lang = "fr";

/** Langue de l'appareil : celle choisie par l'adulte sur cet appareil, sinon celle du navigateur. */
export function deviceLang() {
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch (_) { /* stockage bloqué */ }
  if (saved && LANGS[saved]) return saved;
  const nav = (navigator.languages && navigator.languages[0]) || navigator.language || "fr";
  return /^fr/i.test(nav) ? "fr" : /^en/i.test(nav) ? "en" : "fr";
}
/** Retient la langue choisie par l'adulte sur cet appareil. */
export function saveDeviceLang(l) {
  try { localStorage.setItem(STORE, l); } catch (_) { /* tant pis */ }
}

export const getLang = () => lang;
/** Pour les dates et les tris (toLocaleDateString, localeCompare). */
export const locale = () => (lang === "en" ? "en-GB" : "fr-FR");
/** Pour la voix (synthèse du navigateur ou du serveur). */
export const voiceLang = (l = lang) => (l === "en" ? "en-GB" : "fr-FR");

/** Textes sans traduction anglaise, vus pendant l'utilisation (lus par les tests). */
export const missing = new Set();
if (typeof window !== "undefined") window.__i18nMissing = missing;

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)) : s);
const norm = (s) => s.replace(/\s+/g, " ").trim();

/** Traduit un texte écrit en français. vars remplace les {nom} du texte. */
export function t(fr, vars) {
  if (lang === "fr" || fr == null) return fill(String(fr ?? ""), vars);
  const s = String(fr);
  let out = EN[s];
  if (out === undefined && EN[norm(s)] !== undefined) {
    // Clé trouvée sans les espaces du bord : on les remet (« Connecté avec  » + e-mail).
    out = s.match(/^\s*/)[0] + EN[norm(s)] + s.match(/\s*$/)[0];
  }
  if (out === undefined) {
    // Textes déjà assemblés (messages du serveur avec un mot ou un nombre dedans).
    for (const [re, en] of EN_PATTERNS) if (re.test(s)) { out = s.replace(re, en); break; }
  }
  // Sans lettre minuscule (emoji, nombre, « XXXX-XXXX »), le texte est le même dans les deux langues.
  if (out === undefined && /\p{Ll}/u.test(s)) missing.add(s);
  return fill(out ?? s, vars);
}

/** Singulier ou pluriel selon n (« 1 mot », « 0 mot », « 2 mots » ; en anglais « 0 words »). */
export function tn(n, one, many, vars = {}) {
  const single = lang === "fr" ? n <= 1 : n === 1;
  return t(single ? one : many, { n, ...vars });
}

// --- Textes écrits dans index.html ---------------------------------------------------------
// Chaque nœud de texte garde son texte français d'origine : on peut changer de langue autant de fois qu'on veut.
const ATTRS = ["placeholder", "aria-label", "title"];
const original = new WeakMap(); // nœud de texte -> { fr, out }
const originalAttr = new WeakMap(); // élément -> { attr: { fr, out } }

function translateText(node) {
  const cur = node.data;
  let rec = original.get(node);
  if (!rec || rec.out !== cur) rec = { fr: cur }; // texte changé par le code : il devient la nouvelle référence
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

/** Traduit les textes fixes de la page (ceux d'index.html). */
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

/** Change la langue de l'interface (sans recharger) et traduit les textes fixes de la page. */
export function setLang(l) {
  const next = LANGS[l] ? l : "fr";
  document.documentElement.lang = next;
  if (next === lang && translateDom.done) return;
  lang = next;
  translateDom();
  translateDom.done = true;
}
