/* Enregistrer sa voix pour plusieurs mots à la suite : un mot à l'écran, 🎙 puis « Suivant ». */
import { api } from "./api.js";
import { speech, recorder } from "./audio.js";
import { askConfirm, el, displayText, toast, trapFocus } from "./util.js";
import { t } from "./i18n.js";

const wordUrl = (w) => (w.has_audio ? `/api/words/${w.id}/audio?v=${w.audio_v}` : null);

/** Efface la voix du guide (url : son adresse), après confirmation. Renvoie true si elle est effacée ; w est mis à jour. */
export async function deleteVoice(w, url) {
  if (!(await askConfirm(t("L'enfant entendra la voix de l'appareil à la place."), { title: t("Effacer ta voix ?"), ok: t("Effacer"), danger: true }))) return false;
  try { await api.del(url); } catch (err) { toast(err.message, "bad"); return false; }
  speech.stop();
  w.has_audio = false;
  return true;
}

/**
 * words : les mots à enregistrer (objets de /api/words, mis à jour sur place). onClose est appelé à la fin.
 * opts permet d'enregistrer autre chose que des mots (les consignes) : adresse d'écoute (audioUrl), adresse pour envoyer et effacer (voiceUrl), libellé.
 * seconds : durée au plus ; long : page de texte (pas de réécoute automatique).
 */
export function recordWords(words, onClose, opts = {}) {
  const audioUrl = opts.audioUrl || wordUrl;
  const voiceUrl = opts.voiceUrl || ((w) => `/api/words/${w.id}/audio`);
  const unit = opts.unit || t("Mot");
  // Langue de la voix de secours : celle de chaque mot ; pour les consignes, celle de l'interface.
  const langOf = (w) => w.lang || opts.lang || "fr";
  const show = opts.show || ((w) => displayText(w.text).join(""));
  if (!words.length) return;
  if (!recorder.supported) { toast(t("Le micro n'est pas disponible sur cet appareil."), "bad"); return; }
  let i = 0;
  let done = 0;
  const overlay = el("div", { className: "overlay", role: "dialog", "aria-modal": "true", "aria-label": t("Enregistrer ma voix") });
  const close = () => {
    recorder.cancel(); // fermer pendant un enregistrement : il est abandonné, l'ancienne voix reste
    speech.stop();
    release();
    overlay.remove();
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("hashchange", close);
    onClose && onClose(done);
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  window.addEventListener("hashchange", close);

  function render() {
    const w = words[i];
    const recording = recorder.isRecording("batch");
    const box = el("div", { className: "card record-box" },
      el("div", { className: "record-head" },
        el("span", { className: "hint", textContent: t("{unit} {i} sur {n}", { unit, i: i + 1, n: words.length }) }),
        el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Fermer"), onclick: close })),
      el("p", { className: "record-word" + (opts.unit ? " record-phrase" : "") + (opts.long ? " record-page" : ""), textContent: show(w) }),
      el("p", { className: "hint", textContent: recording ? t("Je t'écoute… touche ⏹ quand tu as fini.") : w.has_audio ? t("✅ Ta voix est enregistrée. Tu peux la réécouter ou recommencer.") : (opts.unit ? opts.long ? t("Touche 🎙 et lis la page. Trois minutes au plus.") : t("Touche 🎙 et lis la phrase clairement.") : t("Touche 🎙 et dis le mot clairement.")) }),
      el("div", { className: "record-actions" },
        el("button", {
          type: "button", className: "btn btn-giant btn-mic" + (recording ? " recording" : ""),
          textContent: recording ? "⏹" : "🎙", "aria-label": recording ? t("Arrêter") : t("Enregistrer {mot}", { mot: w.text }),
          onclick: () => toggle(w),
        }),
        el("button", {
          type: "button", className: "btn btn-big btn-secondary", textContent: "🔊", "aria-label": t("Écouter"), disabled: recording,
          onclick: () => speech.say(w.text, { audioUrl: audioUrl(w), lang: langOf(w) }),
        }),
        w.has_audio && !recording ? el("button", { type: "button", className: "btn btn-small btn-del-text", textContent: t("🗑 Effacer ma voix"), onclick: () => remove(w) }) : null),
      w.unsent && !recording ? el("div", { className: "record-actions" }, el("button", { type: "button", className: "btn btn-secondary", textContent: t("🔁 Envoyer à nouveau"), onclick: () => send(w, w.unsent) })) : null,
      el("div", { className: "record-nav" },
        el("button", { type: "button", className: "btn btn-ghost", textContent: t("⬅ Précédent"), disabled: i === 0 || recording, onclick: () => { speech.stop(); i--; render(); } }),
        el("button", {
          type: "button", className: "btn btn-go", disabled: recording,
          textContent: i === words.length - 1 ? t("🏁 Terminer") : w.has_audio ? t("Suivant ➡") : t("Passer ➡"),
          onclick: () => { if (i === words.length - 1) close(); else { speech.stop(); i++; render(); } },
        })));
    overlay.replaceChildren(box);
    // Le bouton touché a été redessiné : le focus revient sur le micro, l'action principale.
    if (!overlay.contains(document.activeElement)) box.querySelector(".btn-mic")?.focus({ preventScroll: true });
  }

  /** Envoi refusé ou sans réseau : l'enregistrement reste là, pour l'envoyer à nouveau sans relire. */
  async function send(w, blob) {
    try {
      const r = await api.put(voiceUrl(w), blob);
      if (!w.has_audio) done++;
      w.has_audio = true;
      w.audio_v = r.audio_v;
      w.unsent = null;
    } catch (err) {
      w.unsent = blob;
      toast(err.message, "bad");
    }
    if (!overlay.isConnected) return;
    render();
    if (!opts.long && !w.unsent) speech.say(w.text, { audioUrl: audioUrl(w), lang: langOf(w) });
  }

  async function remove(w) {
    if (!(await deleteVoice(w, voiceUrl(w)))) return;
    done--;
    render();
  }

  async function toggle(w) {
    if (recorder.isRecording("batch")) { recorder.stop(); return; }
    speech.stop();
    try {
      await recorder.start("batch", async (blob) => {
        render();
        if (blob) await send(w, blob);
      }, { seconds: opts.seconds, long: opts.long });
      render();
    } catch (err) {
      toast(err && err.name === "NotAllowedError" ? t("Le micro est refusé : autorise-le dans les réglages du navigateur.") : t("Le micro n'a pas pu démarrer."), "bad");
    }
  }

  document.body.append(overlay);
  const release = trapFocus(overlay, () => overlay.querySelector(".btn-mic"));
  render();
}
