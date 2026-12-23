/* QG du guide (parent, orthophoniste, enseignant…) : missions, mots tagués, enfants, statistiques. */
import { api } from "./api.js";
import { openChildWizard, renderChildren } from "./dashboard/children.js";
import {
  contentReady, enterWord, enterWords, formatsFor, missionPages, newDraft, renderDue, renderKind, renderOptionsSummary, renderSessionForm, renderSessionNext, renderSteps, renderSylField,
  renderWordPicker, stepPage, updateCreateButton,
} from "./dashboard/mission-form.js";
import { forgetDraft, keepDraft, saveNow } from "./dashboard/draft-store.js";
import { initHomophones } from "./dashboard/mission-homophones.js";
import { initSentences } from "./dashboard/mission-order.js";
import { renderRead, renderReadCount, scanPage, recordDraft } from "./dashboard/mission-read.js";
import { renderSessions } from "./dashboard/sessions.js";
import { bankLang, bankWords, draftWords, filterWords, run, state, tagKey } from "./dashboard/state.js";
import { cleanItem, findExact, onPasteList, splitWords, wordsFromList } from "./dashboard/word-entry.js";
import { renderTags, renderWordBank, upsertWord } from "./dashboard/words.js";
import { locale, t, tn } from "./i18n.js";
import { recordWords } from "./recordall.js";
import { sentenceLines } from "./sentence.js";
import { $, askConfirm, isLetter, show, toast } from "./util.js";

const TABS = ["sessions", "words", "tags", "children", "account", "admin", "news"];

// ---------------------------------------------------------------------------
// Tableau de bord
// ---------------------------------------------------------------------------
export async function showDashboard(tab) {
  // Les tags sont rangés dans l'onglet Mots : #/tags y mène, la partie tags ouverte.
  if (tab === "tags") { tab = "words"; state.tagsOpen = true; }
  if (TABS.includes(tab)) state.tab = tab;
  show("screen-dashboard");
  renderTabs();
  try {
    const [children, sessions, words] = await Promise.all([
      api.get("/api/children"), api.get("/api/sessions"), api.get("/api/words"),
    ]);
    Object.assign(state, { children, sessions, words });
  } catch (err) {
    if (err.status !== 401) toast(err.message, "bad");
    return;
  }
  renderPanels();
}

function renderTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    const on = tab.dataset.tab === state.tab;
    tab.classList.toggle("active", on);
    if (on) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
  });
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("hidden", p.id !== "panel-" + state.tab));
}

export function renderPanels() {
  renderChildren();
  renderSessions();
  renderTags();
  renderWordBank();
}

