/* Espace parent : sessions, groupes de mots, mots, enfants, statistiques, éditeur de groupe. */
import { api } from "./api.js";
import { speech, recorder } from "./audio.js";
import { $, el, isLetter, displayText, show, toast, FEELINGS } from "./util.js";
import { WORD_LISTS, LEVELS_ORDER, parseIdea } from "./wordlists.js";

/** Même règle que le serveur : un mot ne diffère pas d'un autre par les majuscules ou les espaces. */
const wordKey = (t) => String(t || "").normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");

const AVATARS = ["🦊", "🐼", "🦁", "🐸", "🐯", "🐨", "🦄", "🐙", "🐧", "🐶", "🐱", "🦖"];
const TABS = ["sessions", "lists", "words", "children"];
const LEVELS = { help: "💡 Avec aide", normal: "✏️ Normal", advanced: "🚀 Avancé" };
const FONTS = [
  { v: "andika", label: "Andika", css: "Andika" },
  { v: "opendyslexic", label: "OpenDyslexic", css: "OpenDyslexic" },
  { v: "lexend", label: "Lexend", css: "Lexend" },
];
const SIZES = [{ v: "normal", label: "Normale" }, { v: "large", label: "Grande" }, { v: "xlarge", label: "Très grande" }];
const THEMES = [
  { v: "cream", label: "Crème" }, { v: "pastel", label: "Pastel" },
  { v: "white", label: "Blanc" }, { v: "contrast", label: "Fort contraste" },
];
const state = {
  children: [], lists: [], sessions: [], words: [],
  tab: "sessions", draft: null, editChild: null, wordFilter: "",
};

const audioUrl = (w) => (w.has_audio ? `/api/words/${w.id}/audio?v=${w.audio_v}` : null);
const plural = (n, s, p = s + "s") => `${n} ${n > 1 ? p : s}`;

// ---------------------------------------------------------------------------
// Tableau de bord
// ---------------------------------------------------------------------------
export async function showDashboard(tab) {
  if (TABS.includes(tab)) state.tab = tab;
  show("screen-dashboard");
  renderTabs();
  try {
    const [children, lists, sessions, words] = await Promise.all([
      api.get("/api/children"), api.get("/api/lists"), api.get("/api/sessions"), api.get("/api/words"),
    ]);
    Object.assign(state, { children, lists, sessions, words });
  } catch (err) {
    if (err.status !== 401) toast(err.message, "bad");
    return;
  }
  renderPanels();
}

function renderTabs() {
  document.querySelectorAll(".tab").forEach((t) => {
    const on = t.dataset.tab === state.tab;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", on);
  });
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("hidden", p.id !== "panel-" + state.tab));
}

function renderPanels() {
  renderChildren();
  renderLists();
  renderSessions();
  renderWordBank();
}

function avatarPicker(current, onPick) {
  return el("div", { className: "avatar-picker", "aria-label": "Choisir un avatar" },
    ...AVATARS.map((a) => el("button", {
      type: "button", className: "avatar-choice" + (a === current ? " active" : ""), textContent: a,
      "aria-label": "Avatar " + a, onclick: () => onPick(a),
    })));
}

// --- Enfants ---------------------------------------------------------------
let newAvatar = AVATARS[0];
function renderChildren() {
  $("avatar-picker").replaceChildren(avatarPicker(newAvatar, (a) => { newAvatar = a; renderChildren(); }));
  const ul = $("children-list");
  ul.replaceChildren(...state.children.flatMap((c) => {
    if (state.editChild && state.editChild.id === c.id) {
      const d = state.editChild;
      const input = el("input", { type: "text", value: d.name, maxlength: "40", "aria-label": "Prénom" });
      input.addEventListener("input", () => (d.name = input.value));
      return el("li", { className: "row row-edit" },
        el("div", { className: "add-row" }, input),
        avatarPicker(d.avatar, (a) => { d.avatar = a; renderChildren(); }),
        settingsEditor(d.settings, () => renderChildren()),
        el("div", { className: "form-actions" },
          el("button", { type: "button", className: "btn btn-ghost", textContent: "Annuler", onclick: () => { state.editChild = null; renderChildren(); } }),
          el("button", {
            type: "button", className: "btn btn-go", textContent: "Enregistrer",
            onclick: async () => {
              await run(() => api.patch(`/api/children/${c.id}`, { name: d.name, avatar: d.avatar, settings: d.settings }));
              state.editChild = null;
              showDashboard();
            },
          }),
        ),
      );
    }
    const row = el("li", { className: "row" },
      el("span", { className: "row-avatar", textContent: c.avatar }),
      el("strong", { className: "row-title", textContent: c.name }),
      el("span", { className: "row-meta", textContent: plural(state.sessions.filter((s) => s.child_id === c.id).length, "session") }),
      el("button", { type: "button", className: "btn btn-small btn-go", textContent: "📊 Stats", onclick: () => (location.hash = "#/child/" + c.id) }),
      el("button", {
        type: "button", className: "btn btn-small btn-secondary", textContent: c.access_code ? "🔑 Accès enfant ✓" : "🔑 Accès enfant",
        "aria-expanded": String(state.accessChild === c.id),
        onclick: () => { state.accessChild = state.accessChild === c.id ? null : c.id; renderChildren(); },
      }),
      el("button", {
        type: "button", className: "btn btn-small btn-secondary", textContent: "✏️ Modifier et réglages", "aria-label": "Modifier " + c.name,
        onclick: () => { state.editChild = { id: c.id, name: c.name, avatar: c.avatar, settings: { ...c.settings } }; renderChildren(); },
      }),
      el("button", {
        type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": "Supprimer " + c.name,
        onclick: async () => {
          if (!confirm(`Supprimer ${c.name}, ses sessions et ses statistiques ?`)) return;
          await run(() => api.del(`/api/children/${c.id}`));
          showDashboard();
        },
      }),
    );
    return state.accessChild === c.id ? [row, accessBox(c)] : [row];
  }));
  $("children-empty").classList.toggle("hidden", state.children.length > 0);
}

