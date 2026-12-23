/* Fiche de suivi d'un enfant : chiffres, historique, La Récré. */
import { APPS } from "../../apps/registry.js";
import { api } from "../api.js";
import { locale, t, tn } from "../i18n.js";
import { learningCards } from "../learning.js";
import { summaryOf } from "../summary.js";
import { appText } from "../recre.js";
import { $, askConfirm, displayText, el, FEELINGS, isLetter, keepFocus, serverLabel, show, toast } from "../util.js";
import { plural, run } from "./state.js";

// ---------------------------------------------------------------------------
// Statistiques d'un enfant
// ---------------------------------------------------------------------------
export async function showChildStats(id) {
  // Même fiche redessinée (jour avancé, remise à zéro) : on reste à la même hauteur, sans passer par « Chargement ».
  const again = openedFor === id && $("screen-stats").classList.contains("active") && $("summary-card") ? window.scrollY : null;
  if (again === null) {
    show("screen-stats");
    $("stats-body").replaceChildren(el("p", { className: "empty", textContent: t("Chargement…") }));
  }
  let st;
  try { st = await api.get(`/api/children/${id}/stats`); } catch (err) {
    if (err.status !== 401) { toast(err.message, "bad"); location.hash = "#/children"; }
    return;
  }
  $("stats-avatar").textContent = st.child.avatar;
  $("stats-title").textContent = st.child.name;
  const pct = (rate) => (rate == null ? "–" : Math.round(rate * 100) + " %");
  const nEvals = Object.values(st.evals).reduce((a, b) => a + b, 0);
  const feel = st.eval_avg == null ? null : FEELINGS[Math.min(4, Math.max(0, Math.round(st.eval_avg) - 1))];

  const tiles = el("div", { className: "stat-tiles" },
    statTile(t("Missions"), String(st.sessions_count), tn(st.sessions_played, "{n} jouée", "{n} jouées")),
    // Mots et calculs séparés, et les mots trouvés avec l'ampoule comptés à part.
    statTile(t("Mots réussis sans aide"), pct(st.success_rate), st.words_played
      ? tn(st.words_played, "sur {n} mot joué", "sur {n} mots joués") + (st.words_helped ? " · " + tn(st.words_helped, "{n} réussi avec aide", "{n} réussis avec aide") : "")
      : t("pas encore de mot joué")),
    ...(st.mults_played ? [statTile(t("Calculs réussis"), pct(st.mults_success_rate), tn(st.mults_played, "sur {n} calcul joué", "sur {n} calculs joués"))] : []),
    ...(st.phrases_played ? [statTile(t("Phrases réussies sans aide"), pct(st.phrases_success_rate), tn(st.phrases_played, "sur {n} phrase jouée", "sur {n} phrases jouées"))] : []),
    statTile(t("Ressenti moyen"), feel ? feel.emoji : "–", feel ? `${feel.label} (${plural(nEvals, "avis", "avis")})` : t("pas encore d'avis")),
  );

  const maxEval = Math.max(1, ...Object.values(st.evals));
  const evalBars = el("div", { className: "card" },
    el("h2", { textContent: t("Comment {name} a trouvé les missions", { name: st.child.name }) }),
    el("ul", { className: "feel-bars" }, ...FEELINGS.map((f) => el("li", {},
      el("span", { className: "feel-emoji", textContent: f.emoji }),
      el("span", { className: "feel-label", textContent: f.label }),
      el("span", { className: "bar" }, el("span", { className: "bar-fill", style: `width:${(st.evals[f.level] / maxEval) * 100}%` })),
      el("span", { className: "feel-n", textContent: st.evals[f.level] }),
    ))),
  );

  const hard = el("div", { className: "card" },
    el("h2", { textContent: t("Mots les plus difficiles") }),
    st.hardest.length
      ? el("ul", { className: "rows" }, ...st.hardest.map((h) => el("li", { className: "row" },
          el("strong", { className: "row-title", textContent: displayText(h.text).join("") }),
          el("span", { className: "row-meta", textContent: t("raté {fails} fois sur {tries}", h) }),
          el("span", { className: "row-meta", textContent: tn(h.avg_attempts, "{n} essai en moyenne", "{n} essais en moyenne") }),
        )))
      : el("p", { className: "empty", textContent: t("Aucun mot raté pour l'instant. 🎉") }),
  );
  const history = el("div", { className: "card" },
    el("h2", { textContent: t("Historique des missions") }),
    el("p", { className: "empty", textContent: t("Chargement…") }));
  const reset = el("div", { className: "card reset-card" },
    el("h2", { textContent: t("Remettre à zéro") }),
    el("p", { className: "hint", textContent: t("Efface les statistiques, l'historique et les ressentis de {name}. Les missions, les mots, les réglages et l'album d'autocollants sont gardés, et les missions repartent de 0.", { name: st.child.name }) }),
    el("button", {
      type: "button", className: "btn btn-small btn-del-text", textContent: t("🗑 Remettre les stats à zéro"),
      onclick: async () => {
        if (!(await askConfirm(t("Effacer toutes les statistiques et l'historique de {name} ? C'est définitif.", { name: st.child.name }), { ok: t("Tout effacer"), danger: true }))) return;
        try { await run(() => api.del(`/api/children/${id}/stats`)); } catch (_) { return; }
        toast(t("Statistiques remises à zéro"));
        showChildStats(id);
      },
    }));
  const learning = learningCards(st, {
    onPlayDaily: () => (location.hash = `#/daily/${id}`),
    onPlayDailyMult: () => (location.hash = `#/daily-mult/${id}`),
    onAdvance: async () => {
      try { await run(() => api.post(`/api/children/${id}/advance`, { days: 1 })); } catch (_) { return; }
      toast(t("Un jour a passé pour les révisions ⏩"), "good");
      showChildStats(id);
    },
  });
  // Bilan imprimable (ou en PDF) à apporter chez l'orthophoniste.
  const today = new Date().toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  const printBar = el("div", { className: "print-bar" },
    el("p", { className: "print-only print-head", textContent: t("Bilan de {name} au {date}, préparé avec Cartable Malin.", { name: st.child.name, date: today }) }),
    el("button", {
      type: "button", className: "btn btn-small btn-secondary no-print", textContent: t("🖨 Imprimer le bilan (orthophoniste, enseignant)"),
      onclick: () => {
        unfoldForPrint();
        window.print();
      },
    }));
  const recre = el("div", { className: "card recre-card" },
    el("h2", { textContent: t("🛝 La Récré") }),
    el("p", { className: "empty", textContent: t("Chargement…") }));
  // Hors connexion : la dernière fois que l'appareil de l'enfant a pris ses missions.
  const synced = st.child.synced_at
    ? el("p", { className: "hint synced-at", textContent: t("📱 Dernière mise à jour des missions sur l'appareil de {name} : {date}.", { name: st.child.name, date: fmtDate(st.child.synced_at) }) })
    : null;
  if (openedFor !== id) { opened.clear(); openedFor = id; }
  // En haut, l'essentiel. Le détail est rangé dessous, partie par partie, fermé au départ.
  $("stats-body").replaceChildren(printBar, summaryCard(st),
    fold("numbers", t("📊 Chiffres et progrès"), [tiles, ...(synced ? [synced] : []), ...learning.progress, evalBars]),
    fold("review", t("🌟 Révisions") + (st.due_today || st.mult_due_today ? " · " + t("{n} à revoir", { n: st.due_today + st.mult_due_today }) : ""), learning.review),
    fold("mistakes", t("🔎 Erreurs et mots difficiles"), [...learning.mistakes, hard]),
    ...(learning.sums.length ? [fold("sums", t("✖️ Calculs"), learning.sums)] : []),
    fold("history", t("🗂 Historique"), [history]),
    fold("play", t("📒 Autocollants et Récré"), [...learning.album, recre]),
    fold("reset", t("🗑 Remise à zéro"), [reset], "no-print"));
  if (again !== null) window.scrollTo(0, again);
  renderRecreCard(recre, id, st.child.name);
  try {
    renderHistory(history, await api.get(`/api/children/${id}/history`));
  } catch (err) {
    history.lastChild.textContent = err.message;
  }
}

