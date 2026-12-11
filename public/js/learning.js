/* Fiche d'un enfant : progrès dans le temps, boîtes de révision, types d'erreurs, réussite par tag. */
import { el, displayText, stickerFor } from "./util.js";
import { t, tn, locale } from "./i18n.js";

/** « 1 mot », « 3 mots » : traduit ensemble (« {n} mot », « {n} mots »). */
const plural = (n, s, p = s + "s") => tn(n, "{n} " + s, "{n} " + p);
const pct = (ok, n) => (n ? Math.round((ok / n) * 100) : 0);

const ERROR_KINDS = [
  { k: "order", icon: "🔀", label: "Ordre des lettres", tip: "Les bonnes lettres, mais pas dans le bon ordre (ex. « gria » pour « gira »)." },
  { k: "mirror", icon: "🪞", label: "Lettres miroir", tip: "b / d / p / q, m / n, u / n : des lettres qui se ressemblent." },
  { k: "sound", icon: "👂", label: "Sons proches", tip: "f / v, t / d, p / b, s / z, é / è… : des sons qui se ressemblent." },
  { k: "other", icon: "✏️", label: "Autres lettres", tip: "Une autre lettre à la place de la bonne." },
];

export function learningCards(st, { onPlayDaily, onAdvance }) {
  const cards = [];

  // Mission du jour et boîtes de révision
  const totalBoxed = st.boxes.reduce((a, b) => a + b.n, 0);
  cards.push(el("div", { className: "card" },
    el("h2", { textContent: t("🌟 Révisions") }),
    totalBoxed
      ? el("div", {},
          el("p", { className: "hint", textContent: t("Chaque mot joué va dans une boîte. Réussi du premier coup sans aide, il monte d'une boîte et revient plus tard (1, 2, 4, 8 puis 16 jours). Raté, il retourne dans la boîte 1 et revient dès le lendemain. Chaque jour où des mots sont à revoir, l'enfant a une « Mission du jour » de 10 mots au plus, les plus fragiles d'abord.") }),
          el("ol", { className: "boxes" }, ...st.boxes.map((b) => el("li", { className: "box box-" + b.box },
            el("span", { className: "box-n", textContent: b.n }),
            el("span", { className: "box-label", textContent: t("Boîte {n}", { n: b.box }) }),
            b.due ? el("span", { className: "box-due", textContent: t("{n} à revoir", { n: b.due }) }) : null))),
          st.due_today
            ? el("button", { type: "button", className: "btn btn-go", textContent: t("▶ Jouer la mission du jour ({words})", { words: plural(st.due_today, "mot") }), onclick: onPlayDaily })
            : el("p", { className: "empty", textContent: t("Rien à revoir aujourd'hui. 🎉") }),
          el("div", { className: "advance-box" },
            el("p", { className: "hint", textContent: t("Pour essayer : fais comme si un jour avait passé. Les mots prévus pour demain passent dans la mission du jour.") }),
            el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("⏩ Passer au lendemain"), onclick: onAdvance })))
      : el("p", { className: "empty", textContent: t("Les boîtes se rempliront dès les premières missions jouées.") })));

  // Progrès semaine par semaine
  const maxN = Math.max(1, ...st.timeline.map((w) => w.n));
  const fmtWeek = (d) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
  if (st.timeline.some((w) => w.n)) {
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: t("📈 Semaine par semaine") }),
      el("p", { className: "hint", textContent: t("Hauteur : nombre de mots joués. Chiffre : part de mots réussis du premier coup.") }),
      el("div", { className: "timeline", role: "img", "aria-label": st.timeline.map((w) => t("semaine du {week} : {n} mots, {pct} % réussis", { week: fmtWeek(w.week), n: w.n, pct: pct(w.ok, w.n) })).join(" ; ") },
        ...st.timeline.map((w) => el("div", { className: "tl-col" },
          el("span", { className: "tl-pct", textContent: w.n ? pct(w.ok, w.n) + " %" : "" }),
          el("span", { className: "tl-bar" + (w.n ? "" : " empty"), style: `height:${Math.max(4, (w.n / maxN) * 100)}px` }),
          el("span", { className: "tl-label", textContent: fmtWeek(w.week) })))),
    ));
  }

  // Types d'erreurs
  const errTotal = ERROR_KINDS.reduce((a, e) => a + st.errors[e.k].n, 0);
  if (errTotal) {
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: t("🔎 Types d'erreurs") }),
      el("p", { className: "hint", textContent: t("D'après la première réponse de {words}.", { words: plural(st.errors_analysed, "mot raté", "mots ratés") }) }),
      el("ul", { className: "rows" }, ...ERROR_KINDS.filter((e) => st.errors[e.k].n).map((e) => el("li", { className: "row err-kind" },
        el("strong", { className: "row-title", textContent: `${e.icon} ${t(e.label)}` }),
        el("span", { className: "row-meta", textContent: plural(st.errors[e.k].n, "fois", "fois") }),
        el("span", { className: "row-meta err-tip", textContent: t(e.tip) }),
        el("span", { className: "err-examples" }, ...st.errors[e.k].examples.map((x) => el("span", { className: "err-example" },
          el("span", { className: "err-got", textContent: x.answer }), " → ", el("span", { textContent: displayText(x.text).join("") }))))))),
    ));
  }

  // Tables de multiplication
  if (st.by_table && st.by_table.length) {
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: t("✖️ Tables de multiplication") }),
      el("p", { className: "hint", textContent: t("Part de calculs réussis du premier coup, table par table.") }),
      el("ul", { className: "feel-bars tag-bars" }, ...st.by_table.map((tb) => el("li", {},
        el("span", { className: "feel-label", textContent: t("Table de {n}", { n: tb.table }) }),
        el("span", { className: "bar" }, el("span", { className: "bar-fill", style: `width:${pct(tb.ok, tb.n)}%` })),
        el("span", { className: "feel-n", textContent: `${pct(tb.ok, tb.n)} %` })))),
    ));
  }

  // Autocollants : la régularité
  if (st.stickers && st.stickers.days) {
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: t("📒 Album d'autocollants") }),
      el("p", { className: "hint", textContent: t("{days} avec au moins une mission jouée : un autocollant par jour.", { days: plural(st.stickers.days, "jour") }) }),
      el("div", { className: "album-grid" }, ...Array.from({ length: Math.min(st.stickers.days, 60) }, (_, k) => el("span", { className: "sticker", textContent: stickerFor(k) })))));
  }

  // Réussite par tag
  if (st.by_tag.length) {
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: t("🏷 Réussite par famille de mots") }),
      el("p", { className: "hint", textContent: t("Les familles les plus difficiles en premier (au moins 3 mots joués).") }),
      el("ul", { className: "feel-bars tag-bars" }, ...st.by_tag.map((tg) => el("li", {},
        el("span", { className: "feel-label", textContent: tg.tag }),
        el("span", { className: "bar" }, el("span", { className: "bar-fill", style: `width:${pct(tg.ok, tg.n)}%` })),
        el("span", { className: "feel-n", textContent: `${pct(tg.ok, tg.n)} %` })))),
    ));
  }
  return cards;
}