/** Accès enfant : un code (ou un lien) pour ouvrir ses sessions sans le compte parent. */
function accessBox(c) {
  const link = c.access_code ? `${location.origin}/#/enfant/${c.access_code}` : null;
  const setCode = async (method, code) => {
    let r;
    try { r = await run(() => (method === "DELETE" ? api.del(`/api/children/${c.id}/access`) : api.post(`/api/children/${c.id}/access`, code ? { code } : {}))); }
    catch (_) { return; } // message déjà affiché
    c.access_code = r.access_code || null;
    renderChildren();
  };
  // Code choisi à la main, plus facile à retenir.
  const custom = el("input", { type: "text", maxlength: "20", placeholder: "ex. LEOFUSEE", "aria-label": "Code choisi", autocapitalize: "characters", spellcheck: "false" });
  const customForm = el("form", { className: "add-row", onsubmit: (e) => {
    e.preventDefault();
    if (!custom.value.trim()) return;
    if (c.access_code && !confirm("Changer le code déconnecte les appareils déjà ouverts. Continuer ?")) return;
    setCode("POST", custom.value);
  } }, custom, el("button", { type: "submit", className: "btn btn-small btn-secondary", textContent: "Choisir ce code" }));
  const customHint = el("p", { className: "hint", textContent: "Ou choisis un code facile à retenir : 6 lettres ou chiffres au moins (les accents et espaces sont ignorés)." });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast("Lien copié 👍"); } catch (_) { toast("Copie impossible : sélectionne le lien à la main", "bad"); }
  };
  return el("li", { className: "row row-edit" },
    el("div", { className: "access-box" },
      el("h4", { textContent: `🔑 Accès de ${c.name}` }),
      c.access_code
        ? el("div", { className: "access-inner" },
            el("p", { className: "hint", textContent: `${c.name} ouvre Cartable Malin, touche « Je suis un enfant » et tape ce code. Ou ouvre directement le lien sur sa tablette : l'appareil reste connecté.` }),
            el("span", { className: "access-code", textContent: c.access_code }),
            el("span", { className: "access-link", textContent: link }),
            el("div", { className: "form-actions" },
              el("button", { type: "button", className: "btn btn-small btn-go", textContent: "📋 Copier le lien", onclick: copy }),
              el("button", {
                type: "button", className: "btn btn-small btn-secondary", textContent: "🔄 Code au hasard",
                onclick: () => confirm("Un nouveau code déconnecte les appareils déjà ouverts. Continuer ?") && setCode("POST"),
              }),
              el("button", {
                type: "button", className: "btn btn-small btn-ghost", textContent: "🚫 Retirer l'accès",
                onclick: () => confirm(`Retirer l'accès de ${c.name} ? Ses appareils seront déconnectés.`) && setCode("DELETE"),
              }),
            ),
            customHint, customForm)
        : el("div", { className: "access-inner" },
            el("p", { className: "hint", textContent: `Crée un code pour que ${c.name} retrouve toutes ses sessions sans passer par ton compte. Seules ses sessions sont visibles, sans rien pouvoir modifier.` }),
            el("button", { type: "button", className: "btn btn-small btn-go", textContent: "Créer un code au hasard", onclick: () => setCode("POST") }),
            customHint, customForm),
    ));
}

/** Réglages de confort de lecture d'un enfant, appliqués pendant ses sessions. */
function settingsEditor(st, rerender) {
  const choice = (key, options, renderLabel) => el("div", { className: "choices" }, ...options.map((o) => el("button", {
    type: "button", className: "choice" + (st[key] === o.v ? " active" : ""), "aria-pressed": st[key] === o.v,
    onclick: () => { st[key] = o.v; rerender(); },
  }, renderLabel ? renderLabel(o) : o.label)));
  const toggle = (key, label) => el("label", { className: "check" },
    el("input", { type: "checkbox", checked: !!st[key], onchange: (e) => { st[key] = e.target.checked; rerender(); } }), " ", label);
  const sample = el("div", { className: `settings-preview font-${st.font} theme-${st.theme} ${st.mirror_colors ? "mirror-on" : ""} ${st.syllables ? "syll-on" : ""}` },
    ...[["b", "mir-b"], ["o", ""], ["n", "mir-n syl-a"], ["b", "mir-b syl-b"], ["o", "syl-b"], ["n", "mir-n syl-b"]].map(([c, cl], i) =>
      el("span", { className: `mini ${i < 3 ? "syl-a" : "syl-b"} ${st.mirror_colors ? cl : ""}`, textContent: i === 0 ? "B" : c })),
    el("span", { className: "preview-sep", textContent: "  " }),
    ...["d", "p", "q", "m"].map((c) => el("span", { className: `mini ${st.mirror_colors ? "mir-" + c : ""}`, textContent: c })));
  return el("div", { className: "settings" },
    el("h4", { textContent: "⚙️ Confort de lecture" }),
    sample,
    el("div", { className: "setting" }, el("span", { textContent: "Police" }),
      choice("font", FONTS, (o) => el("span", { style: `font-family:${o.css}`, textContent: o.label }))),
    el("div", { className: "setting" }, el("span", { textContent: "Taille des lettres" }), choice("size", SIZES)),
    el("div", { className: "setting" }, el("span", { textContent: "Fond" }), choice("theme", THEMES)),
    toggle("mirror_colors", "Lettres qui se ressemblent en couleur (b, d, p, q, m, n)"),
    toggle("syllables", "Syllabes colorées (mot modèle, corrections, cases en niveau « avec aide »)"),
    toggle("show_model", "Montrer le mot quelques secondes avant de le recomposer"),
    toggle("sounds", "Petits sons du jeu"),
  );
}

