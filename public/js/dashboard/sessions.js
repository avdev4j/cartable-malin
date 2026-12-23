/* Onglet Missions : liste, démarrage guidé. */
import { api } from "../api.js";
import { showDashboard } from "../dashboard.js";
import { t, tn } from "../i18n.js";
import { dueText } from "../due.js";
import { $, askConfirm, el, KIND_GROUPS, KINDS } from "../util.js";
import { AVATARS, createChild, openAccess } from "./children.js";
import { homoText } from "./mission-homophones.js";
import { countWords, groupNames, groupOthers, multStepsOf, multStepsText, sumsText, newDraft, openDraft, renderSessionForm, renderSessionNext, stepsText } from "./mission-form.js";
import { excerpt, recordPages } from "./mission-read.js";
import { childLang, fold, langOf, LEVELS, plural, run, shuffleCopy, state, withFocus } from "./state.js";

// --- Sessions ----------------------------------------------------------------
export function renderSessions() {
  const box = $("sessions-by-child");
  const noChild = !state.children.length;
  $("sessions-missing").textContent = noChild ? t("Pour créer une mission, ajoute d'abord un enfant.") : "";
  $("new-session-btn").disabled = noChild;
  const guided = renderGettingStarted();
  $("sessions-missing").classList.toggle("hidden", !noChild || guided);
  renderSessionNext();
  renderSessionForm();

  const byId = new Map(state.words.map((w) => [w.id, w]));
  // Recherche et filtre (À jouer / Déjà jouées), puis 5 missions par enfant et « Voir plus ».
  const sv = state.sessView;
  $("sessions-tools").classList.toggle("hidden", state.sessions.length <= 5);
  $("sessions-filter").replaceChildren(...[["all", "Toutes"], ["todo", "À jouer"], ["done", "Déjà jouées"]].map(([v, label]) => el("button", {
    type: "button", className: "choice" + (sv.filter === v ? " active" : ""), "aria-pressed": String(sv.filter === v), textContent: t(label),
    onclick: () => { sv.filter = v; renderSessions(); },
  })));
  const q = fold(sv.q.trim());
  box.replaceChildren(...state.children.map((c) => {
    const all = state.sessions.filter((s) => s.child_id === c.id);
    const groupOf = (s) => (KINDS[s.kind] || KINDS.spell).group;
    const order = Object.keys(KIND_GROUPS);
    // Rangées par type (Mots, puis Maths), dans l'ordre d'origine à l'intérieur de chaque type.
    const matching = all.filter((s) => (sv.filter === "all" || (sv.filter === "done") === !!s.plays) && (!q || fold(s.name).includes(q)))
      .map((s, i) => [s, i]).sort((a, b) => order.indexOf(groupOf(a[0])) - order.indexOf(groupOf(b[0])) || a[1] - b[1]).map(([s]) => s);
    const shown = sv.shown[c.id] || 5;
    const mine = matching.slice(0, shown);
    const more = matching.length - mine.length;
    const empty = all.length ? t("Aucune mission ne correspond.") : t("Pas encore de mission.");
    return el("section", { className: "child-block" },
      el("h3", {}, el("span", { className: "row-avatar", textContent: c.avatar }), " ", c.name,
        all.length ? el("small", { className: "row-meta", textContent: ` · ${plural(all.length, "mission")}` }) : null),
      !mine.length ? el("p", { className: "empty", textContent: empty }) : null,
      ...order.map((g) => mine.filter((s) => groupOf(s) === g)).filter((list) => list.length).map((list) => el("div", { className: "session-group" },
        el("h4", { className: "kind-group-title", textContent: KIND_GROUPS[groupOf(list[0])] }),
        el("ul", { className: "session-list" }, ...list.map((s) => {
        const mult = s.kind === "mult" || s.kind === "calc";
        const read = s.kind === "read";
        const phrases = s.kind === "order" ? s.config.sentences || [] : [];
        const words = s.word_ids.map((id) => byId.get(id)).filter(Boolean);
        const preview = words.slice(0, 8).map((w) => w.text).join(" · ") + (words.length > 8 ? " …" : "");
        const kind = KINDS[s.kind] || KINDS.spell;
        const homo = s.kind === "homophones";
        const others = groupNames(s);
        const playable = mult || read || homo || phrases.length || words.length;
        return el("li", { className: "session-card" + (s.plays ? " done" : "") },
          el("div", { className: "session-info" },
            el("strong", { textContent: s.name }),
            el("div", { className: "badges" },
              s.due_on && !s.plays ? el("span", { className: "badge due", textContent: "📅 " + dueText(s.due_on) }) : null,
              el("span", { className: "badge", textContent: `${kind.icon} ${kind.label}` }),
              others ? el("span", { className: "badge", title: t("Aussi pour {names}", { names: others }), textContent: tn(groupOthers(s).length + 1, "👥 {n} enfant", "👥 {n} enfants") }) : null,
              read ? null : el("span", { className: "badge", textContent: s.mode === "continuous" ? t("⏩ Continu") : t("🎯 Correction immédiate") }),
              ["spell", "missing", "syllables", "write", "order", "homophones"].includes(s.kind || "spell") ? el("span", { className: "badge", textContent: LEVELS[s.level] || LEVELS.normal }) : null,
              s.kind === "path" ? el("span", { className: "badge", textContent: stepsText(s.config.steps) }) : null,
              mult ? el("span", { className: "badge", textContent: multStepsText(multStepsOf(s.config)) }) : null,
            ),
            read
              ? el("span", { className: "row-meta read-excerpt", textContent: `${tn(countWords(s.config.text), "{n} mot", "{n} mots")} : ${excerpt(s.config.text)}` })
              : mult
              ? el("span", { className: "row-meta", textContent: sumsText(s.kind, s.config) + " · " + plural(s.config.count || 10, "calcul") + (s.kind === "mult" && s.config.max && s.config.max !== 10 ? " · " + t("jusqu'à × {max}", { max: s.config.max }) : "") })
              : homo
              ? el("span", { className: "row-meta", textContent: homoText(s.config.sets || [], s.config.lang || "fr", s.config.count || 10) })
              : phrases.length
              ? el("span", { className: "row-meta read-excerpt", textContent: `${plural(phrases.length, "phrase")} : ${excerpt(phrases.join(" "))}` })
              : words.length
              ? el("span", { className: "row-meta", textContent: `${plural(words.length, "mot")} : ${preview}` })
              : el("span", { className: "row-meta warn", textContent: t("⚠️ Aucun mot : modifie la mission pour en ajouter.") }),
            el("span", { className: "row-meta", textContent: s.plays ? t("Jouée {n} fois", { n: s.plays }) : t("Pas encore jouée") }),
            s.path && s.path.step > 1 ? el("span", { className: "row-meta", textContent: t("En cours : étape {step} sur {total}", s.path) }) : null,
          ),
          el("div", { className: "session-actions" },
            el("button", { type: "button", className: "btn btn-go", textContent: t("▶ Jouer"), disabled: !playable, onclick: () => (location.hash = "#/play/" + s.id) }),
            el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "✏️", "aria-label": t("Modifier {name}", { name: s.name }),
              onclick: () => openDraft(s, false),
            }),
            el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "⧉", "aria-label": t("Dupliquer {name}", { name: s.name }), title: t("Dupliquer"),
              onclick: () => openDraft(s, true),
            }),
            read ? el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "🎙", "aria-label": t("Enregistrer ma voix pour {name}", { name: s.name }), title: t("Lire le texte avec ma voix"),
              onclick: () => recordPages(s.config, s.config.lang),
            }) : null,
            !mult && s.kind !== "path" && words.length ? el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "📚", "aria-label": t("Faire un parcours avec les mots de {name}", { name: s.name }),
              title: t("Faire un parcours avec ces mots"),
              onclick: () => openDraft(s, true, "path"),
            }) : null,
            el("button", {
              type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": t("Supprimer {name}", { name: s.name }),
              onclick: async () => {
                const answer = await askConfirm(t("Supprimer la mission « {name} » ?", { name: s.name }), { ok: t("Supprimer"), danger: true, check: others && t("La supprimer aussi pour {names}", { names: others }) });
                if (!answer) return;
                await run(() => api.del(`/api/sessions/${s.id}${answer === "checked" ? "?group=1" : ""}`));
                showDashboard();
              },
            }),
          ),
        );
      })))),
      more > 0 ? el("button", {
        type: "button", className: "btn btn-small btn-ghost", textContent: tn(more, "Voir plus ({n} autre)", "Voir plus ({n} autres)"),
        onclick: () => { sv.shown[c.id] = shown + 10; renderSessions(); },
      }) : null,
    );
  }));
}
renderSessions = withFocus(renderSessions);