/** Parties ouvertes : elles le restent quand la fiche du même enfant est redessinée ou rouverte. */
const opened = new Set();
let openedFor = null;
function fold(key, title, content, className = "") {
  const box = el("details", { className: "fold " + className, id: "fold-" + key, open: opened.has(key) },
    el("summary", {}, el("h2", { textContent: title })), ...content);
  box.addEventListener("toggle", () => { if (box.open) opened.add(key); else opened.delete(key); });
  return box;
}

/** À l'impression, tout est déplié ; après, la fiche reprend l'aspect qu'elle avait. */
let folded = [];
function unfoldForPrint() {
  const closed = [...document.querySelectorAll("#stats-body details:not([open]):not(.recre-info)")];
  closed.forEach((d) => (d.open = true));
  folded.push(...closed);
}
window.addEventListener("beforeprint", unfoldForPrint);
window.addEventListener("afterprint", () => {
  folded.forEach((d) => (d.open = false));
  folded = [];
});

/** L'essentiel : ce qui progresse, ce qui bloque, et ensuite. */
function summaryCard(st) {
  const s = summaryOf(st);
  const part = (title, items, none) => el("div", { className: "summary-part" }, el("h3", { textContent: title }),
    items.length ? el("ul", {}, ...items.map((x) => el("li", { textContent: x }))) : el("p", { className: "hint", textContent: none }));
  return el("div", { className: "card summary-card", id: "summary-card" },
    el("h2", { textContent: t("En bref") }),
    part(t("👍 Ce qui progresse"), s.good, s.compared ? t("Pas de changement net ces dernières semaines.") : t("Pas encore assez de réponses pour comparer.")),
    part(t("🧗 Ce qui bloque"), s.hard, s.enough ? t("Rien qui revienne souvent.") : t("Pas assez de réponses ces 4 dernières semaines pour le dire.")),
    part(t("👉 Et ensuite"), s.next, ""),
    el("p", { className: "hint", textContent: t("Calculé d'après les missions jouées dans l'app. C'est un repère, pas un avis de professionnel.") }));
}