// --- Groupes de mots ---------------------------------------------------------
function renderLists() {
  const keys = new Set(state.words.map((w) => wordKey(w.text)));
  ideasPanel("lists-ideas", {
    has: (t) => keys.has(wordKey(t)),
    add: async (idea) => {
      // Un mot seul : on l'ajoute à « mes mots » (sans groupe).
      const w = await run(() => api.post("/api/words", idea));
      if (!state.words.some((x) => x.id === w.id)) state.words.push(w);
      toast(`« ${idea.text} » ajouté à tes mots`);
    },
    addAll: async (ideas, name) => {
      const l = await run(() => api.post("/api/lists", { name }));
      for (const i of ideas) await run(() => api.post(`/api/lists/${l.id}/words`, i));
      location.hash = "#/list/" + l.id;
    },
    allLabel: { needsMissing: false, text: (n, name) => `📚 Créer le groupe « ${name} »` },
  });
  const ul = $("lists-list");
  ul.replaceChildren(...state.lists.map((l) => el("li", { className: "row" },
    el("span", { className: "row-avatar", textContent: "📚" }),
    el("strong", { className: "row-title", textContent: l.name }),
    el("span", { className: "row-meta", textContent: plural(l.word_count, "mot") }),
    el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: "✏️ Modifier", onclick: () => (location.hash = "#/list/" + l.id) }),
    el("button", {
      type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": "Supprimer " + l.name,
      onclick: async () => {
        const n = state.sessions.filter((x) => x.list_ids.includes(l.id)).length;
        const inSessions = n ? ` Il sera aussi retiré de ${plural(n, "session")}.` : "";
        if (!confirm(`Supprimer le groupe « ${l.name} » ?${inSessions} Les mots restent dans l'onglet Mots.`)) return;
        await run(() => api.del(`/api/lists/${l.id}`));
        showDashboard();
      },
    }),
  )));
  $("lists-empty").classList.toggle("hidden", state.lists.length > 0);
}

// --- Banque de mots ----------------------------------------------------------
function renderWordBank() {
  const f = state.wordFilter.trim().toLocaleLowerCase("fr-FR");
  const counts = new Map();
  state.words.forEach((w) => counts.set(wordKey(w.text), (counts.get(wordKey(w.text)) || 0) + 1));
  const words = state.words.filter((w) => !f || w.text.toLocaleLowerCase("fr-FR").includes(f));
  $("bank-words").replaceChildren(...words.map((w, i) => wordItem(w, i, {
    rerender: renderWordBank,
    meta: (counts.get(wordKey(w.text)) > 1 ? "⚠️ doublon · " : "") + (w.list_count ? `dans ${plural(w.list_count, "groupe")}` : "dans aucun groupe"),
    remove: {
      icon: "🗑", label: "Supprimer",
      run: async () => {
        const msg = w.list_count
          ? `Supprimer « ${w.text} » ? Il sera retiré de ${plural(w.list_count, "groupe")}.`
          : `Supprimer « ${w.text} » ?`;
        if (!confirm(msg)) return;
        await run(() => api.del(`/api/words/${w.id}`));
        state.words = state.words.filter((x) => x !== w);
        renderWordBank();
      },
    },
  })));
  $("bank-empty").classList.toggle("hidden", state.words.length > 0);
  const keys = new Set(state.words.map((w) => wordKey(w.text)));
  const addBank = async (idea) => {
    const w = await run(() => api.post("/api/words", idea));
    if (!state.words.some((x) => x.id === w.id)) state.words.push(w);
    state.words.sort((a, b) => a.text.localeCompare(b.text, "fr"));
  };
  ideasPanel("bank-ideas", {
    has: (t) => keys.has(wordKey(t)),
    add: async (idea) => { await addBank(idea); renderWordBank(); },
    addAll: async (ideas) => { for (const i of ideas) await addBank(i); renderWordBank(); toast(`${plural(ideas.length, "mot")} ajouté${ideas.length > 1 ? "s" : ""} 👍`); },
    allLabel: { text: (n) => (n ? `Tout ajouter à mes mots (${n})` : "Tous ces mots sont déjà là ✓") },
  });
}

