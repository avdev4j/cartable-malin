/* Mission « choisir le mot » : les groupes d'homophones, le nombre de phrases, et toutes les phrases à relire. */
import { HOMO_COUNTS, homoName, homoQuestions, homoSets, homoTotal } from "../homophones.js";
import { t, tn } from "../i18n.js";
import { $, el } from "../util.js";
import { renderOptionsSummary, updateCreateButton } from "./mission-form.js";
import { state, wordLangChoice } from "./state.js";

/** Groupes choisis, dans la langue de la mission. */
const chosen = (d) => homoSets(d.lang).filter((s) => d.homo.sets.includes(s.id));
export const homophonesReady = (d) => chosen(d).length > 0;
/** « a / à, et / est · 10 phrases » */
export const homoText = (sets, lang, count) => homoSets(lang).filter((s) => sets.includes(s.id)).map(homoName).join(", ") + " · " + tn(homoTotal(sets, count), "{n} phrase", "{n} phrases");

export function renderHomophones() {
  const d = state.draft, c = d.homo;
  const sets = homoSets(d.lang);
  // Première ouverture, ou langue changée : le premier groupe est choisi.
  if (!chosen(d).length && (!c.touched || c.touched !== d.lang)) c.sets = [sets[0].id];
  else c.sets = chosen(d).map((s) => s.id);
  $("session-homo-lang").replaceChildren(wordLangChoice(d.lang, (lang) => { d.lang = lang; renderHomophones(); }));
  $("session-homo-lang").firstChild.setAttribute("aria-label", t("Langue des phrases"));
  $("session-homo-lang").querySelector(".lang-choice-label").textContent = t("🌍 Phrases en");
  $("session-homo-sets").replaceChildren(...sets.map((s) => {
    const on = c.sets.includes(s.id);
    return el("button", { type: "button", lang: d.lang, className: "table-choice wide" + (on ? " active" : ""), "aria-pressed": String(on), textContent: homoName(s),
      onclick: () => { c.touched = d.lang; c.sets = sets.map((x) => x.id).filter((id) => (id === s.id ? !on : c.sets.includes(id))); renderHomophones(); $("session-homo-sets").children[sets.indexOf(s)].focus(); } });
  }));
  const count = $("session-homo-count");
  if (!HOMO_COUNTS.includes(c.count)) c.count = 10;
  count.replaceChildren(...HOMO_COUNTS.map((n) => el("option", { value: String(n), textContent: tn(n, "{n} phrase", "{n} phrases") })));
  count.value = String(c.count);
  const total = homoTotal(c.sets, c.count);
  $("session-homo-hint").textContent = c.sets.length && total < c.count ? tn(total, "Avec ce choix, la mission a {n} phrase. Ajoute un groupe pour en avoir plus.", "Avec ce choix, la mission a {n} phrases. Ajoute un groupe pour en avoir plus.") : "";
  $("session-homo-list").replaceChildren(...chosen(d).map((s) => el("div", { lang: d.lang },
    el("p", { className: "hint", textContent: homoQuestions(s)[0].tip }),
    el("ul", {}, ...homoQuestions(s).map((q) => el("li", {}, q.before, el("strong", { textContent: q.answer }), q.after))))));
  $("session-homo-all").classList.toggle("hidden", !c.sets.length);
  updateCreateButton();
  renderOptionsSummary();
}

export function initHomophones() {
  $("session-homo-count").addEventListener("change", (e) => { state.draft.homo.count = Number(e.target.value); renderHomophones(); });
}
