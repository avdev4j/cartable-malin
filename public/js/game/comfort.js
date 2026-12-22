/* Réglages de confort modifiables pendant la mission (⚙️). */
import { setSfx } from "../audio.js";
import { t } from "../i18n.js";
import { $, applyChildSettings, el, keepFocus, trapFocus } from "../util.js";
import { redrawRound } from "./round.js";
import { play } from "./state.js";
import { layoutSize } from "./tiles.js";

// ---------------------------------------------------------------------------
// Police et taille modifiables pendant la séance (« Aa »)
// ---------------------------------------------------------------------------
const PLAY_FONTS = [
  { v: "andika", label: "Andika", css: "Andika" },
  { v: "opendyslexic", label: "OpenDyslexic", css: "OpenDyslexic" },
  { v: "lexend", label: "Lexend", css: "Lexend" },
];
const PLAY_SIZES = [{ v: "normal", label: "A" }, { v: "large", label: "A+" }, { v: "xlarge", label: "A++" }];
const PLAY_THEMES = [
  { v: "cream", label: "Crème" }, { v: "pastel", label: "Pastel" },
  { v: "white", label: "Blanc" }, { v: "contrast", label: "Contraste" },
];
const READ_TOGGLES = [
  { k: "mirror_colors", label: "b d p q en couleur" },
  { k: "syllables", label: "Syllabes en couleur" },
  { k: "graphemes", label: "Sons en blocs" },
  { k: "spacing", label: "Lettres espacées" },
];
const SCREEN_TOGGLES = [{ k: "calm", label: "Mode calme" }];
/** Lecture d'un texte : une ligne sur deux en couleur. */
const TEXT_TOGGLES = [{ k: "read_alt", label: "Une ligne sur deux en couleur" }];
const SOUND_TOGGLES = [
  { k: "read_aloud", label: "Lire les consignes" },
  { k: "sounds", label: "Bruitages" },
];
const PACE_TOGGLES = [{ k: "pace", label: "Je passe moi-même à la suite", on: "manual", off: "auto" }];

function renderFontPanel() {
  const st = play.settings;
  const pick = (key, value) => {
    st[key] = value;
    applyChildSettings({ ...st });
    layoutSize();
    if (key === "sounds") setSfx(value !== false);
    // Le panneau et l'enregistrement d'abord : un souci d'affichage de l'exercice ne doit pas les bloquer.
    keepFocus($("font-panel"), renderFontPanel);
    if (play.saveSettings) play.saveSettings({ ...st }).catch(() => {});
    redrawRound();
  };
  $("font-choices").replaceChildren(...PLAY_FONTS.map((f) => el("button", {
    type: "button", className: "font-choice" + (st.font === f.v ? " active" : ""), "aria-pressed": String(st.font === f.v),
    onclick: () => pick("font", f.v),
  }, el("span", { className: "font-sample", style: `font-family:${f.css}`, textContent: t("Bonjour") }), el("small", { textContent: f.label }))));
  $("size-choices").replaceChildren(...PLAY_SIZES.map((z, i) => el("button", {
    type: "button", className: "size-choice" + ((st.size || "normal") === z.v ? " active" : ""), "aria-pressed": String((st.size || "normal") === z.v),
    style: `font-size:${18 + i * 6}px`, textContent: z.label, onclick: () => pick("size", z.v),
  })));
  // Confort de lecture : fond et aides visuelles, comme dans la fiche de l'enfant.
  $("theme-choices").replaceChildren(...PLAY_THEMES.map((th) => el("button", {
    type: "button", className: `theme-choice swatch-${th.v}` + ((st.theme || "cream") === th.v ? " active" : ""),
    "aria-pressed": String((st.theme || "cream") === th.v), textContent: t(th.label), onclick: () => pick("theme", th.v),
  })));
  const isOn = (tg) => (tg.on ? st[tg.k] === tg.on : !!st[tg.k]);
  const toggles = (list) => list.map((tg) => el("button", {
    type: "button", className: "toggle-choice" + (isOn(tg) ? " on" : ""), role: "switch", "aria-checked": String(isOn(tg)),
    onclick: () => pick(tg.k, tg.on ? (isOn(tg) ? tg.off : tg.on) : !st[tg.k]),
  }, el("span", { className: "toggle-dot", "aria-hidden": "true" }), el("span", { textContent: t(tg.label) })));
  $("read-toggles").replaceChildren(...toggles(play.kind === "read" ? READ_TOGGLES.concat(TEXT_TOGGLES) : READ_TOGGLES));
  $("screen-toggles").replaceChildren(...toggles(SCREEN_TOGGLES));
  $("sound-toggles").replaceChildren(...toggles(SOUND_TOGGLES));
  $("pace-toggles").replaceChildren(...toggles(PACE_TOGGLES));
  // En calcul, le bouton « Calcul suivant » est toujours là : le réglage ne servirait à rien.
  const noPace = play.kind === "mult" || play.kind === "read";
  $("pace-title").classList.toggle("hidden", noPace);
  $("pace-toggles").classList.toggle("hidden", noPace);
}
/** Bloque le défilement de la page derrière une fenêtre (sur iOS, overflow: hidden ne suffit pas). */
let lockedY = null;
function lockScroll(on) {
  const b = document.body;
  if (on && lockedY == null) {
    lockedY = window.scrollY;
    b.style.top = `-${lockedY}px`;
    b.classList.add("modal-open");
  } else if (!on && lockedY != null) {
    b.classList.remove("modal-open");
    b.style.top = "";
    window.scrollTo(0, lockedY);
    lockedY = null;
  }
}
export function toggleFontPanel(open) {
  const panel = $("font-panel");
  const show = open ?? panel.classList.contains("hidden");
  if (show) renderFontPanel();
  panel.classList.toggle("hidden", !show);
  $("font-backdrop").classList.toggle("hidden", !show);
  lockScroll(show);
  if (show) {
    panel.scrollTop = 0;
    if (!releasePanel) releasePanel = trapFocus(panel, $("font-close"));
  } else if (releasePanel) {
    releasePanel();
    releasePanel = null;
  }
}
let releasePanel = null;
