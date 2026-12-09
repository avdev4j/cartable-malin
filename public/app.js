/* Cartable Malin, feature « Les mots » : recomposer des mots lettre par lettre.
 * Aucune dépendance : glisser-déposer par Pointer Events (doigt + souris),
 * synthèse vocale par l'API Web Speech du navigateur. */
(() => {
  "use strict";

  const STORAGE_KEY = "cartable-malin.mots.v1";
  const isLetter = (ch) => /\p{L}/u.test(ch);
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------------------
  // État persistant (liste de mots + réglages)
  // ---------------------------------------------------------------------------
  /** @type {{words: {text: string, silent: number[]}[], mode: string, shuffle: boolean}} */
  let store = { words: [], mode: "immediate", shuffle: false };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && Array.isArray(saved.words)) store = { ...store, ...saved };
  } catch (_) { /* stockage indisponible : on repart de zéro */ }
  const save = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (_) { /* ignore */ }
  };

  /** Texte affiché à l'enfant : première lettre en majuscule. */
  function displayText(text) {
    const chars = Array.from(text);
    const first = chars.findIndex(isLetter);
    if (first >= 0) chars[first] = chars[first].toLocaleUpperCase("fr-FR");
    return chars;
  }

  // ---------------------------------------------------------------------------
  // Écrans
  // ---------------------------------------------------------------------------
  function show(screenId) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------------------
  // Enregistrements du parent (IndexedDB) : la voix du parent, lue comme un fichier audio
  // ---------------------------------------------------------------------------
  const recKey = (text) => text.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
  const recordings = new Map(); // clé -> Blob, gardé en mémoire pour pouvoir jouer pendant le toucher (iOS)
  const recDB = (() => {
    let dbp = null;
    const open = () => (dbp = dbp || new Promise((resolve, reject) => {
      const req = indexedDB.open("cartable-malin", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("recordings");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const t = db.transaction("recordings", mode);
        const r = fn(t.objectStore("recordings"));
        t.oncomplete = () => resolve(r && r.result);
        t.onerror = () => reject(t.error);
      });
    };
    return {
      async loadAll() {
        try {
          await tx("readonly", (st) => {
            const c = st.openCursor();
            c.onsuccess = () => { const cur = c.result; if (cur) { recordings.set(cur.key, cur.value); cur.continue(); } };
            return c;
          });
        } catch (_) { /* pas d'IndexedDB : enregistrements indisponibles */ }
      },
      async put(key, blob) { recordings.set(key, blob); try { await tx("readwrite", (st) => st.put(blob, key)); } catch (_) { /* ignore */ } },
      async del(key) { recordings.delete(key); try { await tx("readwrite", (st) => st.delete(key)); } catch (_) { /* ignore */ } },
    };
  })();

  function setAudioSession(type) {
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (_) { /* ignore */ }
  }

  /** Micro : un toucher pour démarrer, un toucher pour arrêter (arrêt auto après 6 s). */
  const recorder = (() => {
    let active = null; // { mr, stream, key, timer, onDone }
    const supported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    const pickType = () =>
      ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
    return {
      supported,
      isRecording: (key) => !!active && (key == null || active.key === key),
      async start(key, onDone) {
        if (active) this.stop();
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
        const type = pickType();
        let mr;
        try {
          mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
        } catch (_) {
          mr = new MediaRecorder(stream); // le navigateur choisit le format
        }
        const chunks = [];
        mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
        mr.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          setAudioSession("playback");
          const blob = new Blob(chunks, { type: mr.mimeType || type || "audio/mp4" });
          if (blob.size > 0) await recDB.put(key, blob);
          onDone && onDone();
        };
        active = { mr, stream, key, timer: setTimeout(() => this.stop(), 6000) };
        mr.start(250);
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

  // ---------------------------------------------------------------------------
  // Synthèse vocale
  // ---------------------------------------------------------------------------
  const speech = (() => {
    const synth = window.speechSynthesis;
    const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    let voice = null;
    let unlocked = false;
    const player = new Audio();
    player.preload = "auto";
    player.setAttribute("playsinline", "");
    let current = null; // garde une référence : sinon certains navigateurs « oublient » la phrase
    const pickVoice = () => {
      if (!synth) return;
      // Toutes les voix françaises (y compris « Google français », qui n'est pas locale).
      const voices = synth.getVoices().filter((v) => /^fr/i.test(v.lang));
      const preferred = ["Amélie", "Thomas", "Audrey", "Google français", "Marie", "Denise", "Hortense", "Julie"];
      voice =
        voices.find((v) => /fr[-_]FR/i.test(v.lang) && preferred.some((p) => v.name.includes(p))) ||
        voices.find((v) => /fr[-_]FR/i.test(v.lang)) ||
        voices[0] || null;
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
        u.lang = "fr-FR";
        synth.speak(u);
      }
    }
    ["pointerdown", "touchend", "click", "keydown"].forEach((ev) =>
      window.addEventListener(ev, unlock, { capture: true, passive: true })
    );

    function speakNow(text, slow, onEnd, withVoice) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "fr-FR";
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
          speakNow(text, slow, onEnd, false);
        } else {
          document.getElementById("sound-hint")?.classList.remove("hidden");
        }
      }, 1500);
    }

    // --- Voix générée par le serveur (fichier MP3), solution principale ---
    const ttsUrl = (text) => "/api/tts?text=" + encodeURIComponent(text.normalize("NFC").replace(/\s+/g, " ").trim());
    let serverOK = true;

    function speakWithBrowser(text, slow, onEnd) {
      if (!synth) { document.getElementById("sound-hint")?.classList.remove("hidden"); onEnd && onEnd(); return; }
      if (synth.speaking || synth.pending) {
        // Sur Safari, parler juste après cancel() est souvent ignoré : on laisse un court délai.
        synth.cancel();
        setTimeout(() => speakNow(text, slow, onEnd, true), 120);
      } else {
        speakNow(text, slow, onEnd, true);
      }
    }

    function speakWithServer(text, slow, onEnd) {
      const src = ttsUrl(text);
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
        speakWithBrowser(text, slow, onEnd);
      };
      const p = player.play();
      if (p && p.catch) p.catch((err) => { if (err && err.name === "NotAllowedError") onEnd && onEnd(); });
    }

    let blobUrl = null;
    function playRecording(blob, slow, onEnd, text) {
      try { synth && synth.cancel(); } catch (_) { /* ignore */ }
      player.pause();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(blob);
      player.src = blobUrl;
      player.dataset.src = "";
      const rate = slow ? 0.75 : 1;
      player.defaultPlaybackRate = rate;
      player.playbackRate = rate;
      player.preservesPitch = true;
      player.onplaying = () => { player.playbackRate = rate; document.getElementById("sound-hint")?.classList.add("hidden"); };
      player.onended = () => onEnd && onEnd();
      player.onerror = () => speakWithBrowser(text, slow, onEnd);
      const p = player.play();
      if (p && p.catch) p.catch((err) => { if (err && err.name === "NotAllowedError") onEnd && onEnd(); });
    }

    return {
      available: true,
      say(text, { slow = false, onEnd } = {}) {
        unlock();
        const rec = recordings.get(recKey(text));
        if (rec) playRecording(rec, slow, onEnd, text);
        else if (serverOK) speakWithServer(text, slow, onEnd);
        else speakWithBrowser(text, slow, onEnd);
      },
      /** Prépare à l'avance l'audio des mots de la séance (le serveur le garde en cache). */
      prefetch(texts) {
        if (!serverOK) return;
        texts.filter((t) => !recordings.has(recKey(t)))
          .forEach((t, i) => setTimeout(() => fetch(ttsUrl(t)).then((r) => { if (r.status === 503) serverOK = false; }).catch(() => {}), i * 150));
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
  function beep(notes) {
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
  const sfx = {
    drop: () => beep([[660, 0.08]]),
    good: () => beep([[523, 0.12], [659, 0.12], [784, 0.22]]),
    bad: () => beep([[300, 0.15], [240, 0.22]]),
    end: () => beep([[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.35]]),
  };

  function confetti(n = 40) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = $("confetti");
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

  // ---------------------------------------------------------------------------
  // Espace parent
  // ---------------------------------------------------------------------------
  function renderParent() {
    const list = $("word-list");
    list.innerHTML = "";
    store.words.forEach((w, wi) => {
      const li = document.createElement("li");
      li.className = "word-item";

      const num = document.createElement("span");
      num.className = "word-num";
      num.textContent = wi + 1;

      const chips = document.createElement("div");
      chips.className = "word-chips";
      displayText(w.text).forEach((ch, ci) => {
        if (ch === " ") {
          const sp = document.createElement("span");
          sp.className = "chip-space";
          chips.appendChild(sp);
        } else if (!isLetter(ch)) {
          const fx = document.createElement("span");
          fx.className = "chip-fixed";
          fx.textContent = ch;
          chips.appendChild(fx);
        } else {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "chip" + (w.silent.includes(ci) ? " silent" : "");
          b.textContent = ch;
          b.title = w.silent.includes(ci) ? "Lettre muette (toucher pour annuler)" : "Toucher pour marquer comme muette";
          b.setAttribute("aria-pressed", w.silent.includes(ci));
          b.addEventListener("click", () => {
            w.silent = w.silent.includes(ci) ? w.silent.filter((x) => x !== ci) : [...w.silent, ci];
            save();
            renderParent();
          });
          chips.appendChild(b);
        }
      });

      const actions = document.createElement("div");
      actions.className = "word-actions";
      const listen = document.createElement("button");
      listen.type = "button";
      listen.className = "btn btn-icon btn-secondary";
      listen.textContent = "🔊";
      listen.setAttribute("aria-label", "Écouter " + w.text);
      listen.addEventListener("click", () => speech.say(w.text));
      if (!speech.available) listen.disabled = true;

      const key = recKey(w.text);
      const mic = document.createElement("button");
      mic.type = "button";
      const recording = recorder.isRecording(key);
      const hasRec = recordings.has(key);
      mic.className = "btn btn-icon btn-mic" + (recording ? " recording" : hasRec ? " has-rec" : "");
      mic.textContent = recording ? "⏹" : "🎙";
      mic.title = recording ? "Arrêter l'enregistrement" : hasRec ? "Réenregistrer ma voix" : "Enregistrer ma voix";
      mic.setAttribute("aria-label", mic.title + " pour " + w.text);
      if (!recorder.supported) mic.disabled = true;
      mic.addEventListener("click", async () => {
        if (recorder.isRecording(key)) { recorder.stop(); return; }
        try {
          await recorder.start(key, () => { renderParent(); speech.say(w.text); });
          renderParent();
        } catch (err) {
          alertMic(err);
        }
      });
      if (hasRec && !recording) {
        const badge = document.createElement("span");
        badge.className = "rec-badge";
        badge.textContent = "ta voix";
        chips.appendChild(badge);
      }
      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn btn-icon btn-del";
      del.textContent = "🗑";
      del.setAttribute("aria-label", "Supprimer " + w.text);
      del.addEventListener("click", () => {
        store.words.splice(wi, 1);
        if (!store.words.some((x) => recKey(x.text) === key)) recDB.del(key);
        save();
        renderParent();
      });
      actions.append(mic, listen, del);

      li.append(num, chips, actions);
      list.appendChild(li);
    });
    $("empty-list").classList.toggle("hidden", store.words.length > 0);
    $("start-btn").disabled = store.words.length === 0;
    document.querySelectorAll('input[name="mode"]').forEach((r) => (r.checked = r.value === store.mode));
    $("shuffle-words").checked = !!store.shuffle;
  }

  $("add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("word-input");
    const text = input.value.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!text || !Array.from(text).some(isLetter)) return;
    store.words.push({ text, silent: [] });
    save();
    input.value = "";
    input.focus();
    renderParent();
  });
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener("change", () => { store.mode = r.value; save(); })
  );
  $("shuffle-words").addEventListener("change", (e) => { store.shuffle = e.target.checked; save(); });
  $("start-btn").addEventListener("click", () => startSession(store.words.map((_, i) => i)));

  // ---------------------------------------------------------------------------
  // Séance
  // ---------------------------------------------------------------------------
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  let session = null; // { order, index, mode, results[] }
  let round = null;   // état du mot en cours

  function startSession(wordIndexes) {
    const order = store.shuffle ? shuffle(wordIndexes) : wordIndexes.slice();
    session = { order, index: 0, mode: store.mode, results: [] };
    speech.prefetch(order.map((i) => store.words[i].text));
    show("screen-game");
    $("no-voice").classList.toggle("hidden", speech.available);
    $("speak-btn").disabled = $("speak-slow-btn").disabled = !speech.available;
    startRound();
  }

  function startRound() {
    const word = store.words[session.order[session.index]];
    const chars = displayText(word.text);
    const slots = []; // { ci, expected, silent }
    chars.forEach((ch, ci) => {
      if (isLetter(ch)) slots.push({ ci, expected: ch, silent: word.silent.includes(ci) });
    });
    // On évite de proposer les lettres déjà dans le bon ordre (si possible).
    let tiles = slots.map((s, i) => ({ id: i, ch: s.expected, silent: s.silent }));
    const same = (a) => a.every((t, i) => t.ch === slots[i].expected && t.silent === slots[i].silent);
    let tries = 0;
    do { tiles = shuffle(tiles); } while (tiles.length > 1 && same(tiles) && ++tries < 20);

    round = {
      word,
      chars,
      slots,
      tiles,
      placement: new Array(slots.length).fill(null), // slot -> tile id
      locked: new Array(slots.length).fill(false),
      attempts: 0,
      done: false,
    };

    $("progress-text").textContent = `${session.index + 1}/${session.order.length}`;
    $("progress-fill").style.width = (session.index / session.order.length) * 100 + "%";
    setFeedback("");
    layoutSize();
    renderRound();
    setTimeout(() => sayWord(false), 350);
  }

  function sayWord(slow) {
    if (!round) return;
    const btn = slow ? $("speak-slow-btn") : $("speak-btn");
    btn.classList.add("speaking");
    speech.say(round.word.text, { slow, onEnd: () => btn.classList.remove("speaking") });
    setTimeout(() => btn.classList.remove("speaking"), 4000);
  }
  $("speak-btn").addEventListener("click", () => sayWord(false));
  $("speak-slow-btn").addEventListener("click", () => sayWord(true));

  /** Taille des tuiles adaptée à l'écran et au nombre de lettres. */
  function layoutSize() {
    if (!round) return;
    const avail = Math.min(window.innerWidth, 980) - 40;
    const longest = Math.max(...round.word.text.split(" ").map((w) => Array.from(w).length));
    const perRow = Math.max(longest, 5);
    const size = Math.floor((avail - (perRow - 1) * 8) / perRow);
    document.documentElement.style.setProperty("--tile-size", Math.max(44, Math.min(84, size)) + "px");
  }
  window.addEventListener("resize", layoutSize);

  function tileEl(tile, slotIndex) {
    const el = document.createElement("div");
    el.className = "tile" + (tile.silent ? " silent" : "");
    el.textContent = tile.ch;
    el.dataset.tile = tile.id;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", "Lettre " + tile.ch + (tile.silent ? " (muette)" : ""));
    if (slotIndex != null && round.locked[slotIndex]) el.classList.add("locked");
    else el.addEventListener("pointerdown", onPointerDown);
    return el;
  }

  function renderRound() {
    const slotsBox = $("slots");
    slotsBox.innerHTML = "";
    let group = document.createElement("div");
    group.className = "slot-word";
    let si = 0;
    round.chars.forEach((ch) => {
      if (ch === " ") {
        slotsBox.appendChild(group);
        group = document.createElement("div");
        group.className = "slot-word";
        return;
      }
      if (!isLetter(ch)) {
        const fx = document.createElement("span");
        fx.className = "fixed-char";
        fx.textContent = ch;
        group.appendChild(fx);
        return;
      }
      const idx = si++;
      const slot = document.createElement("div");
      slot.className = "slot";
      slot.dataset.slot = idx;
      const tid = round.placement[idx];
      if (tid != null) {
        slot.classList.add("filled");
        slot.appendChild(tileEl(round.tiles.find((t) => t.id === tid), idx));
      }
      if (round.locked[idx]) slot.classList.add("right");
      group.appendChild(slot);
    });
    slotsBox.appendChild(group);

    const tray = $("tray");
    tray.innerHTML = "";
    const placed = new Set(round.placement.filter((x) => x != null));
    round.tiles.forEach((t) => { if (!placed.has(t.id)) tray.appendChild(tileEl(t, null)); });

    $("validate-btn").disabled = round.done || round.placement.some((x) => x == null);
  }

  // --- Déplacements de tuiles -------------------------------------------------
  function slotOfTile(tileId) {
    const i = round.placement.indexOf(tileId);
    return i === -1 ? null : i;
  }

  /** Place la tuile dans la case (null = retour au plateau). Échange si la case est occupée. */
  function moveTile(tileId, targetSlot) {
    const from = slotOfTile(tileId);
    if (targetSlot != null && round.locked[targetSlot]) return;
    if (from === targetSlot) return;
    if (targetSlot == null) {
      round.placement[from] = null;
    } else {
      const occupant = round.placement[targetSlot];
      round.placement[targetSlot] = tileId;
      if (from != null) round.placement[from] = occupant; // échange (ou vide si case libre)
    }
    clearMarks();
    sfx.drop();
    renderRound();
  }

  function clearMarks() {
    if (session.mode === "immediate") setFeedback("");
    document.querySelectorAll(".slot.wrong").forEach((s) => s.classList.remove("wrong"));
  }

  /** Touche simple : plateau -> première case libre ; case -> plateau. */
  function tapTile(tileId) {
    const from = slotOfTile(tileId);
    if (from != null) return moveTile(tileId, null);
    const free = round.placement.findIndex((x, i) => x == null && !round.locked[i]);
    if (free !== -1) moveTile(tileId, free);
  }

  let drag = null;
  function onPointerDown(e) {
    if (round.done || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    drag = {
      id: Number(el.dataset.tile),
      el,
      startX: e.clientX,
      startY: e.clientY,
      offX: e.clientX - rect.left,
      offY: e.clientY - rect.top,
      ghost: null,
      hover: null,
      pointerId: e.pointerId,
    };
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.ghost) {
      if (Math.hypot(dx, dy) < 8) return;
      const g = drag.el.cloneNode(true);
      g.classList.add("drag-ghost");
      document.body.appendChild(g);
      drag.ghost = g;
      drag.el.classList.add("dragging-origin");
    }
    drag.ghost.style.transform =
      `translate(${e.clientX - drag.offX}px, ${e.clientY - drag.offY}px) scale(1.12) rotate(-4deg)`;
    const target = dropTargetAt(e.clientX, e.clientY);
    if (target !== drag.hover) {
      drag.hover?.classList.remove("hover");
      target?.classList.add("hover");
      drag.hover = target;
    }
  }

  function dropTargetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const slot = el.closest(".slot");
    if (slot && !round.locked[Number(slot.dataset.slot)]) return slot;
    return el.closest(".tray");
  }

  function endDrag() {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    drag?.ghost?.remove();
    drag?.hover?.classList.remove("hover");
    drag?.el.classList.remove("dragging-origin");
    drag = null;
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    if (!d.ghost) {
      endDrag();
      tapTile(d.id);
      return;
    }
    const target = dropTargetAt(e.clientX, e.clientY);
    endDrag();
    if (!target) return;
    if (target.classList.contains("slot")) moveTile(d.id, Number(target.dataset.slot));
    else moveTile(d.id, null);
  }

  function onPointerCancel() { endDrag(); }

  // --- Validation ------------------------------------------------------------
  function setFeedback(text, kind) {
    const f = $("feedback");
    f.textContent = text;
    f.className = "feedback" + (kind ? " " + kind : "");
  }

  function checkRound() {
    return round.slots.map((s, i) => {
      const t = round.tiles.find((x) => x.id === round.placement[i]);
      return !!t && t.ch === s.expected && t.silent === s.silent;
    });
  }

  $("validate-btn").addEventListener("click", () => {
    if (!round || round.done || round.placement.some((x) => x == null)) return;
    round.attempts++;
    const ok = checkRound();
    const allGood = ok.every(Boolean);

    if (session.mode === "continuous") {
      session.results.push({
        word: round.word,
        answer: round.placement.map((tid) => round.tiles.find((t) => t.id === tid)),
        ok,
        success: allGood,
      });
      round.done = true;
      $("validate-btn").disabled = true;
      sfx.drop();
      nextWord(250);
      return;
    }

    // Mode correction immédiate
    if (allGood) {
      round.done = true;
      round.locked.fill(true);
      session.results.push({ word: round.word, attempts: round.attempts, success: round.attempts === 1 });
      renderRound();
      document.querySelectorAll(".slot").forEach((s) => s.classList.add("right"));
      $("slots").classList.add("celebrate");
      setTimeout(() => $("slots").classList.remove("celebrate"), 700);
      setFeedback(round.attempts === 1 ? "Bravo ! 🎉" : "Super, c'est corrigé ! 🌟", "good");
      sfx.good();
      confetti(24);
      nextWord(1600);
    } else {
      // Les bonnes lettres restent en place (verrouillées), les fausses sont signalées.
      ok.forEach((good, i) => { if (good) round.locked[i] = true; });
      renderRound();
      ok.forEach((good, i) => {
        if (!good) document.querySelector(`.slot[data-slot="${i}"]`)?.classList.add("wrong");
      });
      const n = ok.filter((g) => !g).length;
      setFeedback(n === 1 ? "Oups, une lettre n'est pas à sa place." : `Oups, ${n} lettres ne sont pas à leur place.`, "bad");
      sfx.bad();
      $("validate-btn").disabled = false;
    }
  });

  function nextWord(delay) {
    setTimeout(() => {
      session.index++;
      if (session.index >= session.order.length) showResults();
      else startRound();
    }, delay);
  }

  $("quit-btn").addEventListener("click", () => {
    speech.stop();
    round = null;
    show("screen-parent");
  });

  // ---------------------------------------------------------------------------
  // Résultats
  // ---------------------------------------------------------------------------
  function showResults() {
    $("progress-fill").style.width = "100%";
    const total = session.results.length;
    const good = session.results.filter((r) => r.success).length;
    const ratio = total ? good / total : 0;
    const stars = ratio === 1 ? 3 : ratio >= 0.6 ? 2 : ratio > 0 ? 1 : 0;

    $("result-title").textContent = ratio === 1 ? "Parfait !" : ratio >= 0.6 ? "Bravo !" : "Bien essayé !";
    $("result-mascot").textContent = ratio === 1 ? "🏆" : ratio >= 0.6 ? "🦉" : "💪";
    $("result-score").textContent =
      session.mode === "continuous"
        ? `${good} mot${good > 1 ? "s" : ""} juste${good > 1 ? "s" : ""} sur ${total}`
        : `${good} mot${good > 1 ? "s" : ""} réussi${good > 1 ? "s" : ""} du premier coup sur ${total}`;
    $("result-stars").textContent = "⭐".repeat(stars) + "☆".repeat(3 - stars);

    const list = $("result-list");
    list.innerHTML = "";
    session.results.forEach((r) => {
      const li = document.createElement("li");
      li.className = "result-item " + (r.success ? "ok" : "ko");
      const icon = document.createElement("span");
      icon.className = "result-icon";
      icon.textContent = r.success ? "✅" : session.mode === "continuous" ? "❌" : "🔁";
      li.appendChild(icon);

      const chars = displayText(r.word.text);
      if (session.mode === "continuous" && !r.success) {
        li.appendChild(wordRow(chars, r.word, r.answer, r.ok, "Réponse de l'enfant"));
        li.appendChild(wordRow(chars, r.word, null, null, "Bonne réponse"));
      } else {
        li.appendChild(wordRow(chars, r.word, null, null, null));
        if (session.mode === "immediate" && r.attempts > 1) {
          const lab = document.createElement("span");
          lab.className = "result-label";
          lab.textContent = `Réussi en ${r.attempts} essais`;
          li.appendChild(lab);
        }
      }
      list.appendChild(li);
    });

    $("retry-errors-btn").classList.toggle("hidden", good === total);
    show("screen-results");
    sfx.end();
    if (ratio >= 0.6) confetti(60);
  }

  function wordRow(chars, word, answer, ok, label) {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "4px";
    if (label) {
      const l = document.createElement("span");
      l.className = "result-label";
      l.textContent = label;
      wrap.appendChild(l);
    }
    const row = document.createElement("div");
    row.className = "result-word";
    let si = 0;
    chars.forEach((ch, ci) => {
      if (ch === " ") {
        const g = document.createElement("span");
        g.className = "mini-gap";
        row.appendChild(g);
      } else if (!isLetter(ch)) {
        const f = document.createElement("span");
        f.textContent = ch;
        f.style.fontSize = "24px";
        row.appendChild(f);
      } else {
        const i = si++;
        const m = document.createElement("span");
        if (answer) {
          const t = answer[i];
          m.textContent = t ? t.ch : "?";
          m.className = "mini" + (t && t.silent ? " silent" : "") + (ok[i] ? "" : " err");
        } else {
          m.textContent = ch;
          m.className = "mini" + (word.silent.includes(ci) ? " silent" : "");
        }
        row.appendChild(m);
      }
    });
    wrap.appendChild(row);
    return wrap;
  }

  $("retry-btn").addEventListener("click", () => startSession(session.order.slice().sort((a, b) => a - b)));
  $("retry-errors-btn").addEventListener("click", () => {
    const failed = session.results.filter((r) => !r.success).map((r) => store.words.indexOf(r.word)).filter((i) => i >= 0);
    if (failed.length) startSession(failed);
  });
  $("back-parent-btn").addEventListener("click", () => { renderParent(); show("screen-parent"); });

  // ---------------------------------------------------------------------------
  function alertMic(err) {
    const p = $("mic-error");
    const name = (err && err.name) || "Erreur";
    const msg = (err && err.message) || String(err);
    const help = name === "NotAllowedError"
      ? "Le micro est refusé : autorise-le pour ce site dans les réglages du navigateur, puis recharge la page."
      : name === "NotFoundError" ? "Aucun micro trouvé sur cet appareil." : "Le micro n'a pas pu démarrer.";
    p.textContent = `${help} (${name} : ${msg})`;
    p.classList.remove("hidden");
    clearTimeout(alertMic.t);
    alertMic.t = setTimeout(() => p.classList.add("hidden"), 15000);
  }

  renderParent();
  recDB.loadAll().then(renderParent);
})();
