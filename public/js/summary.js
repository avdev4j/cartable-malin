/* Le bilan d'un enfant en quelques lignes : ce qui progresse, ce qui bloque, et quoi faire ensuite.
 * Des règles simples sur les chiffres des missions. Sous un certain nombre de réponses, on ne conclut rien. */
import { t, tn } from "./i18n.js";
import { displayText } from "./util.js";

const pct = (x) => Math.round((x.ok / x.n) * 100);
const sum = (weeks) => weeks.reduce((a, w) => ({ n: a.n + w.n, ok: a.ok + w.ok }), { n: 0, ok: 0 });
/** Réponses qu'il faut pour comparer deux périodes, et l'écart (en points) à partir duquel on parle de changement. */
const MIN_PERIOD = 15, CHANGE = 10;
/** Réponses qu'il faut pour parler d'une table, d'une opération ou d'une famille de mots. */
const MIN_TOPIC = 8;

/** Les 4 dernières semaines comparées aux 4 d'avant ; null si l'une des deux est trop courte. */
function change(weeks) {
  const before = sum(weeks.slice(0, 4)), now = sum(weeks.slice(4));
  if (before.n < MIN_PERIOD || now.n < MIN_PERIOD) return null;
  return { before: pct(before), now: pct(now), by: pct(now) - pct(before) };
}

const listOf = (items) => (items.length > 1 ? items.slice(0, -1).join(", ") + t(" et ") + items[items.length - 1] : items[0]);

/** Ce qu'on peut essayer pour chaque type d'erreur, avec les activités de l'app. */
function errorAdvice(kind, st) {
  const settings = st.child.settings || {};
  if (kind === "order") return t("Pour l'ordre des lettres : une mission « Assembler les syllabes », puis « Recomposer le mot » avec aide.");
  if (kind === "mirror") return settings.mirror_colors
    ? t("Pour les lettres miroir : une mission « Le bon mot parmi 3 » avec ces mots.")
    : t("Pour les lettres miroir : allume les couleurs b, d, p, q dans les réglages de {name}.", { name: st.child.name });
  if (kind === "sound") return t("Pour les sons proches : enregistre ces mots avec ta voix, puis une mission « Le bon mot parmi 3 ».");
  if (kind === "length") return t("Pour les lettres oubliées : une mission « Lettres manquantes », qui fait chercher d'abord les lettres muettes.");
  return null;
}
const ERROR_NAMES = { order: "l'ordre des lettres", mirror: "les lettres miroir (b, d, p, q…)", sound: "les sons proches (f et v, t et d…)", length: "une lettre en moins ou en trop" };

/** { good, hard, next, enough } : des phrases prêtes à afficher, 3 au plus par partie. */
export function summaryOf(st) {
  const good = [], hard = [], next = [];
  const played = st.words_played + st.mults_played + st.phrases_played;
  const words = change(st.timeline), sums = change(st.mult_timeline);

  const compare = (c, up, down) => {
    if (c && c.by >= CHANGE) good.push(t(up, c));
    if (c && c.by <= -CHANGE) hard.push(t(down, c));
  };
  compare(words, "Mots réussis sans aide : {now} % ces 4 dernières semaines, contre {before} % avant.", "Les mots sont moins réussis : {now} % ces 4 dernières semaines, contre {before} % avant.");
  compare(sums, "Calculs réussis du premier coup : {now} % ces 4 dernières semaines, contre {before} % avant.", "Les calculs sont moins réussis : {now} % ces 4 dernières semaines, contre {before} % avant.");
  const known = st.boxes[3].n + st.boxes[4].n;
  if (known) good.push(tn(known, "{n} mot bien connu, réussi plusieurs fois à des jours différents.", "{n} mots bien connus, réussis plusieurs fois à des jours différents."));
  const sure = st.by_table.filter((x) => x.n >= MIN_TOPIC && pct(x) >= 90).map((x) => x.table);
  if (sure.length) good.push(tn(sure.length, "La table de {tables} est presque toujours juste.", "Les tables de {tables} sont presque toujours justes.", { tables: listOf(sure) }));

  // Erreurs : la plus fréquente, si elle revient assez souvent pour vouloir dire quelque chose.
  const kinds = Object.keys(ERROR_NAMES).map((k) => ({ k, ...st.errors[k] })).sort((a, b) => b.n - a.n);
  const main = kinds[0].n >= 3 && kinds[0].n > kinds[1].n ? kinds[0] : null;
  if (main) {
    const x = main.examples[0];
    hard.push(t("L'erreur la plus fréquente : {kind}, {n} fois.", { kind: t(ERROR_NAMES[main.k]), n: main.n }) + (x ? " " + t("Par exemple « {got} » pour « {want} ».", { got: x.answer, want: displayText(x.text).join("") }) : ""));
  }
  const table = st.by_table.filter((x) => x.n >= MIN_TOPIC && pct(x) < 60).sort((a, b) => pct(a) - pct(b))[0];
  if (table) hard.push(t("La table de {n} : {pct} % de calculs justes.", { n: table.table, pct: pct(table) }));
  const op = Object.entries(st.by_op).map(([k, x]) => ({ k, ...x })).filter((x) => x.n >= MIN_TOPIC && pct(x) < 60).sort((a, b) => pct(a) - pct(b))[0];
  if (op) hard.push(t(op.k === "add" ? "Les additions : {pct} % justes." : "Les soustractions : {pct} % justes.", { pct: pct(op) }));
  const family = st.by_tag.find((x) => x.n >= MIN_TOPIC && pct(x) < 60);
  if (family) hard.push(t("Les mots de la famille « {tag} » : {pct} % réussis sans aide.", { tag: family.tag, pct: pct(family) }));
  const often = st.hardest.filter((x) => x.fails >= 3).slice(0, 3).map((x) => displayText(x.text).join(""));
  if (often.length && hard.length < 3) hard.push(tn(often.length, "Un mot souvent raté : {words}.", "Des mots souvent ratés : {words}.", { words: listOf(often) }));

  if (!played) next.push(t("Prépare une première mission courte : 3 à 5 mots suffisent pour commencer."));
  else if (!st.timeline[7].n && !st.mult_timeline[7].n && !st.phrases_recent) next.push(t("Rien de joué cette semaine. Une mission courte suffit pour reprendre."));
  if (st.due_today) next.push(tn(st.due_today, "{n} mot à revoir aujourd'hui, dans « Révisions ».", "{n} mots à revoir aujourd'hui, dans « Révisions »."));
  if (st.mult_due_today) next.push(tn(st.mult_due_today, "{n} calcul à revoir aujourd'hui, dans « Révisions ».", "{n} calculs à revoir aujourd'hui, dans « Révisions »."));
  if (st.eval_avg != null && st.eval_avg < 2.5) next.push(t("{name} trouve souvent les missions difficiles : essaie le niveau « Avec aide » ou des séries courtes.", { name: st.child.name }));
  const advice = main && errorAdvice(main.k, st);
  if (advice) next.push(advice);
  if (table) next.push(t("Pour la table de {n} : une mission avec la seule façon de jouer « Construire les groupes ».", { n: table.table }));
  if (op) next.push(op.k === "add" ? t("Pour les additions : une mission avec aide, sans retenue ou avec des nombres plus petits.") : t("Pour les soustractions : une mission avec aide, sans retenue ou avec des nombres plus petits."));
  if (played && !next.length) next.push(t("Continue comme ça : quelques minutes, plusieurs fois par semaine."));

  return { good: good.slice(0, 3), hard: hard.slice(0, 3), next: next.slice(0, 3), enough: played >= MIN_PERIOD };
}