// --- Sessions ----------------------------------------------------------------
function renderSessions() {
  const box = $("sessions-by-child");
  const missing = [];
  if (!state.children.length) missing.push("un enfant");
  if (!state.lists.length) missing.push("un groupe de mots");
  $("sessions-missing").textContent = missing.length ? `Pour créer une session, ajoute d'abord ${missing.join(" et ")}.` : "";
  $("sessions-missing").classList.toggle("hidden", !missing.length);
  $("new-session-btn").disabled = missing.length > 0;
  renderSessionForm();

  const listName = (id) => (state.lists.find((l) => l.id === id) || {}).name || "(groupe supprimé)";
  box.replaceChildren(...state.children.map((c) => {
    const mine = state.sessions.filter((s) => s.child_id === c.id);
    return el("section", { className: "child-block" },
      el("h3", {}, el("span", { className: "row-avatar", textContent: c.avatar }), " ", c.name),
      mine.length ? el("ul", { className: "session-list" }, ...mine.map((s) => {
        const done = Math.min(s.lists_done, s.list_ids.length);
        return el("li", { className: "session-card" + (s.list_ids.length && done >= s.list_ids.length ? " done" : "") },
          el("div", { className: "session-info" },
            el("strong", { textContent: s.name }),
            el("div", { className: "badges" },
              el("span", { className: "badge", textContent: s.mode === "continuous" ? "⏩ Continu" : "🎯 Correction immédiate" }),
              el("span", { className: "badge", textContent: LEVELS[s.level] || LEVELS.normal }),
              s.review ? el("span", { className: "badge", textContent: "🔁 Mots à revoir" }) : null,
            ),
            s.list_ids.length
              ? el("span", { className: "row-meta", textContent: s.list_ids.map(listName).join(" · ") })
              : el("span", { className: "row-meta warn", textContent: "⚠️ Plus aucun groupe de mots : modifie la session pour en ajouter." }),
            s.list_ids.length ? el("span", { className: "row-meta", textContent: `${done}/${plural(s.list_ids.length, "groupe")} terminé${done > 1 ? "s" : ""}` }) : null,
          ),
          el("div", { className: "session-actions" },
            el("button", { type: "button", className: "btn btn-go", textContent: "▶ Jouer", disabled: !s.list_ids.length, onclick: () => (location.hash = "#/play/" + s.id) }),
            el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "✏️", "aria-label": "Modifier " + s.name,
              onclick: () => {
                state.draft = { id: s.id, child_id: s.child_id, mode: s.mode, level: s.level || "normal", review: !!s.review, list_ids: s.list_ids.slice(), name: s.name };
                renderSessionForm();
                $("session-form").scrollIntoView({ behavior: "smooth", block: "start" });
              },
            }),
            el("button", {
              type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": "Supprimer " + s.name,
              onclick: async () => {
                if (!confirm(`Supprimer la session « ${s.name} » ?`)) return;
                await run(() => api.del(`/api/sessions/${s.id}`));
                showDashboard();
              },
            }),
          ),
        );
      })) : el("p", { className: "empty", textContent: "Pas encore de session." }),
    );
  }));
}

function renderSessionForm() {
  const form = $("session-form");
  form.classList.toggle("hidden", !state.draft);
  if (!state.draft) return;
  const d = state.draft;
  $("session-form-title").textContent = d.id ? "Modifier la session" : "Nouvelle session";
  $("session-create").textContent = d.id ? "Enregistrer" : "Créer la session";
  if (document.activeElement !== $("session-name")) $("session-name").value = d.name || "";
  const sel = $("session-child");
  sel.replaceChildren(...state.children.map((c) => el("option", { value: c.id, textContent: `${c.avatar} ${c.name}` })));
  if (!state.children.some((c) => c.id === d.child_id)) d.child_id = state.children[0]?.id;
  sel.value = d.child_id || "";
  document.querySelectorAll('input[name="session-mode"]').forEach((r) => (r.checked = r.value === d.mode));
  document.querySelectorAll('input[name="session-level"]').forEach((r) => (r.checked = r.value === d.level));
  $("session-review").checked = d.review;
  d.list_ids = d.list_ids.filter((id) => state.lists.some((l) => l.id === id));
  $("session-lists").replaceChildren(...state.lists.map((l) => {
    const pos = d.list_ids.indexOf(l.id);
    return el("button", {
      type: "button", className: "pick" + (pos >= 0 ? " active" : ""), "aria-pressed": pos >= 0,
      onclick: () => {
        d.list_ids = pos >= 0 ? d.list_ids.filter((x) => x !== l.id) : [...d.list_ids, l.id];
        renderSessionForm();
      },
    },
    el("span", { className: "pick-num", textContent: pos >= 0 ? pos + 1 : "+" }),
    el("span", { textContent: l.name }),
    el("small", { textContent: plural(l.word_count, "mot") }));
  }));
  $("session-create").disabled = !d.child_id || !d.list_ids.length;
}