/** Études sur lesquelles s'appuie La Récré (toutes ouvertes et vérifiées). */
const RECRE_STUDIES = [
  { ref: "Franceschini et al., 2017, Scientific Reports", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5517521",
    text: "28 enfants dyslexiques anglophones, 9 séances de 80 minutes de mini-jeux d'action en 2 semaines. Ils lisent les mots et les pseudo-mots plus vite, sans faire moins d'erreurs. Les jeux sans action ne changent rien. L'échantillon est petit." },
  { ref: "Ronimus et al., 2019, Educational Technology Research and Development", url: "https://link.springer.com/article/10.1007/s11423-019-09658-3",
    text: "37 élèves finlandais de 2e année en difficulté, 6 semaines de jeu GraphoLearn. Ils progressent en lecture de mots, pas en orthographe, en fluence ni en compréhension. Les progrès suivent l'attention que l'enfant porte à la tâche, pas le plaisir ni le temps passé." },
  { ref: "Glatz et al., 2023, PeerJ", url: "https://peerj.com/articles/15499",
    text: "247 élèves belges et néerlandais de première année, jeu GraphoGame. La correspondance lettre-son s'améliore nettement, la fluence un peu. L'article rappelle une méta-analyse de 19 études GraphoGame où l'effet moyen sur la fluence est proche de zéro." },
  { ref: "Menestrina et al., 2021, Sustainability", url: "https://www.mdpi.com/2071-1050/13/18/10334",
    text: "Un jeu sérieux conçu avec des enfants dyslexiques. Une histoire leur donne plus envie de revenir que des points ou des badges. Ils lisent peu les textes à l'écran : il faut des consignes à l'oral et des commandes simples." },
];

/** Fiche explicative de La Récré pour le guide : objectif, construction, études, limites. */
function recreInfo() {
  const list = (items) => el("ul", { className: "recre-info-list" }, ...items.map((x) => el("li", { textContent: t(x) })));
  return el("details", { className: "recre-info no-print" },
    el("summary", { className: "btn btn-small btn-ghost", textContent: t("📖 La Récré : pourquoi et comment") }),
    el("h3", { textContent: t("À quoi elle sert") }),
    list([
      "Donner à l'enfant un temps de jeu qui entraîne ce qu'il apprend en mission : écrire ou reconnaître un mot entendu, faire des additions, des soustractions et ses tables.",
      "Lui laisser le choix : il ouvre La Récré quand il veut, sans que personne le lui demande.",
      "Lui faire revoir ses propres mots dans un autre décor, pour qu'il rencontre plus souvent la même orthographe.",
    ]),
    el("h3", { textContent: t("Comment elle est construite") }),
    list([
      "Chaque jeu reprend le geste d'un exercice des missions, dans un autre décor, et ne travaille qu'un type d'exercice : les mots ou le calcul. Le Jardin des mots, La Route des lettres et Le Puzzle des mots reprennent « Recomposer le mot », et La Fusée des mots reprend « Le bon mot parmi 3 ». Dans les jeux de calcul, l'enfant choisit le résultat parmi 3, ou pose chaque résultat sur son calcul dans le puzzle.",
      "Pas de score, d'étoiles, de vies ni de chrono. Une erreur fait rejouer sans rien perdre. Ce qui reste de la partie, c'est un jardin qui pousse, des cartes postales, des planètes dans une galaxie ou des images dans un album.",
      "Les aides de lecture des missions marchent aussi : police, taille, fond, b/d/p/q en couleur, lettres muettes grisées, voix enregistrée par le guide. Le mode calme coupe les animations.",
      "Les parties ne changent ni les révisions ni les stats des missions. Le suivi des progrès reste celui des missions.",
    ]),
    el("h3", { textContent: t("Les études sur lesquelles on s'appuie") }),
    el("ul", { className: "recre-info-list recre-studies" }, ...RECRE_STUDIES.map((st) => el("li", {},
      el("a", { href: st.url, target: "_blank", rel: "noopener", textContent: st.ref }),
      el("span", { textContent: " : " + t(st.text) })))),
    el("p", { textContent: t("Ce qu'on en retient : un jeu entraîne surtout ce qu'il fait répéter, et il aide quand l'enfant est concentré sur la tâche. Les jeux de La Récré reprennent donc les exercices des missions, avec les mots de l'enfant, et un décor qui évolue à la place des points.") }),
    el("h3", { textContent: t("Ses limites") }),
    list([
      "La Récré complète les missions. Elle ne remplace pas une rééducation, par exemple avec un orthophoniste.",
      "Les études portent sur d'autres jeux et d'autres langues que le français (anglais, finnois, néerlandais). On ne promet aucun effet thérapeutique.",
      "Les compteurs disent ce que l'enfant a ouvert et travaillé. Ce n'est pas une évaluation.",
    ]));
}

