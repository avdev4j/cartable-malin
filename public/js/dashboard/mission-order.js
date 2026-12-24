/* "Put the sentence in order" mission: the guide's sentences, one per line, and the pieces the child will see. */
import { t } from "../i18n.js";
import { MAX_PARTS, MAX_SENTENCES, sentenceIssue, sentenceLines, sentenceParts, splitText } from "../sentence.js";
import { $, el } from "../util.js";
import { updateCreateButton } from "./mission-form.js";
import { plural, state, wordLangChoice } from "./state.js";

export const sentencesReady = (d) => { const list = sentenceLines(d.sentences); return list.length > 0 && list.length <= MAX_SENTENCES && !list.some(sentenceIssue); };

export function renderSentences() {
  const d = state.draft;
  $("session-order-lang").replaceChildren(wordLangChoice(d.lang, (lang) => { d.lang = lang; renderSentences(); }));
  $("session-order-lang").firstChild.setAttribute("aria-label", t("Langue des phrases"));
  $("session-order-lang").querySelector(".lang-choice-label").textContent = t("🌍 Phrases en");
  if ($("session-order-text").value !== d.sentences) $("session-order-text").value = d.sentences || "";
  renderSentencePreview();
}

/** Under the field: each sentence cut as the child will see it, and what needs fixing. */
function renderSentencePreview() {
  const list = sentenceLines(state.draft.sentences);
  $("session-order-count").textContent = list.length > MAX_SENTENCES ? t("⚠️ 20 phrases au plus : il y en a {n}.", { n: list.length }) : list.length ? plural(list.length, "phrase") : "";
  $("session-order-count").classList.toggle("warn", list.length > MAX_SENTENCES);
  $("session-order-preview").replaceChildren(...list.slice(0, MAX_SENTENCES).map((s) => {
    const issue = sentenceIssue(s);
    return el("li", {}, ...sentenceParts(s).slice(0, MAX_PARTS + 1).map((p) => el("span", { className: "order-part", textContent: p })),
      issue ? el("span", { className: "row-meta warn", textContent: issue === "short" ? t("⚠️ Trop courte : 3 mots au moins.") : t("⚠️ Trop longue : 12 mots et 160 caractères au plus.") }) : null);
  }));
}

export function initSentences() {
  const box = $("session-order-text");
  box.addEventListener("input", () => { state.draft.sentences = box.value; renderSentencePreview(); updateCreateButton(); });
  // A text pasted as one block is split: one sentence per line. If it already has lines, we leave it alone.
  box.addEventListener("paste", (e) => {
    const text = e.clipboardData ? e.clipboardData.getData("text/plain").trim() : "";
    const cut = splitText(text);
    if (!text || text.includes("\n") || !cut.includes("\n")) return;
    e.preventDefault();
    box.setRangeText(cut, box.selectionStart, box.selectionEnd, "end");
    box.dispatchEvent(new Event("input"));
  });
}