// ---------------------------------------------------------------------------
// Un mot (chips des lettres, micro, écoute, retrait) : utilisé dans l'onglet Mots et dans un groupe
// ---------------------------------------------------------------------------
function wordItem(w, index, { rerender, remove, meta }) {
  const chips = el("div", { className: "word-chips" });
  displayText(w.text).forEach((ch, ci) => {
    if (ch === " ") chips.append(el("span", { className: "chip-space" }));
    else if (!isLetter(ch)) chips.append(el("span", { className: "chip-fixed", textContent: ch }));
    else {
      const silent = w.silent.includes(ci);
      chips.append(el("button", {
        type: "button", className: "chip" + (silent ? " silent" : ""), textContent: ch, "aria-pressed": silent,
        title: silent ? "Lettre muette (toucher pour annuler)" : "Toucher pour marquer comme muette",
        onclick: async () => {
          const before = w.silent;
          w.silent = silent ? w.silent.filter((x) => x !== ci) : [...w.silent, ci];
          rerender();
          try { await api.patch(`/api/words/${w.id}`, { silent: w.silent }); }
          catch (err) { w.silent = before; rerender(); toast(err.message, "bad"); }
        },
      }));
    }
  });
  if (w.has_audio) chips.append(el("span", { className: "rec-badge", textContent: "ta voix" }));
  if (meta) chips.append(el("span", { className: "word-meta", textContent: meta }));

  const recording = recorder.isRecording(w.id);
  const mic = el("button", {
    type: "button",
    className: "btn btn-icon btn-mic" + (recording ? " recording" : w.has_audio ? " has-rec" : ""),
    textContent: recording ? "⏹" : "🎙",
    title: recording ? "Arrêter l'enregistrement" : w.has_audio ? "Réenregistrer ma voix" : "Enregistrer ma voix",
    disabled: !recorder.supported,
    onclick: () => toggleRecord(w, rerender),
  });
  mic.setAttribute("aria-label", mic.title + " pour " + w.text);

  return el("li", { className: "word-item" },
    el("span", { className: "word-num", textContent: index + 1 }),
    chips,
    el("div", { className: "word-actions" },
      mic,
      el("button", {
        type: "button", className: "btn btn-icon btn-secondary", textContent: "🔊", "aria-label": "Écouter " + w.text,
        onclick: () => speech.say(w.text, { audioUrl: audioUrl(w) }),
      }),
      el("button", {
        type: "button", className: "btn btn-icon btn-del", textContent: remove.icon, title: remove.label,
        "aria-label": `${remove.label} ${w.text}`, onclick: remove.run,
      }),
    ),
  );
}

async function toggleRecord(w, rerender) {
  if (recorder.isRecording(w.id)) { recorder.stop(); return; }
  try {
    await recorder.start(w.id, async (blob) => {
      rerender();
      if (!blob) return;
      try {
        const r = await api.put(`/api/words/${w.id}/audio`, blob);
        w.has_audio = true;
        w.audio_v = r.audio_v;
        rerender();
        speech.say(w.text, { audioUrl: audioUrl(w) });
      } catch (err) { toast(err.message, "bad"); }
    });
    rerender();
  } catch (err) {
    micError(err);
  }
}

function micError(err) {
  const name = (err && err.name) || "Erreur";
  const msg = (err && err.message) || String(err);
  const help = name === "NotAllowedError"
    ? "Le micro est refusé : autorise-le pour ce site dans les réglages du navigateur, puis recharge la page."
    : name === "NotFoundError" ? "Aucun micro trouvé sur cet appareil." : "Le micro n'a pas pu démarrer.";
  document.querySelectorAll(".mic-error").forEach((p) => {
    p.textContent = `${help} (${name} : ${msg})`;
    p.classList.remove("hidden");
  });
  clearTimeout(micError.t);
  micError.t = setTimeout(() => document.querySelectorAll(".mic-error").forEach((p) => p.classList.add("hidden")), 15000);
}

// ---------------------------------------------------------------------------
// Éditeur d'un groupe de mots
// ---------------------------------------------------------------------------
let editing = null; // { id, name, words }
let bank = [];      // tous les mots, pour proposer les mots existants

export async function showListEditor(id) {
  show("screen-list");
  $("list-words").replaceChildren();
  $("word-input").value = "";
  try {
    [editing, bank] = await Promise.all([api.get(`/api/lists/${id}`), api.get("/api/words")]);
  } catch (err) {
    if (err.status !== 401) { toast(err.message, "bad"); location.hash = "#/lists"; }
    return;
  }
  $("list-name-input").value = editing.name;
  renderWords();
}

function renderWords() {
  $("list-words").replaceChildren(...editing.words.map((w, i) => wordItem(w, i, {
    rerender: renderWords,
    remove: {
      icon: "✕", label: "Retirer du groupe",
      run: async () => {
        await run(() => api.del(`/api/lists/${editing.id}/words/${w.id}`));
        editing.words = editing.words.filter((x) => x !== w);
        renderWords();
      },
    },
  })));
  $("list-empty").classList.toggle("hidden", editing.words.length > 0);
  renderSuggestions();
  const keys = new Set(editing.words.map((w) => wordKey(w.text)));
  ideasPanel("list-ideas", {
    has: (t) => keys.has(wordKey(t)),
    add: (idea) => addToList(idea),
    addAll: async (ideas) => { for (const i of ideas) await addToList(i, true); },
    allLabel: { text: (n) => (n ? `Tout ajouter au groupe (${n})` : "Tous ces mots sont déjà dans le groupe ✓") },
  });
}