export function initDashboard() {
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => (location.hash = "#/" + tab.dataset.tab)));

  $("new-child-btn").addEventListener("click", openChildWizard);

  // Banque de mots
  $("bank-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("bank-input");
    const text = cleanItem(input.value);
    const list = splitWords(input.value);
    if (list) { if (list.length) addToBank(list); return; }
    if (!text || !Array.from(text).some(isLetter)) return;
    const w = await run(() => api.post("/api/words", { text, tags: state.bank.tags, lang: bankLang() }));
    if (!upsertWord(w)) toast(t("Le mot « {word} » existe déjà", { word: w.text }));
    input.value = "";
    state.bank.q = w.text;
    $("bank-filter").value = w.text;
    renderWordBank();
  });
  const addToBank = async (list) => {
    const known = bankWords();
    const got = await wordsFromList(list, (text) => findExact(known, text), { lang: bankLang(), tags: state.bank.tags });
    if (!got) return;
    $("bank-input").value = got.missed.join(", ");
    state.bank.q = "";
    $("bank-filter").value = "";
    renderWordBank();
    if (!got.missed.length) toast(tn(got.words.length, "{n} mot dans ta liste", "{n} mots dans ta liste"), "good");
  };
  onPasteList($("bank-input"), addToBank);
  $("bank-filter").addEventListener("input", (e) => { state.bank.q = e.target.value; state.bank.shown = 40; renderWordBank(); });
  $("bank-more").addEventListener("click", () => { state.bank.shown += 40; renderWordBank(); });
  $("bank-bulk").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tag = $("bank-bulk-tag").value.trim();
    if (!tag) return;
    const list = filterWords(bankWords(), state.bank.q, state.bank.tags);
    try { await run(() => api.post("/api/words/tags", { ids: list.map((w) => w.id), add: tag })); } catch (_) { return; }
    list.forEach((w) => { if (!(w.tags || []).some((x) => tagKey(x) === tagKey(tag))) w.tags = [...(w.tags || []), tag]; });
    $("bank-bulk-tag").value = "";
    toast(tn(list.length, "{n} mot rangé dans la famille « {tag} »", "{n} mots rangés dans la famille « {tag} »", { tag }), "good");
    renderWordBank();
  });

  // Sessions
  $("new-session-btn").addEventListener("click", () => {
    saveNow();
    state.draft = state.draft && !state.draft.id ? null : newDraft();
    state.next = null;
    renderSessionNext();
    renderSessionForm();
  });
  $("session-back").addEventListener("click", () => stepPage(-1));
  $("session-forward").addEventListener("click", () => stepPage(1));
  $("session-name").addEventListener("input", (e) => { state.draft.name = e.target.value; });
  $("session-due").addEventListener("input", (e) => { state.draft.due_on = e.target.value; renderDue(); renderOptionsSummary(); });
  $("session-due-clear").addEventListener("click", () => { state.draft.due_on = ""; $("session-due").value = ""; renderDue(); renderOptionsSummary(); $("session-due").focus(); });
  document.querySelectorAll('input[name="session-mode"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.mode = r.value; renderOptionsSummary(); }));
  document.querySelectorAll('input[name="session-level"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.level = r.value; renderOptionsSummary(); }));
  $("session-article").addEventListener("change", (e) => { state.draft.article = e.target.checked; renderOptionsSummary(); });
  $("session-group").addEventListener("change", (e) => { state.draft.group = e.target.checked; });
  $("session-model").addEventListener("change", (e) => {
    state.draft.config.show_model = e.target.checked;
    $("session-model-time-field").classList.toggle("hidden", !e.target.checked);
    renderOptionsSummary();
  });
  $("session-syl-max").addEventListener("change", (e) => { state.draft.config.syl_max = Number(e.target.value); renderSylField(); renderOptionsSummary(); });
  $("session-model-time").addEventListener("change", (e) => { state.draft.config.model_time = Number(e.target.value); renderOptionsSummary(); });
  $("session-count").addEventListener("change", (e) => { state.draft.config.count = Number(e.target.value); });
  $("session-max").addEventListener("change", (e) => { state.draft.config.max = Number(e.target.value); renderKind(); });
  $("session-sum-max").addEventListener("change", (e) => { state.draft.config.sum_max = Number(e.target.value); renderKind(); });
  $("session-carry").addEventListener("change", (e) => { state.draft.config.carry = e.target.checked; renderOptionsSummary(); });
  $("session-mult-help").addEventListener("change", (e) => { state.draft.level = e.target.checked ? "help" : "normal"; renderOptionsSummary(); });
  $("session-cancel").addEventListener("click", () => {
    saveNow();
    state.draft = null;
    renderSessionForm();
    const box = $("session-drafts");
    if (!box.classList.contains("hidden")) { box.scrollIntoView({ block: "nearest" }); box.querySelector("button").focus({ preventScroll: true }); }
  });
  for (const type of ["input", "change", "click"]) $("session-form").addEventListener(type, () => keepDraft());
  initSentences();
  initHomophones();
  $("session-read-text").addEventListener("input", (e) => { state.draft.config.text = e.target.value; renderReadCount(); updateCreateButton(); });
  $("session-read-record").addEventListener("click", recordDraft);
  $("session-read-scan").addEventListener("click", () => $("session-read-photo").click());
  $("session-read-photo").addEventListener("change", (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) scanPage(f); });
  $("session-read-clear").addEventListener("click", async () => {
    if (!(await askConfirm(t("Effacer tout le texte ?"), { ok: t("Effacer"), danger: true }))) return;
    state.draft.config.text = "";
    renderRead();
    updateCreateButton();
  });
  $("session-step-add").addEventListener("click", () => {
    const steps = state.draft.config.steps;
    if (steps.length < 4) steps.push({ kind: "spell", level: "advanced" });
    renderSteps();
    renderOptionsSummary();
  });
  $("session-search").addEventListener("input", (e) => { state.draft.q = e.target.value; renderWordPicker(); });
  $("session-search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    enterWord();
  });
  onPasteList($("session-search"), enterWords);
  $("session-add-all").addEventListener("click", () => {
    const d = state.draft;
    const chosen = new Set(d.word_ids);
    filterWords(draftWords(), d.q, d.tags).forEach((w) => { if (!chosen.has(w.id)) d.word_ids.push(w.id); });
    renderWordPicker();
  });
  $("sessions-q").addEventListener("input", (e) => { state.sessView.q = e.target.value; state.sessView.shown = {}; renderSessions(); });
  $("session-clear").addEventListener("click", () => { state.draft.word_ids = []; renderWordPicker(); });
  $("session-novoice-btn").addEventListener("click", () => {
    const byId = new Map(state.words.map((w) => [w.id, w]));
    recordWords(state.draft.word_ids.map((id) => byId.get(id)).filter((w) => w && !w.has_audio), () => { renderWordPicker(); renderWordBank(); });
  });
  $("bank-record").addEventListener("click", () => {
    const list = filterWords(bankWords(), state.bank.q, state.bank.tags).filter((w) => !w.has_audio);
    recordWords(list, (n) => { renderWordBank(); if (n) toast(tn(n, "{n} mot enregistré 🎙", "{n} mots enregistrés 🎙"), "good"); });
  });
  $("session-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = state.draft;
    const pages = missionPages();
    if (!d.id && d.page !== pages[pages.length - 1]) { if (!$("session-forward").disabled) stepPage(1); return; }
    if (!contentReady(d)) return;
    if ($("session-due").validity.badInput) { // date commencée : le champ renvoie du vide, elle serait perdue sans le dire
      toast(t("La date « à faire pour » n'est pas complète."), "bad");
      d.page = pages[pages.length - 1];
      renderSessionForm();
      $("session-due").focus();
      return;
    }
    const payload = { child_id: d.child_id, mode: d.mode, level: d.level, article: d.article, word_ids: ["read", "order", "homophones"].includes(d.kind) ? [] : d.word_ids, name: d.name, due_on: d.due_on || null, kind: d.kind,
      config: d.kind === "read" ? { text: d.config.text, lang: d.lang, format: d.config.format } : d.kind === "order" ? { sentences: sentenceLines(d.sentences), lang: d.lang } : d.kind === "homophones" ? { sets: d.homo.sets, count: d.homo.count, lang: d.lang } : d.config };
    if (d.id) {
      await run(() => api.patch(`/api/sessions/${d.id}`, { ...payload, group: d.group }));
      toast(t("Mission modifiée"), "good");
    } else {
      // Sans nom, la mission prend la date du jour, dans la langue de l'adulte.
      if (!(payload.name || "").trim()) payload.name = t("Mission du {date}", { date: new Date().toLocaleDateString(locale()) });
      const s = await run(() => api.post("/api/sessions", { ...payload, child_ids: d.child_ids, formats: formatsFor(d) }));
      toast(t("Mission créée 🎉"), "good");
      state.next = { id: s.id, child_id: d.child_id, child_ids: d.child_ids };
    }
    forgetDraft(d, true);
    state.draft = null;
    showDashboard("sessions");
  });

  $("stats-back").addEventListener("click", () => (location.hash = "#/children"));
}
