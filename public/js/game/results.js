/* Summary of a set, steps of a path, end of a mission and how the child felt. */
import { confetti, sfx } from "../audio.js";
import { startPlay } from "../game.js";
import { t } from "../i18n.js";
import { sayText } from "../say.js";
import { $, displayText, el, FEELINGS, show, stickerFor, toast } from "../util.js";
import { cheer } from "./feedback.js";
import { wordRow } from "./letters.js";
import { clearPause } from "./pause.js";
import { calm, isSentence, KIND_ICONS, listName, play, run, sendPlay, setRound, setRun, STEP_NAMES } from "./state.js";
import { sylAnswerRow } from "./syllables.js";

// ---------------------------------------------------------------------------
// Summary of a group of words
// ---------------------------------------------------------------------------
export function showListResults() {
  setRound(null);
  if (run.firstRun) clearPause();
  $("progress-fill").style.width = "100%";
  const total = run.results.length;
  const good = run.results.filter((r) => r.success).length;
  const ratio = total ? good / total : 0;

  if (run.firstRun) {
    sendPlay("results", {
      list_id: run.list.id,
      list_name: run.list.name,
      play_id: play.playId,
      step: play.path ? play.path.step : undefined,
      // Today's mission: it changes from one day to the next. Played without internet, the server will know which step it was.
      daily_path: play.id === "daily" && play.path ? { total: play.path.total, kind: play.kind } : undefined,
      words: run.results.map((r) => ({
        word_id: r.word.id, success: r.success, attempts: r.attempts || 1, hints: r.hints || 0, answer: r.firstAnswer,
        skipped: !!r.skipped, text: play.kind === "order" ? r.word.text : undefined,
      })),
    }).then((res) => {
      // First game of the day: a new sticker for the album.
      if (res && res.sticker && res.sticker.new && play && play.child) {
        const box = $("sticker-new");
        box.replaceChildren(el("span", { className: "sticker-big", textContent: stickerFor(res.sticker.days - 1) }),
          el("span", { textContent: " " + t("Nouvel autocollant pour ton album !") }));
        box.classList.remove("hidden");
      }
    }).catch((err) => { if (err.status === 429) toast(err.message); }); // game played from the guide's area, daily limit reached
  }

  $("sticker-new").classList.add("hidden");
  $("result-group").textContent = listName(run.list);
  // No score: an encouraging message, and the list of words to go over together.
  $("result-title").textContent = ratio === 1 ? t("Tout est juste !") : cheer();
  $("result-mascot").textContent = ["🦉", "🏆", "🌈", "🚀", "💪", "🎉"][Math.floor(Math.random() * 6)];
  $("result-score").textContent = t(ratio === 1
    ? { spell: "Tu as reconstruit tous les mots. 🌟", missing: "Tu as trouvé toutes les lettres. 🌟", choose: "Tu as trouvé tous les bons mots. 🌟", syllables: "Tu as assemblé tous les mots. 🌟", write: "Tu as bien écrit tous les mots. 🌟", order: "Toutes tes phrases sont dans l'ordre. 🌟", homophones: "Tu as choisi tous les bons mots. 🌟", mult: "Tous tes calculs sont justes. 🌟" }[play.kind]
    : "Tu as bien travaillé.");
  // The answers stay folded: the screen fits on a phone, and the child opens them if they want to.
  $("result-more").open = false;
  $("result-more-title").textContent = play.kind === "mult" ? t("👀 Regarder les calculs") : isSentence() ? t("👀 Regarder les phrases") : t("👀 Regarder les mots");
  const list = $("result-list");
  list.innerHTML = "";
  run.results.forEach((r) => {
    const li = document.createElement("li");
    li.className = "result-item " + (r.success ? "ok" : "ko");
    const icon = document.createElement("span");
    icon.className = "result-icon";
    icon.textContent = r.success ? "✅" : r.skipped ? "⏭" : "🔁";
    li.appendChild(icon);
    const chars = displayText(r.word.text);
    if (r.word.prompt || play.kind === "choose" || isSentence() || (play.kind === "write" && r.chosen && !r.success)) {
      // Tables and right word out of 3: the question, the right answer and, if needed, the answer given.
      const good = r.word.prompt ? r.word.solved : chars.join("");
      li.appendChild(el("div", { className: "result-choice" },
        el("span", { className: "result-choice-good", textContent: good }),
        r.chosen && !r.success ? el("span", { className: "result-label" }, t("Ta réponse : "), el("span", { className: "err-got", textContent: r.word.prompt || isSentence() ? r.chosen : displayText(r.chosen).join("") })) : null,
        r.skipped ? el("span", { className: "result-label", textContent: t("Passé") }) : null));
      list.appendChild(li);
      return;
    }
    if (r.skipped) {
      li.appendChild(wordRow(chars, r.word, null, null, t("Mot passé")));
    } else if (play.mode === "continuous" && !r.success && r.sylAnswer) {
      li.appendChild(sylAnswerRow(r.sylAnswer));
      li.appendChild(wordRow(chars, r.word, null, null, t("La bonne réponse")));
    } else if (play.mode === "continuous" && !r.success) {
      li.appendChild(wordRow(chars, r.word, r.answer, r.ok, t("Ta réponse")));
      li.appendChild(wordRow(chars, r.word, null, null, t("La bonne réponse")));
    } else {
      li.appendChild(wordRow(chars, r.word, null, null, null));
    }
    list.appendChild(li);
  });

  const nextSeries = play.lists.slice(play.listIndex + 1).some((l) => l.words.length);
  $("fix-btn").classList.toggle("hidden", good === total);
  $("fix-btn").textContent = play.kind === "mult" ? t("✏️ Refaire les calculs difficiles") : isSentence() ? t("✏️ Refaire les phrases difficiles") : t("✏️ Refaire les mots difficiles");
  $("next-btn").textContent = nextSeries ? t("➡ Série suivante") : t("🏁 Terminer");
  show("screen-results");
  sfx.end();
  if (!calm()) confetti(50);
  if (play.settings.read_aloud) setTimeout(() => sayText(`${$("result-title").textContent} ${$("result-score").textContent}`), 400);
}