/**
 * La Récré dans la fiche de l'enfant : les applis (toutes installées par défaut), ce que l'enfant y a fait,
 * et un bouton pour désinstaller ou réinstaller chacune.
 */
async function renderRecreCard(box, childId, name) {
  const title = box.firstChild;
  let rows;
  try { rows = await api.get(`/api/children/${childId}/apps`); } catch (err) { box.lastChild.textContent = err.message; return; }
  const byId = new Map(rows.map((r) => [r.app_id, r]));
  const info = recreInfo();
  const draw = () => box.replaceChildren(title,
    el("p", { className: "hint", textContent: t("Des jeux en accès libre, à part des missions, sans note ni chrono. Les mots viennent des missions de {name}. Ces parties ne changent pas les révisions.", { name }) }),
    info,
    el("ul", { className: "recre-guide" }, ...APPS.map((a) => {
      const m = a.manifest;
      const r = byId.get(m.id) || { off: false, opens: 0, items: 0 };
      const use = r.opens
        ? tn(r.opens, "Ouvert une fois", "Ouvert {n} fois") + " · " + (m.subject === "maths" ? tn(r.items, "{n} calcul réussi", "{n} calculs réussis") : tn(r.items, "{n} mot réussi", "{n} mots réussis"))
        : t("Pas encore ouvert");
      return el("li", { className: r.off ? "off" : "" },
        el("span", { className: "recre-icon", "aria-hidden": "true", textContent: m.icon }),
        el("span", { className: "recre-guide-info" },
          el("strong", { textContent: appText(m.name) + (r.off ? " · " + t("désinstallé") : "") }),
          el("span", { className: "hint", textContent: appText(m.skill) }),
          el("span", { className: "row-meta", textContent: use })),
        el("button", {
          type: "button", className: "btn btn-small " + (r.off ? "btn-secondary" : "btn-ghost"),
          textContent: r.off ? t("⬇ Réinstaller") : t("Désinstaller"),
          onclick: async () => {
            try { await run(() => api.put(`/api/children/${childId}/apps/${m.id}`, { off: !r.off })); } catch (_) { return; }
            byId.set(m.id, { ...r, off: !r.off });
            toast(r.off ? t("{app} est de nouveau dans La Récré de {name}", { app: appText(m.name), name }) : t("{app} n'est plus dans La Récré de {name}", { app: appText(m.name), name }));
            keepFocus(box, draw);
          },
        }));
    })));
  draw();
}

const LEVEL_LABEL = { help: "Avec aide", normal: "Normal", advanced: "Avancé" };
const fmtDate = (d) => new Date(d).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Historique en lecture seule : chaque partie, ses groupes, et pour chaque mot la réponse, les essais et les aides. */
function renderHistory(box, plays) {
  const title = box.firstChild;
  if (!plays.length) return box.replaceChildren(title, el("p", { className: "empty", textContent: t("Aucune mission jouée pour l'instant.") }));
  let shown = 10;
  const list = el("div", { className: "history" });
  const more = el("button", { type: "button", className: "btn btn-small btn-ghost history-more", textContent: t("Voir plus"), onclick: () => { shown += 10; draw(); } });
  const draw = () => {
    list.replaceChildren(...plays.slice(0, shown).map((p, i) => playItem(p, i === 0)));
    more.classList.toggle("hidden", shown >= plays.length);
  };
  draw();
  box.replaceChildren(title, el("p", { className: "hint", textContent: t("Touche une mission pour revoir les mots. La réponse montrée est le premier essai, les erreurs sont soulignées.") }), list, more);
}