// --- Démarrage guidé : un enfant, une mission, et l'enfant joue ------------------
const GS_HIDDEN = "cm-gs-hidden";
/** Carte « Pour bien démarrer » en tête des missions, tant que les 3 étapes ne sont pas faites. Renvoie true si elle est affichée. */
function renderGettingStarted() {
  const box = $("getting-started");
  const child = state.children[0];
  const firstSession = child && state.sessions.find((s) => s.child_id === child.id);
  const done = [!!child, !!firstSession, state.children.some((c) => c.access_code) || state.sessions.some((s) => s.plays)];
  let hidden = false;
  try { hidden = localStorage.getItem(GS_HIDDEN) === "1"; } catch (_) { /* pas de stockage */ }
  const visible = !hidden && !done.every(Boolean);
  box.classList.toggle("hidden", !visible);
  if (!visible) return false;
  const current = done.indexOf(false);
  const step = (i, title, body) => el("li", { className: "gs-step" + (done[i] ? " done" : i === current ? " current" : "") },
    el("span", { className: "gs-num", "aria-hidden": "true", textContent: done[i] ? "✓" : String(i + 1) }),
    el("div", { className: "gs-body" }, el("strong", { textContent: title + (done[i] ? t(" (fait)") : "") }), i === current ? body : null));

  // Étape 1 : le prénom suffit (l'avatar et les réglages se changent plus tard).
  const nameInput = el("input", { type: "text", maxlength: "40", placeholder: t("Prénom"), "aria-label": t("Prénom de l'enfant"), autocomplete: "off" });
  const addChild = el("form", { className: "add-row", onsubmit: async (e) => {
    e.preventDefault();
    if (!nameInput.value.trim()) { nameInput.focus(); return; }
    try { await createChild(nameInput.value, AVATARS[Math.floor(Math.random() * AVATARS.length)]); } catch (_) { return; }
    showDashboard("sessions");
  } }, nameInput, el("button", { type: "submit", className: "btn btn-go", textContent: t("Ajouter") }));
  const addChildBox = el("div", { className: "gs-child" }, addChild);

  // Étape 2 : choisir ses mots, ou essayer tout de suite avec des mots de CP.
  const lang = childLang(child?.id);
  const grade = lang === "en" ? "Reception" : "CP";
  const cpWords = state.words.filter((w) => langOf(w) === lang && (w.tags || []).includes(grade));
  const mission = el("div", { className: "form-actions gs-actions" },
    el("button", { type: "button", className: "btn btn-go", textContent: t("＋ Choisir les mots"), onclick: () => {
      state.draft = { ...newDraft(child.id), page: "content", scroll: true };
      renderSessionForm();
      $("session-search").focus();
    } }),
    cpWords.length >= 6 ? el("button", { type: "button", className: "btn btn-secondary", textContent: t("⚡ Essayer avec 6 mots de {grade}", { grade }), onclick: async (e) => {
      e.target.disabled = true;
      const ids = shuffleCopy(cpWords).slice(0, 6).map((w) => w.id);
      let s;
      try { s = await run(() => api.post("/api/sessions", { child_id: child.id, kind: "spell", mode: "immediate", level: "help", word_ids: ids, name: t("Premiers mots ({grade})", { grade }) })); }
      catch (_) { e.target.disabled = false; return; }
      state.next = { id: s.id, child_id: child.id };
      showDashboard("sessions");
    } }) : null);

  // Étape 3 : jouer ici, ou donner un accès à l'enfant sur son appareil.
  const launch = firstSession ? el("div", { className: "form-actions gs-actions" },
    el("button", { type: "button", className: "btn btn-go", textContent: t("▶ Jouer ici avec {name}", { name: child.name }), onclick: () => (location.hash = "#/play/" + firstSession.id) }),
    el("button", { type: "button", className: "btn btn-secondary", textContent: t("🔑 Sur l'appareil de {name}", { name: child.name }), onclick: () => openAccess(child.id) })) : null;

  box.replaceChildren(
    el("div", { className: "card-head" },
      el("h2", { id: "gs-title", textContent: t("🚀 Pour bien démarrer") }),
      el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Masquer"), onclick: () => {
        try { localStorage.setItem(GS_HIDDEN, "1"); } catch (_) { /* tant pis */ }
        renderSessions();
      } })),
    el("p", { className: "hint", textContent: t("En trois étapes, l'enfant peut jouer. Plus de 400 mots sont déjà prêts à l'emploi.") }),
    el("ol", { className: "gs-steps" },
      step(0, t("Ajouter un enfant"), addChildBox),
      step(1, child ? t("Préparer une mission pour {name}", { name: child.name }) : t("Préparer une mission"), mission),
      step(2, child ? t("Lancer la mission avec {name}", { name: child.name }) : t("Lancer la mission"), launch)));
  if (current === 0 && document.activeElement === document.body) setTimeout(() => nameInput.focus(), 0);
  return true;
}
