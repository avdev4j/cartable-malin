/* Assistant de mission : une question par page (enfant, activité, contenu, réglages). */
import { api } from "../api.js";
import { recorder } from "../audio.js";
import { t, tn } from "../i18n.js";
import { dueText } from "../due.js";
import { sentenceLines } from "../sentence.js";
import { $, askConfirm, DEFAULT_STEPS, displayText, el, isLetter, keepFocus, KIND_GROUPS, KINDS, STEP_KINDS, toast } from "../util.js";
import { openAccess } from "./children.js";
import { draftOpened, keepDraft, renderDrafts, saveNow } from "./draft-store.js";
import { homophonesReady, homoText, renderHomophones } from "./mission-homophones.js";
import { renderSentences, sentencesReady } from "./mission-order.js";
import { childFormat, renderRead, renderReadPreview } from "./mission-read.js";
import {
  childLang, childNames, CHOICE_LEVELS, draftWords, filterWords, langOf, LEVELS, plural, run, sameWord, state, wordExample, wordKey, wordLangChoice, WRITE_LEVELS,
} from "./state.js";
import { cleanItem, cleanQuery, findWord, MAX_LIST, splitWords, wordsFromList } from "./word-entry.js";
import { renderWordBank, tagBar, upsertWord } from "./words.js";

