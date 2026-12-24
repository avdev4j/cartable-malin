/* "The right word out of 3" activity (also a sum's result out of 3, or the missing homophone in a sentence). */
import { sfx, speech } from "../audio.js";
import { t } from "../i18n.js";
import { $, displayText, el, shuffle, wordDistractors } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { choiceLetters } from "./letters.js";
import { showModel } from "./model.js";
import { multDone } from "./mult.js";
import { nextWord, renderProgress } from "./round.js";
import { calm, choiceWrong, listName, play, round, run, setRound, wordLang } from "./state.js";

// --- Right word out of 3, times tables ---------------------------------------
export function startChoiceRound(word) {
  // The right word out of 3: "With help" offers only 2, "Advanced" offers 4 (step of a path).
  const options = gap() ? word.options : play.kind === "mult" ? multOptions(word) : [word.text, ...wordDistractors(word.text, choiceWrong(), wordLang(word))];
  setRound({ word, choice: true, options: (gap() ? (x) => x : shuffle)(options.map((text) => ({ text, wrong: false }))), attempts: 0, hints: 0, firstAnswer: null, done: false, chars: displayText(word.text), fixedUpTo: 0, slots: [] });
  renderProgress();
  $("list-name").textContent = listName(run.list);
  $("prompt").textContent = play.kind === "mult" ? word.asked : "";
  setFeedback("");
  $("skip-btn").disabled = false;
  $("next-word-btn").classList.add("hidden");
  $("clear-btn").classList.add("hidden");
  const model = play.kind === "choose" && play.show_model;
  $("model-again").classList.toggle("hidden", !model);
  renderChoices();
  // Homophones sound the same: hearing the sentence does not give the answer.
  if (gap() && play.level === "help") showTip();
  if (model) showModel();
  else setTimeout(sayFirst, 350);
}

const gap = () => play.kind === "homophones";
const rightOption = () => (gap() ? round.word.answer : round.word.text);
/** What the child answered, as we keep it: the whole sentence with the chosen word, otherwise the answer alone. */
const answerText = (o) => (gap() ? round.word.before + o.text + round.word.after : o.text);
/** How to choose between these words: shown from the start with help, otherwise after a mistake. */
export function showTip() {
  $("gap-tip").textContent = round.word.tip;
  $("gap-tip").lang = $("gap-tip").dataset.lang = wordLang(round.word);
  $("gap-tip").dataset.said = round.word.say;
  $("gap-tip-row").classList.remove("hidden");
}
/** The sentence, with the child's reading aids, and a gap in place of the word. The right word goes in at the end. */
function renderSentence() {
  const { before, after, answer } = round.word, lang = wordLang(round.word);
  const words = (text) => text.split(/(\s+)/).map((part) => (/\S/.test(part) ? el("span", { className: "gap-word" }, ...choiceLetters(part, lang, Array.from(part))) : part));
  const shown = round.done && play.mode !== "continuous";
  $("prompt").lang = lang;
  $("prompt").replaceChildren(...words(before),
    el("span", { className: "gap" + (shown ? " filled" : ""), role: shown ? null : "img", "aria-label": shown ? null : t("mot à trouver"), textContent: "" }, ...(shown ? choiceLetters(answer, lang, Array.from(answer)) : [])),
    ...words(after));
}

export function renderChoices() {
  const right = rightOption();
  $("choices").classList.toggle("side", gap() || play.kind === "mult");
  if (gap()) renderSentence();
  $("choices").replaceChildren(...round.options.map((o) => el("button", {
    type: "button",
    className: "choice-answer" + (play.kind === "mult" ? " number" : "") + (o.wrong ? " wrong" : "") + (round.done && o.text === right && !(gap() && play.mode === "continuous") ? " right" : ""),
    disabled: round.done || o.wrong,
    "aria-label": (o.wrong ? t("Faux : ") : "") + o.text,
    onclick: () => pickChoice(o),
  }, ...(play.kind === "mult" ? [o.text] : gap() ? choiceLetters(o.text, wordLang(round.word), Array.from(o.text)) : choiceLetters(o.text, wordLang(round.word))))));
}

function pickChoice(o) {
  if (!round || round.done || o.wrong) return;
  round.attempts++;
  if (round.firstAnswer == null) round.firstAnswer = answerText(o);
  const good = o.text === rightOption();
  if (play.mode === "continuous") {
    round.done = true;
    run.results.push({ word: round.word, success: good, attempts: 1, hints: 0, firstAnswer: round.firstAnswer, chosen: answerText(o) });
    sfx.drop();
    renderChoices();
    nextWord(400);
    return;
  }
  if (good) {
    round.done = true;
    run.results.push({ word: round.word, success: round.attempts === 1, attempts: round.attempts, hints: 0, firstAnswer: round.firstAnswer, chosen: round.firstAnswer });
    renderChoices();
    const c = cheer();
    setFeedback(c, "good");
    sfx.good();
    celebrate(24);
    if (play.kind === "mult") speech.say(multDone(round.word));
    else readFeedback(c, "bravo");
    nextWord(gap() ? 2600 : 1600); // time to read the whole sentence again
  } else {
    o.wrong = true;
    renderChoices();
    const msg = t("Pas tout à fait ! Essaie une autre réponse.");
    setFeedback(msg, "bad");
    if (!calm()) sfx.bad();
    if (gap()) showTip();
    readFeedback(msg, "try_other");
  }
}

/** Close answers: the table next door, the number next door, the forgotten ten. */
function multOptions(w) {
  if (w.hole) return near3(w.b, [w.b + 1, w.b - 1, w.b + 2, w.b - 2]);
  if (w.op !== "x") return near3(w.total, [w.total + 1, w.total - 1, w.total + 2, ...(w.total >= 10 ? [w.total - 10] : []), ...(w.total > 5 ? [w.total + 10] : []), w.op === "-" ? w.a + w.b : Math.abs(w.a - w.b)]);
  const right = w.a * w.b;
  return near3(right, [w.a * (w.b + 1), w.a * (w.b - 1), (w.a + 1) * w.b, (w.a - 1) * w.b, right + 1, right - 1, right + 10, right - 10]);
}
const near3 = (right, near) => [right, ...shuffle([...new Set(near)].filter((n) => n > 0 && n !== right)).slice(0, 2)].map(String);