/** Partie jouée sans internet, envoyée plus tard : la date reste celle où l'enfant a joué. */
const offlineBadge = (p) => (p.offline ? el("span", { className: "badge", textContent: `📴 ${t("Sans internet")}`, title: t("Jouée sans internet et envoyée plus tard") }) : null);

/** Une lecture de texte dans l'historique : pas de score, seulement les mots que l'enfant a voulu entendre. */
function readItem(p, open, words) {
  const feel = p.feeling ? FEELINGS[p.feeling - 1] : null;
  const heard = words.map((w) => w.answer).filter(Boolean).join(", ");
  const det = el("details", { className: "history-play" },
    el("summary", {},
      el("span", { textContent: serverLabel(p.session_name) }),
      el("span", { className: "history-date", textContent: fmtDate(p.started_at) }),
      el("span", { className: "badges" }, el("span", { className: "badge", textContent: `📖 ${t("Texte lu")}` }), offlineBadge(p)),
      el("span", { className: "history-score", textContent: tn(words.reduce((n, w) => n + (w.hints || 0), 0), "{n} mot écouté", "{n} mots écoutés") + (feel ? " · " + feel.emoji : "") })),
    el("p", { className: "history-group", textContent: heard ? t("Mots que l'enfant a touchés pour les entendre : {words}", { words: heard }) : t("L'enfant n'a touché aucun mot pour l'entendre.") }));
  det.open = open;
  return det;
}

function playItem(p, open) {
  const words = p.groups.flatMap((g) => g.words);
  if (words.length && words.every((w) => w.read)) return readItem(p, open, words);
  const good = words.filter((w) => w.success).length;
  const feel = p.feeling ? FEELINGS[p.feeling - 1] : null;
  const det = el("details", { className: "history-play" },
    el("summary", {},
      el("span", { textContent: serverLabel(p.session_name) }),
      el("span", { className: "history-date", textContent: fmtDate(p.started_at) }),
      el("span", { className: "badges" },
        el("span", { className: "badge", textContent: p.mode === "continuous" ? t("Continu") : t("Correction immédiate") }),
        p.level ? el("span", { className: "badge", textContent: LEVEL_LABEL[p.level] ? t(LEVEL_LABEL[p.level]) : p.level }) : null,
        offlineBadge(p)),
      el("span", { className: "history-score", textContent: t("{good}/{total} du premier coup", { good, total: words.length }) + (feel ? " · " + feel.emoji : "") })),
    ...p.groups.map((g) => el("div", { className: "history-group" },
      el("h3", { textContent: serverLabel(g.name) }),
      el("table", { className: "history-words" },
        el("thead", {}, el("tr", {},
          el("th", {}, el("span", { className: "sr-only", textContent: t("Résultat") })), el("th", { textContent: t("Mot") }), el("th", { textContent: t("1re réponse") }),
          el("th", { textContent: t("Essais") }), el("th", { textContent: t("Aides 💡") }))),
        el("tbody", {}, ...g.words.map((w) => el("tr", {},
          el("td", { textContent: w.success ? "✅" : w.skipped ? "⏭" : "🔁", title: w.skipped ? t("Mot passé") : "" }),
          el("td", { className: "hw-word" }, ...displayText(w.text).map((ch, ci) => el("span", { className: w.silent.includes(ci) ? "silent" : "", textContent: ch }))),
          el("td", { className: "hw-answer" }, ...answerSpans(w)),
          el("td", { textContent: String(w.attempts) }),
          el("td", { textContent: w.hints ? String(w.hints) : "–" }),
        )))))));
  det.open = open;
  return det;
}

function answerSpans(w) {
  if (!w.answer) return [el("span", { textContent: w.skipped ? t("passé sans répondre") : w.success ? t("juste") : "–" })];
  if (w.item) return [el("span", { className: w.success ? "ok" : "err", textContent: w.answer })];
  const want = displayText(w.text);
  return Array.from(w.answer).map((ch, i) => el("span", { className: isLetter(ch) || ch === "?" ? (ch === want[i] ? "ok" : "err") : "", textContent: ch }));
}

function statTile(label, value, sub) {
  return el("div", { className: "stat-tile" },
    el("span", { className: "stat-label", textContent: label }),
    el("span", { className: "stat-value", textContent: value }),
    el("span", { className: "stat-sub", textContent: sub }));
}
