/* Activité « lecture d'un texte » : le texte du guide, mis en forme, page par page. */
import { speech } from "../audio.js";
import { t } from "../i18n.js";
import { drawBands, READ_DEFAULTS, readPages, renderPage } from "../reading.js";
import { sayText } from "../say.js";
import { pageKey, pageText } from "../sentence.js";
import { $, serverLabel, show } from "../util.js";
import { clearPause, saveReadPause } from "./pause.js";
import { showEnd } from "./results.js";
import { INSTRUCTIONS, play, sendPlay } from "./state.js";

// ---------------------------------------------------------------------------
// Lecture d'un texte adapté : le texte du guide, mis en forme, page par page
// ---------------------------------------------------------------------------
/**
 * La mise en forme choisie par le guide s'applique à la lecture. L'enfant peut la changer avec ⚙️,
 * le temps de la mission : ses propres réglages ne changent pas pour les autres missions.
 */
export function startReadSettings(data) {
  const r = data.read || {};
  const f = { ...READ_DEFAULTS, ...(r.format || {}) };
  play.read = { text: r.text || "", lang: r.lang === "en" ? "en" : "fr", chunk: f.chunk, format: f, pages: readPages(r.text, f.chunk), page: 0, heard: new Set(), shown: false,
    voices: r.voices || {}, voices_base: r.voices_base };
  Object.assign(play.settings, { font: f.font, size: f.size, syllables: f.syllables, mirror_colors: f.mirror, graphemes: f.sounds, spacing: f.letters, read_alt: f.alt_lines });
  play.saveSettings = null;
  speech.prefetch(play.read.pages.map(voiceUrl).filter(Boolean));
}

/** La voix du guide pour une page, s'il l'a enregistrée. */
function voiceUrl(page) {
  const r = play.read, key = pageKey(page), v = r.voices[key];
  return v ? `${r.voices_base}/${key}/audio?v=${v}` : null;
}

/** Mise en forme du moment : celle du guide, avec les changements faits par l'enfant dans ⚙️. */
function readFormatNow() {
  const st = play.settings, f = play.read.format;
  return { ...f, font: st.font || f.font, size: st.size || f.size, syllables: !!st.syllables, mirror: !!st.mirror_colors, sounds: !!st.graphemes, letters: !!st.spacing, alt_lines: !!st.read_alt };
}

export function startReading(resume = null) {
  play.read.page = resume ? resume.page : 0;
  play.read.heard = new Set(resume ? resume.heard : []);
  play.read.shown = true;
  show("screen-game");
  $("screen-game").classList.remove("writing", "sums"); // serrés pour le clavier ou le calcul d'une mission d'avant
  ["hint-btn", "mult-stages", "model-wrap", "game-area"].forEach((id) => $(id).classList.add("hidden"));
  $("progress-dots").replaceChildren();
  $("read-area").classList.remove("hidden");
  $("list-name").textContent = serverLabel(play.name);
  drawRead();
  if (play.settings.read_aloud && !play.saidInstr.has("read")) {
    play.saidInstr.add("read");
    setTimeout(() => sayText(INSTRUCTIONS.read), 300);
  }
}

export function drawRead() {
  const r = play.read;
  stopSaying();
  const n = r.pages.length;
  r.sentences = renderPage($("read-text"), r.pages[r.page], readFormatNow(), r.lang);
  for (const w of $("read-text").querySelectorAll(".rw")) if (r.heard.has(w.dataset.word.toLocaleLowerCase(r.lang))) w.classList.add("heard");
  $("progress-text").textContent = `${r.page + 1}/${n}`;
  const bar = $("progress-bar");
  bar.setAttribute("aria-valuemax", String(n));
  bar.setAttribute("aria-valuenow", String(r.page + 1));
  bar.setAttribute("aria-valuetext", t("Partie {i} sur {n}", { i: r.page + 1, n }));
  $("progress-fill").style.width = (n > 1 ? (r.page / (n - 1)) * 100 : 100) + "%";
  $("read-prev").classList.toggle("hidden", r.page === 0);
  const last = r.page === n - 1;
  $("read-next").textContent = last ? t("✔ J'ai fini de lire") : t("➡ Suite");
}

export function turnPage(d) {
  const r = play && play.read;
  if (!r) return;
  if (d > 0 && r.page === r.pages.length - 1) return finishReading();
  r.page = Math.max(0, Math.min(r.pages.length - 1, r.page + d));
  drawRead();
  saveReadPause();
  $("read-text").scrollIntoView({ block: "nearest" });
}

/** Un mot touché : il est lu à voix haute, et sa ligne est mise en avant. */
export function onReadTap(e) {
  const w = e.target.closest && e.target.closest(".rw");
  if (!w || !play || !play.read) return;
  const r = play.read;
  stopSaying();
  document.querySelectorAll("#read-text .rw.saying").forEach((x) => x.classList.remove("saying"));
  w.classList.add("saying", "heard");
  r.heard.add(w.dataset.word.toLocaleLowerCase(r.lang));
  drawBands($("read-text"), w);
  speech.say(w.dataset.word, { lang: r.lang, slow: true, onEnd: () => w.classList.remove("saying") });
}

/** 🔊 : la voix du guide s'il a enregistré la page ; sinon la voix de l'appareil, phrase par phrase, la phrase lue surlignée.
 *  Un deuxième appui arrête. */
export function sayPage() {
  const r = play.read;
  if (!r.shown) return;
  if (r.saying) return stopSaying();
  const token = {};
  r.saying = token;
  $("speak-btn").classList.add("speaking");
  const next = (i) => {
    if (r.saying !== token) return;
    document.querySelectorAll("#read-text .rsent.saying").forEach((x) => x.classList.remove("saying"));
    if (i >= r.sentences.length) return stopSaying();
    $("read-text").querySelector(`.rsent[data-s="${i}"]`)?.classList.add("saying");
    speech.say(r.sentences[i], { lang: r.lang, onEnd: () => setTimeout(() => next(i + 1), 250) });
  };
  const audioUrl = voiceUrl(r.pages[r.page]);
  if (audioUrl) speech.say(pageText(r.pages[r.page]), { audioUrl, lang: r.lang, onEnd: () => { if (r.saying === token) stopSaying(); } });
  else next(0);
}
function stopSaying() {
  const r = play && play.read;
  if (r && r.saying) { r.saying = null; speech.stop(); }
  $("speak-btn").classList.remove("speaking");
  document.querySelectorAll("#read-text .saying").forEach((x) => x.classList.remove("saying"));
}

function finishReading() {
  const r = play.read;
  stopSaying();
  clearPause();
  r.shown = false;
  $("read-area").classList.add("hidden");
  $("game-area").classList.remove("hidden");
  // Pas de note : on garde seulement que le texte a été lu, et les mots que l'enfant a voulu entendre.
  sendPlay("results", {
    list_id: "read", list_name: play.name, play_id: play.playId,
    words: [{ word_id: "read", heard: [...r.heard] }],
  }).catch(() => {});
  showEnd();
}