/** Mots déjà créés qui ne sont pas dans le groupe, filtrés par ce qui est tapé. */
function renderSuggestions() {
  const q = $("word-input").value.trim().toLocaleLowerCase("fr-FR");
  const inList = new Set(editing.words.map((w) => w.id));
  const matches = bank
    .filter((w) => !inList.has(w.id) && (!q || w.text.toLocaleLowerCase("fr-FR").includes(q)))
    .slice(0, 20);
  $("suggest-title").textContent = q ? "Mots existants qui correspondent" : "Ajouter un mot déjà créé";
  $("suggest-box").classList.toggle("hidden", matches.length === 0);
  $("suggestions").replaceChildren(...matches.map((w) => el("button", {
    type: "button", className: "suggestion", onclick: () => addToList({ word_id: w.id }),
  }, el("span", { textContent: "＋" }), " ", displayText(w.text).join(""), w.has_audio ? el("span", { textContent: " 🎙" }) : null)));
}

async function addToList(payload, quiet) {
  const w = await run(() => api.post(`/api/lists/${editing.id}/words`, payload));
  if (!editing.words.some((x) => x.id === w.id)) editing.words.push(w);
  else if (!quiet) toast(`« ${w.text} » est déjà dans le groupe`);
  if (!bank.some((x) => x.id === w.id)) bank.push(w);
  $("word-input").value = "";
  renderWords();
}

// ---------------------------------------------------------------------------
// Idées de mots : listes intégrées (sons, mots outils, thèmes) par niveau
// ---------------------------------------------------------------------------
const ideasState = {}; // par emplacement : { open, level, listId, random }

/**
 * Panneau repliable. has(key) : le mot est déjà là ; add(idea) / addAll(ideas, name) : ajoute.
 * mode "group" : le bouton principal crée un groupe tout prêt.
 */
function ideasPanel(slot, { has, add, addAll, allLabel }) {
  const st = (ideasState[slot] ||= { open: false, level: "", listId: null, random: null });
  const box = $(slot);
  const rerender = () => ideasPanel(slot, { has, add, addAll, allLabel });
  const toggle = el("button", {
    type: "button", className: "btn btn-small btn-ideas", "aria-expanded": String(st.open),
    textContent: st.open ? "✨ Idées de mots ▴" : "✨ Idées de mots ▾",
    onclick: () => { st.open = !st.open; rerender(); },
  });
  if (!st.open) return box.replaceChildren(toggle);

  const lists = WORD_LISTS.filter((l) => !st.level || l.level === st.level);
  const chip = (label, active, onclick) => el("button", { type: "button", className: "choice" + (active ? " active" : ""), "aria-pressed": String(active), textContent: label, onclick });
  const levels = el("div", { className: "choices" },
    chip("Tous niveaux", !st.level, () => { st.level = ""; st.listId = null; st.random = null; rerender(); }),
    ...LEVELS_ORDER.map((lv) => chip(lv, st.level === lv, () => { st.level = lv; st.listId = null; st.random = null; rerender(); })));
  const kinds = [...new Set(lists.map((l) => l.kind))];
  const pickers = kinds.map((k) => el("div", { className: "ideas-kind" },
    el("span", { className: "ideas-kind-title", textContent: k }),
    el("div", { className: "choices" }, ...lists.filter((l) => l.kind === k).map((l) =>
      chip(`${l.name} · ${l.level}`, st.listId === l.id, () => { st.listId = l.id; st.random = null; rerender(); })))));
  const randomBtn = chip("🎲 10 mots au hasard", !!st.random, () => {
    const pool = [...new Set(lists.flatMap((l) => l.words))].map(parseIdea).filter((w) => !has(w.text));
    st.random = pool.sort(() => Math.random() - 0.5).slice(0, 10);
    st.listId = null;
    rerender();
  });

  let ideas = null, name = "";
  if (st.random) { ideas = st.random; name = `Mots au hasard${st.level ? " " + st.level : ""}`; }
  else if (st.listId) { const l = WORD_LISTS.find((x) => x.id === st.listId); ideas = l.words.map(parseIdea); name = l.name; }

  let words = null;
  if (ideas) {
    const missing = ideas.filter((w) => !has(w.text));
    words = el("div", { className: "ideas-words" },
      el("p", { className: "hint", textContent: "Touche un mot pour l'ajouter. Les lettres muettes sont déjà grisées, tu peux les changer ensuite." }),
      el("div", { className: "suggestions" }, ...ideas.map((w) => {
        const there = has(w.text);
        return el("button", {
          type: "button", className: "suggestion idea" + (there ? " added" : ""), disabled: there,
          "aria-label": (there ? "Déjà ajouté : " : "Ajouter ") + w.text,
          onclick: async (e) => { e.currentTarget.disabled = true; await add(w).catch(() => {}); rerender(); },
        }, el("span", { textContent: there ? "✓ " : "＋ " }),
        ...displayText(w.text).map((ch, i) => el("span", { className: w.silent.includes(i) ? "idea-silent" : "", textContent: ch })));
      })),
      el("button", {
        type: "button", className: "btn btn-go btn-small", disabled: allLabel.needsMissing !== false && !missing.length,
        textContent: allLabel.text(missing.length, name),
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { await addAll(allLabel.needsMissing === false ? ideas : missing, name); } catch (_) { /* message déjà affiché */ }
          st.random = null;
          rerender();
        },
      }));
  }
  box.replaceChildren(el("div", { className: "ideas" }, toggle, levels, ...pickers, el("div", { className: "choices" }, randomBtn), words));
}