/** Steps of a path: ① ✔, the current step highlighted, the next ones to come. No score, just where the child is. */
export function renderPathDots(box, path, currentDone) {
  box.classList.toggle("hidden", !path);
  if (!path) return box.replaceChildren();
  box.replaceChildren(...path.steps.map((st, i) => {
    const n = i + 1;
    const done = n < path.step || (n === path.step && currentDone);
    const now = n === path.step && !currentDone;
    const kind = KIND_ICONS[st.kind] || "🔤";
    return el("li", { className: "path-dot" + (done ? " done" : "") + (now ? " now" : ""), "aria-current": now ? "step" : null,
      "aria-label": t("Étape {n}", { n }) + (done ? t(", finie") : now ? t(", en cours") : "") },
    el("span", { "aria-hidden": "true", textContent: done ? "✔" : kind }));
  }));
}

/** End of a path's step (not the last one): carry on, or take a break. */
function showStepDone() {
  setRun(null);
  setRound(null);
  const path = play.path;
  noteDone();
  const next = path.steps[path.step];
  $("end-avatar").textContent = play.child ? play.child.avatar : "🏆";
  $("end-title").textContent = t("Étape {n} finie !", { n: path.step });
  $("end-sub").textContent = play.child ? t("Bravo {name} !", { name: play.child.name }) + " 🌟" : t("Bravo !") + " 🌟";
  $("path-next-text").textContent = t("La suite : {step}", { step: `${KIND_ICONS[next.kind] || ""} ${t(STEP_NAMES[next.kind] || "")}` });
  renderPathDots($("path-next-dots"), path, true);
  $("path-next").classList.remove("hidden");
  $("eval-box").classList.add("hidden");
  $("eval-thanks").classList.add("hidden");
  $("end-back-btn").classList.add("hidden");
  show("screen-end");
  sfx.end();
  if (!calm()) confetti(30);
  if (play.settings.read_aloud) setTimeout(() => sayText(`${$("end-title").textContent} ${$("path-next-text").textContent}`), 400);
  $("path-continue").focus({ preventScroll: true });
}

export async function continuePath() {
  if (!play || !play.path || !play.loadStep) return;
  const btn = $("path-continue");
  btn.disabled = true;
  const { onExit, apiBase, saveSettings, loadStep, playId, send, onProgress } = play;
  try {
    const data = await loadStep(play.path.step + 1);
    $("path-next").classList.add("hidden");
    startPlay(data, { onExit, apiBase, saveSettings, loadStep, playId, send, onProgress });
  } catch (_) { /* offline: the child can try again or take a break */ }
  btn.disabled = false;
}

export function showEnd() {
  if (play.path && play.path.step < play.path.total && play.loadStep) return showStepDone();
  setRun(null);
  setRound(null);
  noteDone();
  $("path-next").classList.add("hidden");
  $("end-avatar").textContent = play.child ? play.child.avatar : "🏆";
  $("end-title").textContent = play.child ? t("Bravo {name} !", { name: play.child.name }) : t("Bravo !");
  $("end-sub").textContent = play.path ? t("Parcours fini, tu as fait toutes les étapes ! 🌟") : t(END_SUB);
  // The recorded "end of mission" phrase no longer matches the text of a path.
  $("end-sub").parentElement.querySelector(".btn-say").dataset.key = play.path ? "" : "end";
  $("eval-box").classList.remove("hidden");
  $("eval-thanks").classList.add("hidden");
  $("end-back-btn").classList.add("hidden");
  $("eval-choices").replaceChildren(...FEELINGS.map((f) => el("button", {
    type: "button", className: "eval-choice", "aria-label": f.say,
    onclick: (e) => chooseFeeling(f, e.currentTarget),
  }, el("span", { textContent: f.emoji, "aria-hidden": "true" }))));
  show("screen-end");
  sfx.end();
  if (!calm()) confetti(40);
  if (play.settings.read_aloud) setTimeout(() => sayText(`${$("end-title").textContent} ${$("end-sub").textContent} ${$("eval-q").textContent}`, play.path ? undefined : "end"), 400);
}

/** Step or mission finished: the offline home screen knows it. */
function noteDone() {
  if (!play.onProgress) return;
  const p = play.path;
  play.onProgress(p ? { step: p.step, total: p.total, playId: play.playId } : {}).catch(() => {});
}

const END_SUB = "Mission terminée, tu as tout fait ! 🌟";

/** Self-assessment: the child says how the session felt. */
function chooseFeeling(f, btn) {
  if (!play) return;
  document.querySelectorAll(".eval-choice").forEach((b) => b.classList.toggle("active", b === btn));
  document.querySelectorAll(".eval-choice").forEach((b) => (b.disabled = true));
  sendPlay("eval", { level: f.level, play_id: play.playId }).catch(() => {});
  if (play.settings.read_aloud) sayText(f.say, "feel_" + f.level);
  sfx.good();
  setTimeout(() => {
    $("eval-box").classList.add("hidden");
    $("eval-thanks").textContent = `${f.emoji} ${t("Merci !")} 💜`;
    $("eval-thanks").classList.remove("hidden");
    $("end-back-btn").classList.remove("hidden");
    $("end-back-btn").focus({ preventScroll: true });
  }, 500);
}
