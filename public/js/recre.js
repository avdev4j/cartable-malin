/* La Récré : l'espace de jeux en accès libre de l'enfant, à part des missions.
   Chaque jeu est une appli (public/apps/<id>/app.js) listée dans public/apps/registry.js.
   Le guide peut désinstaller une appli pour un enfant ; par défaut, elles sont toutes installées.

   Une appli reçoit un « ctx » (le contrat commun) et ne parle qu'à lui : elle n'appelle ni l'API ni le réseau. */
import { speech, sfx, setSfx } from "./audio.js";
import { $, el, show, shuffle, displayText, isLetter, mirrorClass, articleLength, applyChildSettings } from "./util.js";
import { t, getLang } from "./i18n.js";
import { sayButton } from "./say.js";
import { APPS } from "../apps/registry.js";
import { kidGet, kidSend } from "./offline.js";

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)) : s);
/** Nom, description… d'une appli dans la langue de l'interface. */
export const appText = (v) => (v && typeof v === "object" ? v[getLang()] || v.fr : String(v || ""));
const findApp = (id) => APPS.find((a) => a.manifest && a.manifest.id === id);

let state = null; // { off: [], progress: {} }
let stopApp = null;

async function loadState() {
  state = await kidGet("/api/kid/apps");
  return state;
}

/** Les applis installées pour l'enfant, dans l'ordre du catalogue. */
const installed = () => APPS.filter((a) => !state.off.includes(a.manifest.id));

/** Écran de La Récré : une grille de grosses icônes. */
export async function showRecre(kid) {
  applyChildSettings(kid.settings);
  closeApp();
  const grid = $("recre-apps");
  grid.replaceChildren(el("li", { className: "empty", textContent: t("Chargement…") }));
  show("screen-recre");
  try { await loadState(); } catch (_) { return; }
  const apps = installed();
  if (!apps.length) {
    grid.replaceChildren(el("li", { className: "card empty", textContent: t("Pas de jeu pour l'instant. Demande à ton guide ! 🙂") }));
    return;
  }
  grid.replaceChildren(...apps.map((a) => {
    const m = a.manifest;
    const name = appText(m.name);
    return el("li", { className: "card recre-app" },
      el("button", {
        type: "button", className: "recre-open", "aria-label": t("Jouer à {name}", { name }),
        onclick: () => (location.hash = "#/kid/recre/" + m.id),
      },
        el("span", { className: "recre-icon", "aria-hidden": "true", textContent: m.icon }),
        el("span", { className: "recre-name", textContent: name })),
      sayButton(`${name}. ${appText(m.about)}`, t("Écouter le nom du jeu")));
  }));
}

/** Ouvre une appli de La Récré. */
export async function openApp(kid, id) {
  applyChildSettings(kid.settings);
  closeApp();
  if (!state) { try { await loadState(); } catch (_) { return; } }
  const app = findApp(id);
  if (!app || state.off.includes(id)) { location.hash = "#/kid/recre"; return; }
  const m = app.manifest;
  $("app-title").textContent = `${m.icon} ${appText(m.name)}`;
  const root = $("app-root");
  root.replaceChildren();
  show("screen-app");
  setSfx(kid.settings.sounds !== false);
  const ctx = makeContext(kid, app, root);
  kidSend("PUT", `/api/kid/apps/${id}`, { opened: true }).catch(() => {});
  try {
    const stop = await app.start(ctx);
    stopApp = typeof stop === "function" ? stop : null;
  } catch (err) {
    console.error(err);
    root.replaceChildren(el("p", { className: "card empty", textContent: t("Ce jeu ne marche pas pour l'instant. Reviens à La Récré.") }));
  }
}

export function closeApp() {
  if (stopApp) { try { stopApp(); } catch (_) { /* tant pis */ } }
  stopApp = null;
  speech.stop();
}

/**
 * Le contrat commun donné à chaque appli. Tout ce dont un jeu a besoin passe par ici :
 * mots de l'enfant, voix, réglages de lecture, textes traduits, sauvegarde de ce qui a poussé.
 */
function makeContext(kid, app, root) {
  const id = app.manifest.id;
  const settings = { ...kid.settings };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let progress = (state.progress && state.progress[id]) || {};
  let wordsBase = "/api/kid/words";
  const audioUrl = (w) => (w.has_audio ? `${wordsBase}/${w.id}/audio?v=${w.audio_v}` : null);
  return {
    /** L'élément où l'appli dessine. */
    root,
    /** Réglages de l'enfant (police, fond, mode calme, rythme…). Déjà appliqués à la page. */
    settings,
    /** Vrai si l'appli doit éviter les animations (mode calme ou appareil réglé sur « moins d'animations »). */
    calm: !!settings.calm || reduced,
    /** Langue de l'interface : « fr » ou « en ». */
    lang: getLang(),
    /** Traduit un texte écrit en français : d'abord le dictionnaire de l'appli (export en), puis celui de l'app. */
    t(fr, vars) {
      if (getLang() !== "fr" && app.en && app.en[fr] !== undefined) return fill(app.en[fr], vars);
      return t(fr, vars);
    },
    /** Mots pour une partie (10 au plus), dans la langue de l'enfant : { lang, words: [{ id, text, lang, silent, … }] }. */
    async words() { return kidGet("/api/kid/apps/words"); },
    /** Lit un mot avec la voix enregistrée par le guide, sinon la voix du navigateur. */
    sayWord(word, onEnd) { speech.say(word.text, { audioUrl: audioUrl(word), lang: word.lang || "fr", onEnd }); },
    /** Lit une consigne dans la langue de l'interface. */
    say(text, onEnd) { speech.say(text, { onEnd }); },
    /**
     * Les lettres d'un mot telles qu'on les montre à l'enfant : majuscule au début (sauf réglage), lettres muettes,
     * couleur des lettres qui se ressemblent. fixed : l'article et les signes (« La », l'espace, l'apostrophe),
     * à afficher tout faits ; les autres sont à trouver.
     */
    letters(word) {
      const chars = displayText(word.text);
      const art = articleLength(word.text, word.lang || "fr");
      const silent = word.silent || [];
      return chars.map((ch, ci) => ({ ch, silent: silent.includes(ci), fixed: !isLetter(ch) || ci < art, mirror: mirrorClass(ch) }));
    },
    /** Classes CSS d'une lettre en tuile (mêmes couleurs et lettres muettes grisées que dans les missions). */
    tileClass(letter) { return "tile" + (letter.silent ? " silent" : "") + (letter.mirror ? " " + letter.mirror : ""); },
    /** Petits sons du jeu (coupés si l'enfant les a coupés). */
    sfx: { good: () => sfx.good(), drop: () => sfx.drop(), end: () => sfx.end() },
    /** Ce que l'enfant a déjà fait dans l'appli (gardé d'une partie à l'autre). */
    get progress() { return progress; },
    /** Garde la progression (8 000 caractères de JSON au plus). items : mots ou calculs travaillés depuis la dernière fois. */
    async save(data, { items = 0 } = {}) {
      progress = data;
      state.progress[id] = data;
      // Sans internet, la sauvegarde reste sur l'appareil et part au retour du réseau.
      try { await kidSend("PUT", `/api/kid/apps/${id}`, { data, items }); } catch (_) { /* gardé ici, on réessaiera */ }
    },
    /** Revient à La Récré. */
    exit() { location.hash = "#/kid/recre"; },
    /** Petits outils pour dessiner. */
    el, shuffle,
  };
}
