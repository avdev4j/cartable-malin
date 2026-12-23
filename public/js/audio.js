/* Audio de Cartable Malin : voix (enregistrement du parent, voix serveur ou navigateur),
 * micro, petits sons et confettis. */
import { getLang, voiceLang } from "./i18n.js";

function setAudioSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (_) { /* ignore */ }
}

/** Micro : un toucher pour démarrer, un toucher pour arrêter (arrêt auto après 6 s). */
export const recorder = (() => {
  let active = null; // { mr, stream, key, timer }
  let turn = 0; // un abandon pendant que le micro s'ouvre : il est refermé dès qu'il arrive
  const supported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const pickType = () =>
    ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
  return {
    supported,
    isRecording: (key) => !!active && (key == null || active.key === key),
    /** onDone(blob) est appelé à l'arrêt, avec l'enregistrement. seconds : durée au plus ; long : son plus léger, pour une page de texte. */
    async start(key, onDone, { seconds = 6, long = false } = {}) {
      if (active) this.stop();
      const mine = ++turn;
      // iOS : la session audio est en « lecture seule » (playback) pour ignorer le mode silencieux ;
      // il faut la passer en « play-and-record » sinon le micro est refusé.
      setAudioSession("play-and-record");
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        setAudioSession("playback");
        throw err;
      }
      if (mine !== turn) { stream.getTracks().forEach((t) => t.stop()); setAudioSession("playback"); return; }
      const type = pickType();
      let mr;
      try {
        mr = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), ...(long ? { audioBitsPerSecond: 32000 } : {}) });
      } catch (_) {
        mr = new MediaRecorder(stream); // le navigateur choisit le format
      }
      const chunks = [];
      let size = 0;
      mr.ondataavailable = (e) => {
        if (!e.data || !e.data.size) return;
        chunks.push(e.data);
        size += e.data.size;
        if (size > 950 * 1024 && active && active.mr === mr) this.stop(); // le serveur refuse plus de 1 Mo : on garde ce qui est dit
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setAudioSession("playback");
        const blob = new Blob(chunks, { type: mr.mimeType || type || "audio/mp4" });
        onDone && onDone(blob.size > 0 ? blob : null);
      };
      active = { mr, stream, key, timer: setTimeout(() => this.stop(), seconds * 1000) };
      mr.start(250);
    },
    /** Arrête sans garder l'enregistrement en cours. */
    cancel() {
      turn++;
      if (!active) return;
      const { mr, stream } = active;
      mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setAudioSession("playback"); };
      this.stop();
    },
    stop() {
      if (!active) return;
      clearTimeout(active.timer);
      const { mr } = active;
      active = null;
      if (mr.state !== "inactive") mr.stop();
    },
  };
})();