// ---------------------------------------------------------------------------
// Statistiques d'un enfant
// ---------------------------------------------------------------------------
export async function showChildStats(id) {
  show("screen-stats");
  $("stats-body").replaceChildren(el("p", { className: "empty", textContent: "Chargement…" }));
  let st;
  try { st = await api.get(`/api/children/${id}/stats`); } catch (err) {
    if (err.status !== 401) { toast(err.message, "bad"); location.hash = "#/children"; }
    return;
  }
  $("stats-avatar").textContent = st.child.avatar;
  $("stats-title").textContent = st.child.name;
  const pct = st.success_rate == null ? "–" : Math.round(st.success_rate * 100) + " %";
  const nEvals = Object.values(st.evals).reduce((a, b) => a + b, 0);
  const feel = st.eval_avg == null ? null : FEELINGS[Math.min(4, Math.max(0, Math.round(st.eval_avg) - 1))];

  const tiles = el("div", { className: "stat-tiles" },
    statTile("Sessions", String(st.sessions_count), `${st.sessions_played} jouée${st.sessions_played > 1 ? "s" : ""}`),
    statTile("Réussite moyenne", pct, st.words_played ? `sur ${plural(st.words_played, "mot")} joué${st.words_played > 1 ? "s" : ""}` : "pas encore de mot joué"),
    statTile("Ressenti moyen", feel ? feel.emoji : "–", feel ? `${feel.label} (${plural(nEvals, "avis", "avis")})` : "pas encore d'avis"),
  );

  const maxEval = Math.max(1, ...Object.values(st.evals));
  const evalBars = el("div", { className: "card" },
    el("h2", { textContent: `Comment ${st.child.name} a trouvé les sessions` }),
    el("ul", { className: "feel-bars" }, ...FEELINGS.map((f) => el("li", {},
      el("span", { className: "feel-emoji", textContent: f.emoji }),
      el("span", { className: "feel-label", textContent: f.label }),
      el("span", { className: "bar" }, el("span", { className: "bar-fill", style: `width:${(st.evals[f.level] / maxEval) * 100}%` })),
      el("span", { className: "feel-n", textContent: st.evals[f.level] }),
    ))),
  );

  const hard = el("div", { className: "card" },
    el("h2", { textContent: "Mots les plus difficiles" }),
    st.hardest.length
      ? el("ul", { className: "rows" }, ...st.hardest.map((h) => el("li", { className: "row" },
          el("strong", { className: "row-title", textContent: displayText(h.text).join("") }),
          el("span", { className: "row-meta", textContent: `raté ${h.fails} fois sur ${h.tries}` }),
          el("span", { className: "row-meta", textContent: `${h.avg_attempts} essai${h.avg_attempts > 1 ? "s" : ""} en moyenne` }),
        )))
      : el("p", { className: "empty", textContent: "Aucun mot raté pour l'instant. 🎉" }),
  );
  const history = el("div", { className: "card" },
    el("h2", { textContent: "Historique des sessions" }),
    el("p", { className: "empty", textContent: "Chargement…" }));
  const reset = el("div", { className: "card reset-card" },
    el("h2", { textContent: "Remettre à zéro" }),
    el("p", { className: "hint", textContent: `Efface les statistiques, l'historique et les ressentis de ${st.child.name}. Les sessions, les mots et les réglages sont gardés, et les sessions repartent de 0.` }),
    el("button", {
      type: "button", className: "btn btn-small btn-del-text", textContent: "🗑 Remettre les stats à zéro",
      onclick: async () => {
        if (!confirm(`Effacer toutes les statistiques et l'historique de ${st.child.name} ? C'est définitif.`)) return;
        try { await run(() => api.del(`/api/children/${id}/stats`)); } catch (_) { return; }
        toast("Statistiques remises à zéro");
        showChildStats(id);
      },
    }));
  $("stats-body").replaceChildren(tiles, history, hard, evalBars, reset);
  try {
    renderHistory(history, await api.get(`/api/children/${id}/history`));
  } catch (err) {
    history.lastChild.textContent = err.message;
  }
}

const LEVEL_LABEL = { help: "Avec aide", normal: "Normal", advanced: "Avancé" };
const fmtDate = (t) => new Date(t).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Historique en lecture seule : chaque partie, ses groupes, et pour chaque mot la réponse, les essais et les aides. */
function renderHistory(box, plays) {
  const title = box.firstChild;
  if (!plays.length) return box.replaceChildren(title, el("p", { className: "empty", textContent: "Aucune session jouée pour l'instant." }));
  let shown = 10;
  const list = el("div", { className: "history" });
  const more = el("button", { type: "button", className: "btn btn-small btn-ghost history-more", textContent: "Voir plus", onclick: () => { shown += 10; draw(); } });
  const draw = () => {
    list.replaceChildren(...plays.slice(0, shown).map((p, i) => playItem(p, i === 0)));
    more.classList.toggle("hidden", shown >= plays.length);
  };
  draw();
  box.replaceChildren(title, el("p", { className: "hint", textContent: "Touche une session pour revoir les mots. La réponse montrée est le premier essai, les erreurs sont soulignées." }), list, more);
}

