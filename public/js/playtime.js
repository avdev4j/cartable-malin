/* Playtime: the child's area for games to open freely, separate from the missions.
   Each game is an app (public/apps/<id>/app.js) listed in public/apps/registry.js.
   The guide can uninstall an app for a child; by default, they are all installed.

   An app receives a "ctx" (the common contract) and only talks to it: it calls neither the API nor the network. */
import { speech, sfx, setSfx } from "./audio.js";
import { $, el, show, shuffle, displayText, isLetter, mirrorClass, articleLength, applyChildSettings } from "./util.js";
import { t, getLang } from "./i18n.js";
import { sayButton } from "./say.js";
import { APPS } from "../apps/registry.js";
import { kidGet, kidSend } from "./offline.js";

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)) : s);
/** An app's name, description… in the interface language. */
export const appText = (v) => (v && typeof v === "object" ? v[getLang()] || v.fr : String(v || ""));
const findApp = (id) => APPS.find((a) => a.manifest && a.manifest.id === id);

let state = null; // { off: [], progress: {} }
let stopApp = null;

async function loadState() {
  state = await kidGet("/api/kid/apps");
  return state;
}

/** The apps installed for the child, in the order of the catalog. */
const installed = () => APPS.filter((a) => !state.off.includes(a.manifest.id));

/** Playtime screen: a grid of big icons. */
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

/** Opens a Playtime app. */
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
  if (stopApp) { try { stopApp(); } catch (_) { /* never mind */ } }
  stopApp = null;
  speech.stop();
}

/**
 * The common contract given to each app. Everything a game needs goes through here:
 * the child's words, voice, reading settings, translated texts, saving what has grown.
 */
function makeContext(kid, app, root) {
  const id = app.manifest.id;
  const settings = { ...kid.settings };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let progress = (state.progress && state.progress[id]) || {};
  let wordsBase = "/api/kid/words";
  const audioUrl = (w) => (w.has_audio ? `${wordsBase}/${w.id}/audio?v=${w.audio_v}` : null);
  return {
    /** The element where the app draws. */
    root,
    /** The child's settings (font, background, calm mode, pace…). Already applied to the page. */
    settings,
    /** True if the app must avoid animations (calm mode, or a device set to "reduce motion"). */
    calm: !!settings.calm || reduced,
    /** Interface language: "fr" or "en". */
    lang: getLang(),
    /** Translates a text written in French: first the app's dictionary (en export), then the main app's. */
    t(fr, vars) {
      if (getLang() !== "fr" && app.en && app.en[fr] !== undefined) return fill(app.en[fr], vars);
      return t(fr, vars);
    },
    /** Words for a game (10 at most), in the child's language: { lang, words: [{ id, text, lang, silent, … }] }. */
    async words() { return kidGet("/api/kid/apps/words"); },
    /** Reads a word with the voice recorded by the guide, otherwise the browser's voice. */
    sayWord(word, onEnd) { speech.say(word.text, { audioUrl: audioUrl(word), lang: word.lang || "fr", onEnd }); },
    /** Reads an instruction in the interface language. */
    say(text, onEnd) { speech.say(text, { onEnd }); },
    /**
     * The letters of a word as shown to the child: capital at the start (unless set otherwise), silent letters,
     * colour of look-alike letters. fixed: the article and the signs (« La », the space, the apostrophe),
     * to display ready-made; the others are to be found.
     */
    letters(word) {
      const chars = displayText(word.text);
      const art = articleLength(word.text, word.lang || "fr");
      const silent = word.silent || [];
      return chars.map((ch, ci) => ({ ch, silent: silent.includes(ci), fixed: !isLetter(ch) || ci < art, mirror: mirrorClass(ch) }));
    },
    /** CSS classes of a letter tile (same colours and greyed silent letters as in the missions). */
    tileClass(letter) { return "tile" + (letter.silent ? " silent" : "") + (letter.mirror ? " " + letter.mirror : ""); },
    /** Small sounds of the game (off if the child turned them off). */
    sfx: { good: () => sfx.good(), drop: () => sfx.drop(), end: () => sfx.end() },
    /** What the child has already done in the app (kept from one game to the next). */
    get progress() { return progress; },
    /** Keeps the progress (8,000 characters of JSON at most). items: words or sums worked on since last time. */
    async save(data, { items = 0 } = {}) {
      progress = data;
      state.progress[id] = data;
      // Without internet, the save stays on the device and goes out when the network comes back.
      try { await kidSend("PUT", `/api/kid/apps/${id}`, { data, items }); } catch (_) { /* kept here, we will try again */ }
    },
    /** Goes back to Playtime. */
    exit() { location.hash = "#/kid/recre"; },
    /** Small tools for drawing. */
    el, shuffle,
  };
}