export const speech = (() => {
  const synth = window.speechSynthesis;
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const voices = {}; // langue (fr, en) -> voix choisie
  let unlocked = false;
  const player = new Audio();
  player.preload = "auto";
  player.setAttribute("playsinline", "");
  let current = null; // garde une référence : sinon certains navigateurs « oublient » la phrase
  // Voix préférées par langue, et la variante régionale à privilégier (fr-FR, en-GB).
  const PREFERRED = {
    fr: { region: /fr[-_]FR/i, names: ["Amélie", "Thomas", "Audrey", "Google français", "Marie", "Denise", "Hortense", "Julie"] },
    en: { region: /en[-_]GB/i, names: ["Daniel", "Kate", "Serena", "Google UK English Female", "Libby", "Sonia", "Samantha", "Google US English"] },
  };
  const pickVoice = () => {
    if (!synth) return;
    const all = synth.getVoices();
    for (const [l, pref] of Object.entries(PREFERRED)) {
      // Toutes les voix de la langue (y compris « Google français », qui n'est pas locale).
      const list = all.filter((v) => new RegExp("^" + l, "i").test(v.lang));
      voices[l] =
        list.find((v) => pref.region.test(v.lang) && pref.names.some((p) => v.name.includes(p))) ||
        list.find((v) => pref.region.test(v.lang)) ||
        list.find((v) => pref.names.some((p) => v.name.includes(p))) ||
        list[0] || null;
    }
  };
  if (synth) {
    pickVoice();
    synth.addEventListener?.("voiceschanged", pickVoice);
  }

  // iOS : la synthèse ne parle qu'après une première phrase lancée pendant un geste
  // de l'utilisateur, et le bouton « silencieux » peut couper le son de la page.
  // On « déverrouille » donc l'audio au tout premier toucher, n'importe où.
  const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    setAudioSession("playback");
    try {
      // Joue un son vide sur le lecteur partagé : iOS l'autorise ensuite à jouer sans geste.
      player.src = SILENT_WAV;
      player.dataset.src = "";
      player.play().catch(() => {});
    } catch (_) { /* ignore */ }
    if (synth) {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      u.lang = voiceLang();
      synth.speak(u);
    }
  }
  ["pointerdown", "touchend", "click", "keydown"].forEach((ev) =>
    window.addEventListener(ev, unlock, { capture: true, passive: true })
  );

  function speakNow(text, slow, onEnd, withVoice, lang) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voiceLang(lang);
    const voice = voices[lang];
    if (withVoice && voice) u.voice = voice;
    // iOS parle déjà lentement : on ralentit moins qu'ailleurs.
    u.rate = isIOS ? (slow ? 0.6 : 0.9) : (slow ? 0.5 : 0.8);
    let started = false;
    u.onstart = () => { started = true; document.getElementById("sound-hint")?.classList.add("hidden"); };
    u.onend = u.onerror = () => { if (current === u) current = null; onEnd && onEnd(); };
    current = u;
    synth.resume(); // Chrome peut rester bloqué en pause
    synth.speak(u);
    // Filet de sécurité : si rien ne démarre (voix indisponible), on réessaie sans choisir de voix.
    setTimeout(() => {
      if (started || current !== u) return;
      if (withVoice && voice) {
        synth.cancel();
        speakNow(text, slow, onEnd, false, lang);
      } else {
        document.getElementById("sound-hint")?.classList.remove("hidden");
      }
    }, 1500);
  }

  // --- Voix générée par le serveur (fichier MP3), solution principale ---
  const ttsUrl = (text, lang = "fr") => "/api/tts?text=" + encodeURIComponent(text.normalize("NFC").replace(/\s+/g, " ").trim()) + (lang === "fr" ? "" : "&lang=" + lang);
  let serverOK = false; // activée seulement si probeServer() trouve une voix serveur

  function speakWithBrowser(text, slow, onEnd, lang) {
    if (!synth) { document.getElementById("sound-hint")?.classList.remove("hidden"); onEnd && onEnd(); return; }
    if (synth.speaking || synth.pending) {
      // Sur Safari, parler juste après cancel() est souvent ignoré : on laisse un court délai.
      synth.cancel();
      setTimeout(() => speakNow(text, slow, onEnd, true, lang), 120);
    } else {
      speakNow(text, slow, onEnd, true, lang);
    }
  }

  function speakWithServer(text, slow, onEnd, lang) {
    const src = ttsUrl(text, lang);
    try { synth && synth.cancel(); } catch (_) { /* ignore */ }
    player.pause();
    if (player.dataset.src !== src) {
      player.src = src;
      player.dataset.src = src;
    } else {
      try { player.currentTime = 0; } catch (_) { /* ignore */ }
    }
    const rate = slow ? 0.65 : 1;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    player.preservesPitch = true;
    player.onplaying = () => { player.playbackRate = rate; document.getElementById("sound-hint")?.classList.add("hidden"); };
    player.onended = () => onEnd && onEnd();
    player.onerror = () => {
      // Serveur indisponible : on bascule sur la voix du navigateur.
      serverOK = false;
      player.dataset.src = "";
      speakWithBrowser(text, slow, onEnd, lang);
    };
    const p = player.play();
    if (p && p.catch) p.catch((err) => { if (err && err.name === "NotAllowedError") onEnd && onEnd(); });
  }

  function playUrl(url, slow, onEnd, text, lang) {
    try { synth && synth.cancel(); } catch (_) { /* ignore */ }
    player.pause();
    if (player.dataset.src !== url) {
      player.src = url;
      player.dataset.src = url;
    } else {
      try { player.currentTime = 0; } catch (_) { /* ignore */ }
    }
    const rate = slow ? 0.75 : 1;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    player.preservesPitch = true;
    player.onplaying = () => { player.playbackRate = rate; document.getElementById("sound-hint")?.classList.add("hidden"); };
    player.onended = () => onEnd && onEnd();
    player.onerror = () => { player.dataset.src = ""; speakWithBrowser(text, slow, onEnd, lang); };
    const p = player.play();
    if (p && p.catch) p.catch((err) => { if (err && err.name === "NotAllowedError") onEnd && onEnd(); });
  }

  return {
    /**
     * Lit un mot : l'enregistrement du parent (audioUrl) s'il existe,
     * sinon la voix serveur si elle est configurée, sinon la voix du navigateur.
     * lang : langue du texte (fr, en) ; par défaut celle de l'interface.
     */
    say(text, { slow = false, onEnd, audioUrl, lang = getLang() } = {}) {
      unlock();
      if (audioUrl) playUrl(audioUrl, slow, onEnd, text, lang);
      else if (serverOK) speakWithServer(text, slow, onEnd, lang);
      else speakWithBrowser(text, slow, onEnd, lang);
    },
    /** Vérifie une fois si une voix serveur est configurée. */
    async probeServer() {
      try {
        const r = await fetch(ttsUrl("a"));
        serverOK = r.ok;
      } catch (_) { serverOK = false; }
    },
    /** Précharge des fichiers audio (enregistrements) pour une lecture immédiate. */
    prefetch(urls) {
      urls.forEach((u, i) => setTimeout(() => fetch(u).catch(() => {}), i * 120));
    },
    stop() {
      player.pause();
      try { synth && synth.cancel(); } catch (_) { /* ignore */ }
    },
  };
})();

// ---------------------------------------------------------------------------
// Petits sons (WebAudio) pour le côté ludique
// ---------------------------------------------------------------------------
let audioCtx = null;
let sfxEnabled = true;
/** Active ou coupe les bruitages du jeu (réglage de l'enfant). */
export function setSfx(on) { sfxEnabled = !!on; }

function beep(notes) {
  if (!sfxEnabled) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    let t = audioCtx.currentTime;
    for (const [freq, dur] of notes) {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = "triangle";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur * 0.9;
    }
  } catch (_) { /* pas de son, tant pis */ }
}
export const sfx = {
  drop: () => beep([[660, 0.08]]),
  copy: () => beep([[523, 0.06], [784, 0.12]]),
  good: () => beep([[523, 0.12], [659, 0.12], [784, 0.22]]),
  bad: () => beep([[300, 0.15], [240, 0.22]]),
  end: () => beep([[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.35]]),
};

export function confetti(n = 40) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = document.getElementById("confetti");
  const emojis = ["⭐", "🎉", "✨", "🌈", "🎈", "💜", "🟡"];
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span");
    s.textContent = emojis[i % emojis.length];
    s.style.left = Math.random() * 100 + "vw";
    s.style.animationDuration = 1.6 + Math.random() * 1.6 + "s";
    s.style.animationDelay = Math.random() * 0.4 + "s";
    box.appendChild(s);
    setTimeout(() => s.remove(), 3800);
  }
}