function playItem(p, open) {
  const words = p.groups.flatMap((g) => g.words);
  const good = words.filter((w) => w.success).length;
  const feel = p.feeling ? FEELINGS[p.feeling - 1] : null;
  const det = el("details", { className: "history-play" },
    el("summary", {},
      el("span", { textContent: p.session_name }),
      el("span", { className: "history-date", textContent: fmtDate(p.started_at) }),
      el("span", { className: "badges" },
        el("span", { className: "badge", textContent: p.mode === "continuous" ? "Continu" : "Correction immédiate" }),
        p.level ? el("span", { className: "badge", textContent: LEVEL_LABEL[p.level] || p.level }) : null),
      el("span", { className: "history-score", textContent: `${good}/${words.length} du premier coup${feel ? " · " + feel.emoji : ""}` })),
    ...p.groups.map((g) => el("div", { className: "history-group" },
      el("h4", { textContent: g.name }),
      el("table", { className: "history-words" },
        el("thead", {}, el("tr", {},
          el("th", { textContent: "" }), el("th", { textContent: "Mot" }), el("th", { textContent: "1re réponse" }),
          el("th", { textContent: "Essais" }), el("th", { textContent: "Aides 💡" }))),
        el("tbody", {}, ...g.words.map((w) => el("tr", {},
          el("td", { textContent: w.success ? "✅" : w.skipped ? "⏭" : "🔁", title: w.skipped ? "Mot passé" : "" }),
          el("td", { className: "hw-word" }, ...displayText(w.text).map((ch, ci) => el("span", { className: w.silent.includes(ci) ? "silent" : "", textContent: ch }))),
          el("td", { className: "hw-answer" }, ...answerSpans(w)),
          el("td", { textContent: String(w.attempts) }),
          el("td", { textContent: w.hints ? String(w.hints) : "–" }),
        )))))));
  det.open = open;
  return det;
}

function answerSpans(w) {
  if (!w.answer) return [el("span", { textContent: w.skipped ? "passé sans répondre" : w.success ? "juste" : "–" })];
  const want = displayText(w.text);
  return Array.from(w.answer).map((ch, i) => el("span", { className: isLetter(ch) || ch === "?" ? (ch === want[i] ? "ok" : "err") : "", textContent: ch }));
}

function statTile(label, value, sub) {
  return el("div", { className: "stat-tile" },
    el("span", { className: "stat-label", textContent: label }),
    el("span", { className: "stat-value", textContent: value }),
    el("span", { className: "stat-sub", textContent: sub }));
}

// ---------------------------------------------------------------------------
async function run(fn) {
  try { return await fn(); } catch (err) { if (err.status !== 401) toast(err.message, "bad"); throw err; }
}

export function initDashboard() {
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => (location.hash = "#/" + t.dataset.tab)));

  $("child-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("child-name");
    if (!input.value.trim()) return;
    await run(() => api.post("/api/children", { name: input.value, avatar: newAvatar }));
    input.value = "";
    showDashboard();
  });

  $("list-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("new-list-name");
    if (!input.value.trim()) return;
    const l = await run(() => api.post("/api/lists", { name: input.value }));
    input.value = "";
    location.hash = "#/list/" + l.id;
  });

  // Banque de mots
  $("bank-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("bank-input");
    const text = input.value.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!text || !Array.from(text).some(isLetter)) return;
    const w = await run(() => api.post("/api/words", { text }));
    if (state.words.some((x) => x.id === w.id)) toast(`Le mot « ${w.text} » existe déjà`);
    else state.words.push(w);
    state.words.sort((a, b) => a.text.localeCompare(b.text, "fr"));
    input.value = "";
    state.wordFilter = "";
    $("bank-filter").value = "";
    renderWordBank();
  });
  $("bank-filter").addEventListener("input", (e) => { state.wordFilter = e.target.value; renderWordBank(); });

  // Sessions
  $("new-session-btn").addEventListener("click", () => {
    state.draft = state.draft && !state.draft.id ? null : { child_id: state.children[0]?.id, mode: "immediate", level: "normal", review: true, list_ids: [], name: "" };
    renderSessionForm();
  });
  $("session-child").addEventListener("change", (e) => { state.draft.child_id = e.target.value; });
  $("session-name").addEventListener("input", (e) => { state.draft.name = e.target.value; });
  document.querySelectorAll('input[name="session-mode"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.mode = r.value; }));
  document.querySelectorAll('input[name="session-level"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.level = r.value; }));
  $("session-review").addEventListener("change", (e) => { state.draft.review = e.target.checked; });
  $("session-cancel").addEventListener("click", () => { state.draft = null; renderSessionForm(); });
  $("session-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = state.draft;
    const payload = { child_id: d.child_id, mode: d.mode, level: d.level, review: d.review, list_ids: d.list_ids, name: d.name };
    if (d.id) await run(() => api.patch(`/api/sessions/${d.id}`, payload));
    else await run(() => api.post("/api/sessions", payload));
    toast(d.id ? "Session modifiée" : "Session créée 🎉", "good");
    state.draft = null;
    showDashboard("sessions");
  });

  // Éditeur de groupe
  $("list-back").addEventListener("click", () => (location.hash = "#/lists"));
  $("stats-back").addEventListener("click", () => (location.hash = "#/children"));
  $("list-name-input").addEventListener("change", async (e) => {
    if (!editing || !e.target.value.trim()) return;
    await run(() => api.patch(`/api/lists/${editing.id}`, { name: e.target.value }));
    editing.name = e.target.value.trim();
    toast("Nom enregistré", "good");
  });
  $("word-input").addEventListener("input", renderSuggestions);
  $("add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("word-input").value.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!text || !Array.from(text).some(isLetter)) return;
    await addToList({ text });
    $("word-input").focus();
  });
}
