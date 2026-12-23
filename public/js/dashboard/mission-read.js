/* Mission « lecture d'un texte » : le texte collé ou scanné et sa mise en forme. */
import { t, tn } from "../i18n.js";
import { readPhoto } from "../ocr.js";
import { READ_DEFAULTS, readPages, renderPage } from "../reading.js";
import { recordWords } from "../recordall.js";
import { cleanText, pageKey, pageText } from "../sentence.js";
import { api } from "../api.js";
import { recorder } from "../audio.js";
import { $, el, keepFocus } from "../util.js";
import { countWords, updateCreateButton } from "./mission-form.js";
import { state, wordLangChoice } from "./state.js";

// --- Lecture d'un texte : le texte (collé ou scanné) et sa mise en forme ---------------
const MAX_READ_TEXT = 6000;
/** Mise en forme de départ : celle de l'enfant (police, taille, couleurs), avec des espaces larges. */
export function childFormat(childId) {
  const st = state.children.find((c) => c.id === childId)?.settings || {};
  return { ...READ_DEFAULTS, font: st.font || READ_DEFAULTS.font, size: st.size === "xlarge" ? "xlarge" : "large",
    syllables: st.syllables ?? READ_DEFAULTS.syllables, mirror: !!st.mirror_colors, sounds: !!st.graphemes, letters: !!st.spacing };
}
/** Début d'un texte, pour la liste des missions. */
export const excerpt = (text, n = 90) => { const s = String(text || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n).replace(/\s\S*$/, "") + " …" : s; };

export function renderRead() {
  const d = state.draft;
  $("session-read-lang").replaceChildren(wordLangChoice(d.lang, (lang) => { d.lang = lang; renderRead(); }));
  $("session-read-lang").firstChild.setAttribute("aria-label", t("Langue du texte"));
  $("session-read-lang").querySelector(".lang-choice-label").textContent = t("🌍 Texte en");
  if ($("session-read-text").value !== d.config.text) $("session-read-text").value = d.config.text || "";
  renderReadCount();
  renderReadFormat();
}
export function renderReadCount() {
  const text = state.draft.config.text || "";
  const n = countWords(text);
  $("session-read-count").textContent = n ? tn(n, "{n} mot", "{n} mots") + " · " + t("{n} caractères sur {max}", { n: text.length, max: MAX_READ_TEXT }) : "";
  $("session-read-clear").classList.toggle("hidden", !text);
  renderReadPreview();
}