/** Juste après la création d'une mission : la jouer tout de suite, ou la donner à l'enfant. */
export function renderSessionNext() {
  const box = $("session-next");
  const n = state.next;
  const s = n && state.sessions.find((x) => x.id === n.id);
  const c = s && state.children.find((x) => x.id === s.child_id);
  const many = c && n.child_ids?.length > 1;
  const noAccess = many && state.children.some((x) => n.child_ids.includes(x.id) && !x.access_code);
  const gsShown = !$("getting-started").classList.contains("hidden");
  box.classList.toggle("hidden", !c || gsShown);
  if (!c || gsShown) return;
  if (many) {
    box.replaceChildren(
      el("p", { className: "session-next-title", textContent: t("✅ La mission « {mission} » est prête pour {name}.", { mission: s.name, name: childNames(n.child_ids) }) }),
      el("p", { className: "hint", textContent: noAccess
        ? t("Chaque enfant la verra en ouvrant son espace. Certains n'ont pas encore d'accès (un code en images).")
        : t("Chaque enfant la verra en ouvrant son espace, et avance à son rythme.") }),
      el("div", { className: "form-actions gs-actions" },
        noAccess ? el("button", { type: "button", className: "btn btn-secondary", textContent: t("🔑 Voir les accès"), onclick: () => { state.next = null; location.hash = "#/children"; } }) : null,
        el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Fermer"), onclick: () => { state.next = null; renderSessionNext(); } })));
    return;
  }
  box.replaceChildren(
    el("p", { className: "session-next-title", textContent: t("✅ La mission « {mission} » est prête pour {name}.", { mission: s.name, name: c.name }) }),
    el("p", { className: "hint", textContent: c.access_code
      ? t("{name} la verra en ouvrant son espace enfant.", { name: c.name })
      : t("Pour que {name} la retrouve sur son appareil, crée son accès (un code en images).", { name: c.name }) }),
    el("div", { className: "form-actions gs-actions" },
      el("button", { type: "button", className: "btn btn-go", textContent: t("▶ La jouer maintenant"), onclick: () => { state.next = null; location.hash = "#/play/" + s.id; } }),
      c.access_code ? null : el("button", { type: "button", className: "btn btn-secondary", textContent: t("🔑 Créer l'accès de {name}", { name: c.name }), onclick: () => { state.next = null; openAccess(c.id); } }),
      el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Fermer"), onclick: () => { state.next = null; renderSessionNext(); } })));
}

/** « À faire pour » : la date choisie, dite en toutes lettres pour la vérifier d'un coup d'œil. */
export function renderDue() {
  const v = state.draft.due_on || "";
  const input = $("session-due");
  if (input.value !== v) input.value = v;
  $("session-due-clear").classList.toggle("hidden", !v && !input.validity.badInput);
}

/** Rappel en tête de la dernière page de l'assistant : pour qui, quelle activité, combien de mots. */
export function renderOptionsSummary() {
  const d = state.draft;
  if (!d) return;
  const names = childNames(d.child_ids);
  const kind = KINDS[d.kind] || KINDS.spell;
  const parts = [];
  if (names) parts.push(t("Pour {name}", { name: names }));
  parts.push(`${kind.icon} ${kind.label}`);
  if (d.kind === "mult" || d.kind === "calc") parts.push(sumsText(d.kind, d.config));
  else if (d.kind === "homophones") parts.push(homoText(d.homo.sets, d.lang, d.homo.count));
  else if (d.kind === "order") parts.push(plural(sentenceLines(d.sentences).length, "phrase"));
  else if (d.kind === "read") parts.push(tn(countWords(d.config.text), "Texte de {n} mot", "Texte de {n} mots"));
  else parts.push(plural(d.word_ids.length, "mot"));
  if (d.due_on) parts.push("📅 " + dueText(d.due_on));
  $("session-recap").textContent = parts.join(" · ");
}

// --- Assistant de mission : une question par page -------------------------------
/** Pages de l'assistant. Avec un seul enfant, il n'y a pas à choisir pour qui. */
export const missionPages = () => [...(state.children.length > 1 ? ["child"] : []), "kind", "content", "settings"];
const PAGE_TITLES = { child: "Enfant", kind: "Activité", content: "Contenu", settings: "Réglages" };
/** Le contenu est prêt : des mots, ou au moins une table et une façon de jouer. */
export const contentReady = (d) => (d.kind === "mult" ? d.config.tables.length > 0 && d.config.mult_steps.length > 0
  : d.kind === "calc" ? d.config.ops.length > 0 && d.config.mult_steps.length > 0
  : d.kind === "homophones" ? homophonesReady(d) : d.kind === "order" ? sentencesReady(d) : d.kind === "read" ? countWords(d.config.text) > 0 : d.word_ids.length > 0);
/** Nombre de mots d'un texte à lire. */
export const countWords = (text) => (String(text || "").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
/** On peut aller sur une page si toutes celles d'avant sont prêtes (seul le contenu peut manquer). */
const canReach = (d, page) => {
  const pages = missionPages();
  if (page !== "child" && !d.child_ids.length) return false;
  return pages.indexOf(page) <= pages.indexOf("content") || contentReady(d);
};

function goToPage(page) {
  const d = state.draft;
  if (!d || !canReach(d, page)) return;
  d.page = page;
  renderWizard();
  const form = $("session-form");
  form.querySelector(`[data-page="${page}"] .wizard-q`)?.focus({ preventScroll: true });
  if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ block: "start" });
}
export function stepPage(delta) {
  const pages = missionPages();
  const i = pages.indexOf(state.draft.page);
  const next = pages[Math.max(0, Math.min(pages.length - 1, i + delta))];
  goToPage(next);
}

/** Montre la page en cours, le fil des étapes et les boutons Retour, Suivant, Créer. */
function renderWizard() {
  const d = state.draft;
  if (!d) return;
  const pages = missionPages();
  if (!pages.includes(d.page) || !d.child_ids.length) d.page = pages[0]; // l'enfant d'un brouillon a pu être supprimé
  const i = pages.indexOf(d.page);
  const last = i === pages.length - 1;
  document.querySelectorAll("#session-form .wizard-page").forEach((p) => p.classList.toggle("hidden", p.dataset.page !== d.page));
  $("session-stepper").replaceChildren(...pages.map((p, k) => {
    const reach = canReach(d, p);
    return el("li", { className: "wizard-step" + (k === i ? " current" : k < i ? " done" : "") },
      el("button", {
        type: "button", className: "wizard-step-btn", disabled: !reach || k === i, "aria-current": k === i ? "step" : null,
        onclick: () => goToPage(p),
      }, el("span", { className: "wizard-num", "aria-hidden": "true", textContent: k < i ? "✓" : String(k + 1) }),
      el("span", { className: "wizard-label", textContent: t(PAGE_TITLES[p]) })));
  }));
  $("session-content-q").textContent = d.kind === "mult" || d.kind === "calc" ? t("Quels calculs ?") : d.kind === "order" || d.kind === "homophones" ? t("Quelles phrases ?") : d.kind === "read" ? t("Quel texte ?") : t("Quels mots ?");
  $("session-back").classList.toggle("hidden", i === 0);
  $("session-forward").classList.toggle("hidden", last);
  const noChild = d.page === "child" && !d.child_ids.length;
  const blocked = noChild || (d.page === "content" && !contentReady(d));
  $("session-forward").disabled = blocked;
  $("session-wait").textContent = noChild ? t("Choisis au moins un enfant pour continuer.") : blocked ? (d.kind === "mult" ? t("Choisis au moins une table pour continuer.") : d.kind === "calc" ? t("Choisis au moins une opération pour continuer.")
    : d.kind === "homophones" ? t("Choisis au moins un groupe de mots pour continuer.") : d.kind === "order" ? t("Écris au moins une phrase pour continuer.") : d.kind === "read" ? t("Colle ou scanne un texte pour continuer.") : t("Choisis au moins un mot pour continuer.")) : "";
  // Une mission qui existe déjà s'enregistre depuis n'importe quelle page.
  $("session-create").classList.toggle("hidden", !last && !d.id);
  renderOptionsSummary();
  keepDraft(d);
  // L'aperçu se mesure une fois affiché (lignes sur fond de couleur).
  if (d.kind === "read" && d.page === "settings") renderReadPreview();
}

/** Les missions des autres enfants, créées en même temps que celle-ci. */
export const groupOthers = (s) => (s.group_id ? state.sessions.filter((x) => x.group_id === s.group_id && x.id !== s.id && state.children.some((c) => c.id === x.child_id)) : []);
export const groupNames = (s) => childNames(groupOthers(s).map((x) => x.child_id));

/** Change les enfants de la mission. Le premier donne la langue et la mise en forme de départ. */
function setChildren(d, ids) {
  const before = d.child_id;
  d.child_ids = state.children.map((c) => c.id).filter((id) => ids.includes(id));
  d.child_id = d.child_ids[0];
  if (d.child_id === before) return;
  // Pas encore de mot choisi : la mission prend la langue de l'enfant.
  if (d.child_id && !d.word_ids.length && d.lang !== childLang(d.child_id)) { d.lang = childLang(d.child_id); d.tags = []; }
  if (sameFormat(d.config.format, childFormat(before))) d.config.format = childFormat(d.child_id);
}
const sameFormat = (a, b) => Object.keys(b).every((k) => a[k] === b[k]);
/** Texte à lire pour plusieurs enfants : chacun garde sa mise en forme, avec seulement ce que l'adulte a changé. */
export function formatsFor(d) {
  if (d.kind !== "read" || d.child_ids.length < 2) return undefined;
  const start = childFormat(d.child_id);
  const changed = Object.fromEntries(Object.entries(d.config.format).filter(([k, v]) => v !== start[k]));
  return Object.fromEntries(d.child_ids.map((id) => [id, { ...childFormat(id), ...changed }]));
}

/** Enfants en cartes : un ou plusieurs pour une nouvelle mission, un seul pour une mission qui existe déjà. */
function renderChildCards() {
  const d = state.draft;
  $("session-children").replaceChildren(...state.children.map((c) => {
    const on = d.child_ids.includes(c.id);
    const n = state.sessions.filter((s) => s.child_id === c.id).length;
    return el("button", {
      type: "button", role: d.id ? "radio" : "checkbox", "aria-checked": String(on), className: "child-card" + (on ? " active" : ""),
      onclick: () => {
        setChildren(d, d.id ? [c.id] : on ? d.child_ids.filter((id) => id !== c.id) : [...d.child_ids, c.id]);
        keepFocus($("session-children"), renderSessionForm);
      },
    }, el("span", { className: "child-card-avatar", "aria-hidden": "true", textContent: c.avatar }),
      el("strong", { className: "child-card-name", textContent: c.name }), " ",
      el("small", { className: "child-card-meta", textContent: n ? plural(n, "mission") : t("aucune mission") }));
  }));
  $("session-children").setAttribute("role", d.id ? "radiogroup" : "group");
  $("session-children-hint").classList.toggle("hidden", !!d.id);
  const all = d.child_ids.length === state.children.length;
  const allBtn = $("session-children-all");
  allBtn.classList.toggle("hidden", !!d.id || state.children.length < 3);
  allBtn.textContent = all ? t("Tout décocher") : t("Choisir tous les enfants");
  allBtn.onclick = () => { setChildren(d, all ? [] : state.children.map((c) => c.id)); renderSessionForm(); };
}

/** Additions et soustractions, et table à trou : les réglages de départ. */
const NEW_SUMS = { ops: ["add"], sum_max: 20, carry: true, hole: false };
/** « Tables de 7, 8 · nombre qui manque », « ➕ et ➖ jusqu'à 20 » : ce que l'enfant va calculer. */
export function sumsText(kind, c) {
  if (kind === "mult") return t("Tables de {tables}", { tables: (c.tables || []).join(", ") }) + (c.hole ? " · " + t("nombre qui manque") : "");
  const ops = (c.ops || []).map((o, i) => (i ? t(OPS[o]).toLocaleLowerCase() : t(OPS[o]))).join(t(" et "));
  return t("{ops} jusqu'à {max}", { ops, max: c.sum_max || 20 }) + (c.carry === false && c.sum_max > 10 ? " · " + t("sans retenue") : "");
}
const OPS = { add: "Additions", sub: "Soustractions" };

/** Avec plusieurs enfants, rien n'est coché d'avance : l'adulte choisit pour qui. */
export function newDraft(childId = state.children.length === 1 ? state.children[0].id : undefined) {
  return { page: missionPages()[0], child_id: childId, child_ids: childId ? [childId] : [], lang: childLang(childId), kind: "spell", config: { tables: [2], count: 5, max: 10, show_model: false, model_time: 0, syl_max: 3, steps: cloneSteps(DEFAULT_STEPS), mult_steps: MULT_STEPS.slice(), mult_order: "groups", ...NEW_SUMS, text: "", format: childFormat(childId) }, mode: "immediate", level: "normal", article: false, word_ids: [], sentences: "", homo: { sets: [], count: 10 }, name: "", due_on: "", q: "", tags: [] };
}
/** Ouvre le formulaire pour modifier une session, ou pour la dupliquer (nouvelle session pré-remplie). */
export function openDraft(s, copy, kind = null) {
  state.draft = {
    id: copy ? undefined : s.id, page: copy ? missionPages()[0] : "content", child_id: s.child_id, child_ids: [s.child_id], mode: s.mode, level: s.level || "normal", article: !!s.article,
    kind: s.kind || "spell", config: { tables: [2], count: 5, max: 10, syl_max: 3, text: "", ...NEW_SUMS, ops: NEW_SUMS.ops.slice(), ...(s.config || {}), steps: cloneSteps(s.config?.steps || DEFAULT_STEPS),
      format: { ...childFormat(s.child_id), ...(s.config?.format || {}) } },
    word_ids: s.word_ids.slice(), sentences: (s.config?.sentences || []).join("\n"), homo: { sets: (s.config?.sets || []).slice(), count: s.config?.count || 10 }, name: copy ? t("{name} (copie)", { name: s.name }) : s.name, due_on: copy ? "" : s.due_on || "", q: "", tags: [],
  };
  // Copie : l'adulte choisit pour qui, comme pour une nouvelle mission.
  if (copy && !kind && state.children.length > 1) {
    Object.assign(state.draft, { child_id: undefined, child_ids: [] });
    if (sameFormat(state.draft.config.format, childFormat(s.child_id))) state.draft.config.format = childFormat();
  }
  state.draft.group = !copy && groupOthers(s).length > 0;
  // Langue de la mission : celle de ses mots.
  const first = state.words.find((w) => s.word_ids.includes(w.id));
  state.draft.lang = ["read", "order", "homophones"].includes(s.kind) ? (s.config?.lang === "en" ? "en" : "fr") : first ? langOf(first) : childLang(s.child_id);
  state.draft.config.mult_steps = s.kind === "mult" || s.kind === "calc" ? multStepsOf(s.config || {}) : MULT_STEPS.slice();
  // « Faire un parcours avec ces mots » : mêmes mots, en étapes.
  if (kind) { state.draft.kind = kind; state.draft.name = t("{name} (parcours)", { name: s.name }); }
  renderSessionForm();
  $("session-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Rouvre une mission commencée. Un réglage ajouté à l'app depuis prend sa valeur de départ. */
function resumeDraft(d) {
  saveNow();
  const fresh = newDraft(d.child_id);
  state.draft = { ...fresh, ...d, config: { ...fresh.config, ...d.config }, homo: { ...fresh.homo, ...d.homo }, q: "", tags: [], scroll: true };
  state.next = null;
  renderSessionNext();
  renderSessionForm();
  $("session-form").querySelector(`[data-page="${state.draft.page}"] .wizard-q`)?.focus({ preventScroll: true });
}

export function renderSessionForm() {
  const form = $("session-form");
  renderDrafts(resumeDraft);
  form.classList.toggle("hidden", !state.draft);
  if (!state.draft) return;
  const d = state.draft;
  $("session-form-title").textContent = d.id ? t("Modifier la mission") : t("Nouvelle mission");
  $("session-create").textContent = d.id ? t("Enregistrer") : t("Créer la mission");
  if (document.activeElement !== $("session-name")) $("session-name").value = d.name || "";
  const live = state.children.map((c) => c.id);
  d.child_ids = d.child_ids.filter((id) => live.includes(id));
  if (!d.child_ids.length && (d.id || live.length === 1)) d.child_ids = live.slice(0, 1);
  d.child_id = d.child_ids[0];
  renderGroup(d);
  renderDue();
  renderChildCards();
  document.querySelectorAll('input[name="session-mode"]').forEach((r) => (r.checked = r.value === d.mode));
  document.querySelectorAll('input[name="session-level"]').forEach((r) => (r.checked = r.value === d.level));
  $("session-article").checked = !!d.article;
  $("session-model").checked = !!d.config.show_model;
  $("session-model-time").value = String(d.config.model_time || 0);
  $("session-model-time-field").classList.toggle("hidden", !d.config.show_model);
  renderKind();
  renderWordPicker();
  renderWizard();
  draftOpened(d);
  if (d.scroll && !$("panel-sessions").classList.contains("hidden")) {
    d.scroll = false;
    setTimeout(() => $("session-form").scrollIntoView({ block: "start" }), 0);
  }
}

/** Mission créée pour plusieurs enfants : les changements valent pour tous, sauf si l'adulte décoche. */
function renderGroup(d) {
  const s = d.id && state.sessions.find((x) => x.id === d.id);
  const names = s ? groupNames(s) : "";
  $("session-group-field").classList.toggle("hidden", !names);
  $("session-group").checked = !!d.group;
  $("session-group-text").textContent = t("Changer aussi la mission pour {names}", { names });
}

/** Le bouton de création attend un enfant, et des mots (ou au moins une table pour les multiplications). */
export function updateCreateButton() {
  const d = state.draft;
  if (!d) return;
  renderSylField(); // l'exemple de répartition suit le nombre de mots
  $("session-create").disabled = !d.child_id || !contentReady(d);
  renderWizard();
}

const cloneSteps = (steps) => steps.map((st) => ({ ...st }));

/** Tables : les façons de jouer chaque calcul, toujours dans cet ordre (construire, trouver parmi 3, écrire). */
const MULT_STEPS = ["build", "choose", "type"];
const MULT_STEP_INFO = {
  build: ["🧺", "Construire les groupes", "L'enfant remplit un groupe en y glissant des objets, puis le copie autant de fois qu'il faut. Sous chaque groupe, le total monte : 3, 6, 9…"],
  choose: ["🎯", "Trouver le résultat", "L'enfant voit le calcul et touche le bon résultat parmi 3."],
  type: ["⌨️", "Écrire le résultat", "L'enfant tape le résultat sur un pavé de chiffres, sans propositions."],
};
/** Tables à trou : l'enfant cherche le nombre qui manque. */
const HOLE_STEP_INFO = {
  choose: ["🎯", "Trouver le nombre", "L'enfant voit « 7 × ? = 56 » et touche le nombre qui manque parmi 3."],
  type: ["⌨️", "Écrire le nombre", "L'enfant tape le nombre qui manque sur un pavé de chiffres."],
};
export const multStepsOf = (config) => {
  const raw = Array.isArray(config.mult_steps) ? config.mult_steps : [config.mult_mode || "choose"];
  return MULT_STEPS.filter((m) => raw.includes(m));
};
/** « 🧺 → 🎯 → ⌨️ · 3 étapes », ou le nom de la seule étape. */
export function multStepsText(steps) {
  if (steps.length === 1) return `${MULT_STEP_INFO[steps[0]][0]} ${t(MULT_STEP_INFO[steps[0]][1])}`;
  return steps.map((m) => MULT_STEP_INFO[m][0]).join(" → ") + " " + t("pour chaque calcul");
}
/** « 👀 → 🧩 → 🔤 » : les étapes d'un parcours en un coup d'œil. */
export function stepsText(steps = []) {
  return steps.map((st) => (KINDS[st.kind] || KINDS.spell).icon).join(" → ") + " · " + t("{n} étapes", { n: steps.length });
}

/** Étapes d'un parcours : une activité et un niveau chacune, de 2 à 4 étapes. */
export function renderSteps() {
  const d = state.draft;
  const steps = d.config.steps;
  $("session-steps").replaceChildren(...steps.map((st, i) => el("li", { className: "path-step" },
    el("span", { className: "path-step-n", textContent: t("Étape {n}", { n: i + 1 }) }),
    el("select", {
      "aria-label": t("Activité de l'étape {n}", { n: i + 1 }),
      onchange: (e) => { st.kind = e.target.value; st.level = !st.level || (st.kind === "write" && st.level === "advanced") ? "normal" : st.level; renderSteps(); renderSylField(); renderOptionsSummary(); },
    }, ...STEP_KINDS.map((k) => el("option", { value: k, selected: st.kind === k, textContent: `${KINDS[k].icon} ${KINDS[k].label}` }))),
    el("select", {
      "aria-label": t("Niveau de l'étape {n}", { n: i + 1 }),
      onchange: (e) => { st.level = e.target.value; },
    }, ...Object.entries(st.kind === "choose" ? CHOICE_LEVELS : st.kind === "write" ? WRITE_LEVELS : LEVELS).map(([v, label]) => el("option", { value: v, selected: (st.level || "normal") === v, textContent: label }))),
    el("button", {
      type: "button", className: "btn btn-icon btn-del", textContent: "✕", "aria-label": t("Retirer l'étape {n}", { n: i + 1 }),
      disabled: steps.length <= 2, onclick: () => { steps.splice(i, 1); renderSteps(); renderSylField(); renderOptionsSummary(); },
    }))));
  $("session-step-add").disabled = steps.length >= 4;
}

/** La mission fait-elle assembler des syllabes (seule ou comme étape d'un parcours) ? */
const usesSyllables = (d) => d.kind === "syllables" || (d.kind === "path" && d.config.steps.some((st) => st.kind === "syllables"));

/** Syllabes : combien de mots au plus sur un écran. Les mots sont répartis au plus juste entre les écrans. */
export function renderSylField() {
  const d = state.draft;
  const on = usesSyllables(d);
  $("session-syl-field").classList.toggle("hidden", !on);
  if (!on) return;
  const max = d.config.syl_max || 3;
  $("session-syl-max").value = String(max);
  const n = d.word_ids.length;
  const k = Math.ceil(Math.min(n, 10) / max);
  const sizes = Array.from({ length: k }, (_, i) => Math.round(((i + 1) * Math.min(n, 10)) / k) - Math.round((i * Math.min(n, 10)) / k));
  const example = n > max && n <= 10 ? " " + t("Avec ces {n} mots : {sizes} mots.", { n, sizes: sizes.join(t(" puis ")) }) : "";
  $("session-syl-hint").textContent = t("Les syllabes de plusieurs mots sont mélangées, et l'enfant reforme chaque mot.") + " "
    + t("Les mots sont répartis au plus juste entre les écrans : 5 mots avec 3 au plus, ça fait 3 puis 2.") + example
    + " " + t("Avec aide : l'ampoule place la syllabe suivante. Avancé : quelques syllabes en trop se glissent parmi les bonnes.");
}

/** « Écrire le mot », « Remettre la phrase en ordre » et « Choisir le mot » : deux niveaux seulement, avec leurs explications. */
function renderWriteTexts(d) {
  const write = d.kind === "write";
  const order = d.kind === "order", homo = d.kind === "homophones";
  if ((write || order || homo) && d.level === "advanced") {
    d.level = "normal";
    document.querySelectorAll('input[name="session-level"]').forEach((r) => (r.checked = r.value === d.level));
  }
  $("session-level-advanced").classList.toggle("hidden", write || order || homo);
  $("session-level-help-text").textContent = homo ? t("L'astuce pour choisir est affichée sous la phrase.") : order ? t("La phrase est lue au début, et une ampoule place le mot suivant.") : write ? t("Un trait par lettre, et une ampoule qui écrit la lettre suivante.") : t("Seulement les lettres du mot, et une ampoule qui place la lettre suivante.");
  $("session-level-normal-text").textContent = homo ? t("L'astuce s'affiche seulement après une erreur.") : order ? t("La phrase n'est pas lue au début. L'enfant touche 🔊 s'il veut l'entendre.") : write ? t("Juste le clavier, sans traits ni ampoule.") : t("Seulement les lettres du mot, sans ampoule.");
  $("session-article-text").textContent = write ? t("Écrire aussi l'article (« la », « le », « l' »…), pas seulement le nom") : t("Recomposer aussi l'article (« la », « le », « l' »…), pas seulement le nom");
}

/** Tables ou additions et soustractions : opérations, taille des nombres, résultat ou nombre qui manque. */
function renderSums(d) {
  const calc = d.kind === "calc", c = d.config;
  $("session-mult-tables").classList.toggle("hidden", calc);
  $("session-max-field").classList.toggle("hidden", calc);
  $("session-calc").classList.toggle("hidden", !calc);
  $("session-hole").replaceChildren(...[
    [false, "7 × 8 = ?", "Le résultat"],
    [true, "7 × ? = 56", "Le nombre qui manque. Utile avant les divisions."],
  ].map(([v, sum, help]) => el("label", { className: "mode" },
    el("input", { type: "radio", name: "session-hole", checked: !!c.hole === v, onchange: () => { c.hole = v; renderKind(); } }),
    el("span", { className: "mode-box" }, el("strong", { textContent: sum }), el("small", { textContent: t(help) })))));
  $("session-ops").replaceChildren(...Object.entries(OPS).map(([op, label]) => {
    const on = c.ops.includes(op);
    return el("button", { type: "button", className: "table-choice wide" + (on ? " active" : ""), "aria-pressed": String(on), textContent: `${op === "add" ? "➕" : "➖"} ${t(label)}`,
      onclick: () => { c.ops = Object.keys(OPS).filter((o) => (o === op ? !on : c.ops.includes(o))); renderKind(); } });
  }));
  $("session-sum-max").value = String(c.sum_max || 20);
  $("session-carry").checked = c.carry !== false;
  $("session-carry-field").classList.toggle("hidden", c.sum_max <= 10);
}

/** Type d'activité : montre seulement les réglages utiles. */
export function renderKind() {
  const d = state.draft;
  $("session-kinds").replaceChildren(...Object.entries(KIND_GROUPS).map(([g, title]) => el("div", { className: "kind-group", role: "group", "aria-label": title },
    el("p", { className: "kind-group-title", "aria-hidden": "true", textContent: title }),
    el("div", { className: "kind-choices" }, ...Object.entries(KINDS).filter(([, v]) => v.group === g).map(([k, v]) => el("button", {
      type: "button", role: "radio", "aria-checked": String(d.kind === k), className: "kind-choice" + (d.kind === k ? " active" : ""),
      onclick: () => { d.kind = k; renderKind(); },
    }, el("span", { className: "kind-icon", textContent: v.icon }), el("span", { textContent: v.label })))))));
  const calc = d.kind === "calc";
  const mult = d.kind === "mult" || calc;
  const read = d.kind === "read", homo = d.kind === "homophones", phrases = d.kind === "order" || homo;
  $("session-order").classList.toggle("hidden", !phrases || homo);
  $("session-homophones").classList.toggle("hidden", !homo);
  if (homo) renderHomophones();
  else if (phrases) renderSentences();
  $("session-mult").classList.toggle("hidden", !mult);
  $("session-words-field").classList.toggle("hidden", mult || read || phrases);
  $("session-read").classList.toggle("hidden", !read);
  $("session-read-format").classList.toggle("hidden", !read);
  $("session-mode-field").classList.toggle("hidden", read);
  $("session-level-field").classList.toggle("hidden", mult || read || d.kind === "choose" || d.kind === "path");
  $("session-article-field").classList.toggle("hidden", mult || read || phrases || d.kind === "choose");
  if (read) renderRead();
  renderWriteTexts(d);
  $("session-path").classList.toggle("hidden", d.kind !== "path");
  if (d.kind === "path") renderSteps();
  renderSylField();
  $("session-model-field").classList.toggle("hidden", mult || read || phrases || d.kind === "write");
  $("session-tables").replaceChildren(...Array.from({ length: 10 }, (_, i) => i + 1).map((tb) => {
    const on = d.config.tables.includes(tb);
    return el("button", {
      type: "button", className: "table-choice" + (on ? " active" : ""), "aria-pressed": String(on), textContent: `× ${tb}`,
      onclick: () => { d.config.tables = on ? d.config.tables.filter((x) => x !== tb) : [...d.config.tables, tb].sort((a, b) => a - b); renderKind(); },
    });
  }));
  renderSums(d);
  $("session-count").value = String(d.config.count || 10);
  $("session-max").value = String(d.config.max || 10);
  // Façons de jouer : l'adulte peut en retirer (par exemple la construction, pour un enfant qui a compris).
  const ways = calc || d.config.hole ? ["choose", "type"] : MULT_STEPS;
  let ms = d.config.mult_steps.filter((m) => ways.includes(m));
  if (!ms.length) ms = d.config.mult_steps = ["choose"];
  $("session-mult-mode").replaceChildren(...ways.map((v, i) => {
    const [icon, title, help] = !calc && d.config.hole ? HOLE_STEP_INFO[v] : MULT_STEP_INFO[v];
    const on = ms.includes(v);
    return el("label", { className: "mode" },
      el("input", { type: "checkbox", value: v, checked: on, disabled: on && ms.length === 1,
        onchange: (e) => { d.config.mult_steps = ways.filter((m) => (m === v ? e.target.checked : ms.includes(m))); renderKind(); } }),
      el("span", { className: "mode-box" }, el("span", { className: "mode-icon", textContent: icon }), el("strong", { textContent: `${i + 1}. ${t(title)}` }), el("small", { textContent: t(help) })));
  }));
  $("session-mult-hint").textContent = ms.length > 1
    ? t("Chaque calcul passe par ces façons de jouer, l'une après l'autre. Ensuite, on passe au calcul suivant.")
    : t("Une seule façon de jouer pour tous les calculs.");
  const order = d.config.mult_order === "items" ? "items" : "groups";
  $("session-mult-order").replaceChildren(...[
    ["groups", "4 groupes de 3", "4 × 3, c'est 4 fois 3 : 4 paniers de 3 pommes."],
    ["items", "3 groupes de 4", "4 × 3, c'est 3 fois 4 : 3 paniers de 4 pommes."],
  ].map(([v, title, help]) => el("label", { className: "mode" },
    el("input", { type: "radio", name: "session-mult-order", value: v, checked: order === v, onchange: () => { d.config.mult_order = v; } }),
    el("span", { className: "mode-box" }, el("strong", { textContent: t(title) }), el("small", { textContent: t(help) })))));
  $("session-mult-order-field").classList.toggle("hidden", calc || (!ms.includes("build") && !ms.includes("choose")));
  $("session-mult-help-field").classList.toggle("hidden", !ms.includes("choose"));
  const tb = d.config.tables[0] || 4, max = d.config.max || 10;
  $("session-max-hint").textContent = t("Avec {max}, on ne va pas plus loin que {tb} × {max}.", { max, tb });
  $("session-mult-help-text").textContent = calc
    ? t("💡 Avec aide : pour « Trouver le résultat », les nombres sont dessinés en barres de 10 et en points.")
    : d.config.hole ? t("💡 Avec aide : pour « Trouver le nombre », une image des groupes s'affiche à côté du calcul.")
    : t("💡 Avec aide : pour « Trouver le résultat », une image des groupes s'affiche à côté du calcul.");
  $("session-mult-help").checked = d.level === "help";
  updateCreateButton();
  renderOptionsSummary();
}

/** Choix des mots d'une session : recherche (auto-complétion), tags, création directe. */
export function renderWordPicker() {
  const d = state.draft;
  if (!d.lang) d.lang = childLang(d.child_id);
  const byId = new Map(draftWords().map((w) => [w.id, w]));
  d.word_ids = d.word_ids.filter((id) => byId.has(id));
  const chosen = new Set(d.word_ids);
  $("session-lang").replaceChildren(wordLangChoice(d.lang, async (lang) => {
    if (d.word_ids.length && !(await askConfirm(t("Une mission garde une seule langue. Changer de langue retire les mots déjà choisis ?"), { ok: t("Changer de langue") }))) return;
    Object.assign(d, { lang, word_ids: [], tags: [], q: "" });
    renderWordPicker();
  }));
  $("session-search").placeholder = t("🔍 Chercher ou créer un mot (ex. {example})", { example: wordExample(d.lang) });

  // Mots choisis, dans l'ordre.
  $("session-chosen-title").textContent = d.word_ids.length ? t("Mots de la mission ({n})", { n: d.word_ids.length }) : t("Aucun mot choisi pour l'instant");
  $("session-chosen").replaceChildren(...d.word_ids.map((id, i) => el("span", { className: "picked-word" },
    el("small", { textContent: i + 1 }), " ", displayText(byId.get(id).text).join(""),
    el("button", { type: "button", className: "tag-x", textContent: "×", "aria-label": t("Retirer {word}", { word: byId.get(id).text }),
      onclick: () => { d.word_ids = d.word_ids.filter((x) => x !== id); renderWordPicker(); } }))));
  $("session-clear").classList.toggle("hidden", d.word_ids.length < 2);
  // Mots sans voix enregistrée : la voix de l'appareil sera utilisée (moins naturelle).
  const novoice = d.word_ids.map((id) => byId.get(id)).filter((w) => !w.has_audio);
  $("session-novoice").classList.toggle("hidden", !novoice.length || !recorder.supported);
  $("session-novoice-text").textContent = novoice.length === d.word_ids.length
    ? (novoice.length > 1 ? t("🔈 Aucun de ces mots n'a ta voix : la voix de l'appareil sera utilisée.") : t("🔈 Ce mot n'a pas ta voix : la voix de l'appareil sera utilisée."))
    : t("🔈 {words} sans ta voix : la voix de l'appareil sera utilisée.", { words: plural(novoice.length, "mot") });

  if (document.activeElement !== $("session-search")) $("session-search").value = d.q;
  $("session-tags").replaceChildren(tagBar(draftWords(), d.tags, (tags) => { d.tags = tags; renderWordPicker(); }, "session"));

  const q = cleanQuery(d.q);
  const searching = !!(q || d.tags.length);
  const matches = searching ? filterWords(draftWords(), q, d.tags).filter((w) => !chosen.has(w.id)) : [];
  const exact = q && draftWords().find((w) => wordKey(w.text) === wordKey(q));
  const results = [];
  const list = splitWords(q);
  if (list && list.length) {
    results.push(el("button", { type: "button", className: "suggestion create", textContent: tn(list.length, "＋ Ajouter {n} mot", "＋ Ajouter {n} mots"), onclick: () => enterWords(list) }));
  } else if (q && !exact && Array.from(q).some(isLetter)) {
    results.push(el("button", { type: "button", className: "suggestion create", onclick: () => createAndPick(q) },
      el("span", { textContent: t("＋ Créer ") }), el("strong", { textContent: t("« {q} »", { q }) }),
      d.tags.length ? el("small", { textContent: ` (🏷 ${d.tags.join(", ")})` }) : null));
  }
  results.push(...matches.slice(0, 40).map((w) => el("button", {
    type: "button", className: "suggestion", onclick: () => { d.word_ids.push(w.id); renderWordPicker(); },
  }, el("span", { textContent: "＋" }), " ", displayText(w.text).join(""), w.has_audio ? el("span", { textContent: " 🎙" }) : null)));
  $("session-results").replaceChildren(...results);
  $("session-results-hint").textContent = !searching
    ? t("Tape un mot, touche une famille, ou colle une liste (un mot par ligne, ou avec des virgules).")
    : matches.length > 40 ? t("40 mots affichés sur {n}.", { n: matches.length }) : matches.length || results.length ? "" : t("Aucun mot trouvé.");
  const addAll = $("session-add-all");
  addAll.classList.toggle("hidden", matches.length < 2);
  addAll.textContent = t("＋ Ajouter les {n} mots trouvés", { n: matches.length });
  updateCreateButton();
}

/** La case de recherche est vidée après un mot entré au clavier, pour taper le suivant. */
function clearSearch() {
  state.draft.q = "";
  $("session-search").value = "";
}

/** Entrée : le mot tapé, pris dans la liste ou créé. Une liste avec des virgules est ajoutée en entier. */
export async function enterWord() {
  const d = state.draft;
  const typed = $("session-search").value;
  const list = splitWords(typed);
  if (list) return list.length ? enterWords(list) : undefined;
  const q = cleanItem(typed);
  if (!Array.from(q).some(isLetter)) return;
  const w = findWord(draftWords(), q);
  if (!w) return createAndPick(q);
  if (d.word_ids.includes(w.id)) toast(t("« {word} » est déjà dans la mission", { word: w.text }));
  else d.word_ids.push(w.id);
  clearSearch();
  renderWordPicker();
}

/** Une liste collée : tous ses mots vont dans la mission. */
export async function enterWords(list) {
  const d = state.draft;
  const words = draftWords();
  const known = new Set(d.word_ids);
  const extra = list.filter((text) => !known.has(findWord(words, text)?.id)).length;
  const room = MAX_LIST - known.size;
  const got = await wordsFromList(list, (text) => findWord(words, text), { lang: d.lang, tags: d.tags, max: extra > room ? 0 : MAX_LIST });
  if (!got || state.draft !== d) return;
  const added = got.words.filter((w) => !d.word_ids.includes(w.id));
  d.word_ids.push(...added.map((w) => w.id));
  d.q = got.missed.join(", ");
  $("session-search").value = d.q;
  if (!got.missed.length) toast(tn(added.length, "{n} mot ajouté à la mission", "{n} mots ajoutés à la mission"), "good");
  renderWordPicker();
  renderWordBank();
  $("session-search").focus();
}

async function createAndPick(text) {
  const d = state.draft;
  clearSearch(); // tout de suite : le mot suivant se tape pendant que celui-ci s'enregistre
  let w;
  try { w = await run(() => api.post("/api/words", { text, tags: d.tags, lang: d.lang })); } catch (_) {
    if (state.draft === d && !$("session-search").value) { d.q = text; $("session-search").value = text; renderWordPicker(); }
    return;
  }
  const before = state.words.find((x) => x.id !== w.id && sameWord(x, w));
  if (before) d.word_ids = d.word_ids.filter((id) => id !== before.id); // mot de départ : il vient de changer d'identifiant
  upsertWord(w);
  if (!d.word_ids.includes(w.id)) d.word_ids.push(w.id);
  toast(w.created ? t("« {word} » ajouté à tes mots 👍", { word: w.text }) : t("« {word} » ajouté à la mission", { word: w.text }));
  renderWordPicker();
  renderWordBank();
  $("session-search").focus();
}
