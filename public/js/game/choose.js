/* Activité « le bon mot parmi 3 » (et le résultat d'un calcul parmi 3, ou l'homophone qui manque dans une phrase). */
import { sfx, speech } from "../audio.js";
import { t } from "../i18n.js";
import { $, displayText, el, shuffle, wordDistractors } from "../util.js";
import { celebrate, cheer, readFeedback, sayFirst, setFeedback } from "./feedback.js";
import { choiceLetters } from "./letters.js";
import { showModel } from "./model.js";
import { multDone } from "./mult.js";
import { nextWord, renderProgress } from "./round.js";
import { calm, choiceWrong, listName, play, round, run, setRound, wordLang } from "./state.js";

// --- Bon mot parmi 3, tables de multiplication -------------------------------
export function startChoiceRound(word) {
  // Le bon mot parmi 3 : « Avec aide » n'en propose que 2, « Avancé » en propose 4 (étape de parcours).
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
  // Les homophones se disent pareil : entendre la phrase ne donne pas la réponse.
  if (gap() && play.level === "help") showTip();
  if (model) showModel();
  else setTimeout(sayFirst, 350);
}

const gap = () => play.kind === "homophones";
const rightOption = () => (gap() ? round.word.answer : round.word.text);
/** Ce que l'enfant a répondu, tel qu'on le garde : la phrase entière avec le mot choisi, sinon la réponse seule. */
const answerText = (o) => (gap() ? round.word.before + o.text + round.word.after : o.text);
/** Comment choisir entre ces mots : montré d'office avec aide, sinon après une erreur. */
export function showTip() {
  $("gap-tip").textContent = round.word.tip;
  $("gap-tip").lang = $("gap-tip").dataset.lang = wordLang(round.word);
  $("gap-tip").dataset.said = round.word.say;
  $("gap-tip-row").classList.remove("hidden");
}
/** La phrase, avec les aides de lecture de l'enfant, et un trou à la place du mot. Le mot juste y entre à la fin. */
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
    nextWord(gap() ? 2600 : 1600); // le temps de relire la phrase complète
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

/** Réponses proches : la table d'à côté, le nombre d'à côté, la dizaine oubliée. */
function multOptions(w) {
  if (w.hole) return near3(w.b, [w.b + 1, w.b - 1, w.b + 2, w.b - 2]);
  if (w.op !== "x") return near3(w.total, [w.total + 1, w.total - 1, w.total + 2, ...(w.total >= 10 ? [w.total - 10] : []), ...(w.total > 5 ? [w.total + 10] : []), w.op === "-" ? w.a + w.b : Math.abs(w.a - w.b)]);
  const right = w.a * w.b;
  return near3(right, [w.a * (w.b + 1), w.a * (w.b - 1), (w.a + 1) * w.b, (w.a - 1) * w.b, right + 1, right - 1, right + 10, right - 10]);
}
const near3 = (right, near) => [right, ...shuffle([...new Set(near)].filter((n) => n > 0 && n !== right)).slice(0, 2)].map(String);