/** Choix de la mise en forme : des boutons pour les valeurs, des cases pour les aides. */
const READ_CHOICES = [
  ["chunk", "Le texte s'affiche", [["all", "en entier"], ["para", "un paragraphe à la fois"], ["sentence", "une phrase à la fois"]]],
  ["font", "Police", [["andika", "Andika"], ["opendyslexic", "OpenDyslexic"], ["lexend", "Lexend"]]],
  ["size", "Taille des lettres", [["normal", "A"], ["large", "A+"], ["xlarge", "A++"]]],
  ["line", "Espace entre les lignes", [["normal", "normal"], ["large", "grand"], ["xlarge", "très grand"]]],
  ["words", "Espace entre les mots", [["normal", "normal"], ["large", "grand"]]],
];
const READ_CHECKS = [
  ["syllables", "Syllabes en couleur (une sur deux)"],
  ["mirror", "b d p q en couleur"],
  ["sounds", "Sons en blocs (« ou », « ch »… reliés par un arc)"],
  ["letters", "Lettres espacées"],
  ["alt_lines", "Une ligne sur deux sur fond de couleur"],
];
function renderReadFormat() {
  const f = state.draft.config.format;
  const set = (k, v) => { f[k] = v; keepFocus($("session-read-options"), renderReadFormat); };
  $("session-read-options").replaceChildren(
    ...READ_CHOICES.map(([k, label, opts]) => el("div", { className: "read-format-row", role: "group", "aria-label": t(label) },
      el("span", { textContent: t(label) }),
      el("div", { className: "read-format-choices" }, ...opts.map(([v, text]) => el("button", {
        type: "button", className: "choice" + (f[k] === v ? " active" : ""), "aria-pressed": String(f[k] === v), textContent: t(text),
        onclick: () => set(k, v),
      }))))),
    ...READ_CHECKS.map(([k, label]) => el("label", { className: "check" },
      el("input", { type: "checkbox", checked: !!f[k], onchange: (e) => set(k, e.target.checked) }), " " + t(label))));
  renderReadPreview();
}
// --- La voix du guide, une par page ----------------------------------------------------
let voices = {}; // page -> version
let voicesFor = null; // la mission ouverte quand on les a prises au serveur
const pagesOf = (config) => readPages(cleanText(config.text), config.format.chunk);
async function loadVoices() {
  try { voices = await api.get("/api/read-voices"); } catch (_) { /* on garde ce qu'on avait */ }
}
/** Lire le texte à voix haute, page par page. L'enfant entend cette voix en touchant 🔊. */
export async function recordPages(config, lang, onClose = () => {}) {
  await loadVoices();
  const url = (w) => `/api/read-voices/${w.id}/audio`;
  // La même page deux fois dans le texte (un refrain) : un seul enregistrement.
  const pages = [...new Map(pagesOf(config).map((p) => [pageKey(p), pageText(p)]))];
  recordWords(pages.map(([id, text]) => ({ id, text, has_audio: !!voices[id], audio_v: voices[id] || 0 })), async () => { await loadVoices(); onClose(); }, {
    unit: t("Partie"), show: (w) => w.text, lang, long: true, seconds: 180,
    audioUrl: (w) => (w.has_audio ? `${url(w)}?v=${w.audio_v}` : null), putUrl: url, deleteUrl: url,
  });
}
async function renderReadVoice() {
  const box = $("session-read-voice");
  if (voicesFor !== state.draft) { voicesFor = state.draft; await loadVoices(); }
  const d = state.draft;
  if (!d || d.kind !== "read") return;
  const keys = [...new Set(pagesOf(d.config).map(pageKey))];
  const n = keys.filter((k) => voices[k]).length;
  box.classList.toggle("hidden", !keys.length || !recorder.supported);
  $("session-read-voice-count").textContent = tn(n, "{n} partie enregistrée sur {total}", "{n} parties enregistrées sur {total}", { total: keys.length });
}
export const recordDraft = () => recordPages(state.draft.config, state.draft.lang, renderReadVoice);

export function renderReadPreview() {
  const d = state.draft;
  if (!d || d.kind !== "read") return;
  renderReadVoice();
  const pages = readPages(d.config.text, d.config.format.chunk);
  const box = $("session-read-preview");
  if (!pages.length) { box.className = ""; box.replaceChildren(el("p", { className: "hint", textContent: t("Le texte apparaîtra ici.") })); return; }
  renderPage(box, pages[0], d.config.format, d.lang);
  if (pages.length > 1) box.append(el("p", { className: "hint", textContent: tn(pages.length, "{n} partie", "{n} parties") + " · " + t("l'enfant passe à la suivante quand il veut.") }));
}

/** Photo d'une page : le texte lu est ajouté à la fin, à relire. */
export async function scanPage(file) {
  const d = state.draft;
  const status = $("session-read-ocr");
  const btn = $("session-read-scan");
  btn.disabled = true;
  status.textContent = t("Lecture de la photo…");
  try {
    const text = await readPhoto(file, d.lang, (p) => { status.textContent = t("Lecture de la photo… {p} %", { p: Math.round(p * 100) }); });
    if (state.draft !== d) return;
    if (!text) { status.textContent = t("Aucun texte trouvé sur la photo. Essaie avec une photo plus nette et bien éclairée."); return; }
    d.config.text = ((d.config.text || "").trim() ? d.config.text.trim() + "\n\n" : "") + text;
    if (d.config.text.length > MAX_READ_TEXT) d.config.text = d.config.text.slice(0, MAX_READ_TEXT);
    status.textContent = tn(countWords(text), "{n} mot lu sur la photo. Relis le texte et corrige-le si besoin.", "{n} mots lus sur la photo. Relis le texte et corrige-le si besoin.");
    renderRead();
    updateCreateButton();
  } catch (err) {
    console.warn(err);
    status.textContent = t("La photo n'a pas pu être lue. Tu peux coller le texte à la place.");
  } finally {
    btn.disabled = false;
  }
}
