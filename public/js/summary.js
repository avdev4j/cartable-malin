/* Le bilan d'un enfant en quelques lignes : ce qui progresse, ce qui bloque, et quoi faire ensuite.
 * Il ne regarde que les 4 dernières semaines (st.recent, calculé par le serveur), comparées aux 4 d'avant.
 * Sous un certain nombre de réponses, il ne conclut rien. */
import { t, tn } from "./i18n.js";
import { displayText } from "./util.js";
import { LEVELS_ORDER } from "./wordlists.js";

const pct = (ok, n) => Math.round((ok / n) * 100);
/** Réponses qu'il faut pour comparer deux périodes, et l'écart (en points) à partir duquel on parle de changement. */
const MIN_PERIOD = 15, CHANGE = 10;
/** Réponses qu'il faut pour parler d'une table, d'une opération ou d'une famille de mots. */
const MIN_TOPIC = 8, WEAK = 60;

/** Une part (en %) sur les 4 dernières semaines et sur les 4 d'avant ; null si l'une des deux est trop courte. */
function change({ now, before }, key) {
  if (before.n < MIN_PERIOD || now.n < MIN_PERIOD) return null;
  const a = pct(before[key], before.n), b = pct(now[key], now.n);
  return { before: a, now: b, by: b - a };
}

const listOf = (items) => (items.length > 1 ? items.slice(0, -1).join(", ") + t(" et ") + items[items.length - 1] : String(items[0]));
const word = (text) => displayText(text).join("");
const weakest = (list) => list.filter((x) => x.n >= MIN_TOPIC && pct(x.ok, x.n) < WEAK).sort((a, b) => a.ok / a.n - b.ok / b.n)[0];

const ERROR_NAMES = { order: "l'ordre des lettres", mirror: "les lettres miroir (b, d, p, q…)", sound: "les sons proches (f et v, t et d…)", length: "une lettre en moins ou en trop" };
/** Ce qu'on peut essayer pour chaque type d'erreur, avec les activités de l'app. */
function errorAdvice(kind, child) {
  if (kind === "order") return t("Pour l'ordre des lettres : une mission « Assembler les syllabes », puis « Recomposer le mot » avec aide.");
  if (kind === "mirror") return child.mirror_colors === false
    ? t("Pour les lettres miroir : allume les couleurs b, d, p, q dans les réglages de {name}.", { name: child.name })
    : t("Pour les lettres miroir : une mission « Le bon mot parmi 3 » avec ces mots.");
  if (kind === "sound") return t("Pour les sons proches : enregistre ces mots avec ta voix, puis une mission « Le bon mot parmi 3 ».");
  return t("Pour les lettres oubliées : une mission « Lettres manquantes », qui fait chercher d'abord les lettres muettes.");
}

/** { good, hard, next, compared, enough } : des phrases prêtes à afficher, 3 au plus par partie. */
export function summaryOf(st) {
  const r = st.recent;
  const good = [], hard = [], advice = [];
  // Une difficulté arrive toujours avec une idée de quoi faire.
  const block = (text, idea) => { hard.push(text); advice.push(idea); };

  // Progrès : la part réussie sans aide. Recul : la part trouvée, aide comprise (utiliser l'ampoule n'est pas un recul).
  const alone = change(r.words, "alone"), found = change(r.words, "ok"), sums = change(r.sums, "ok");
  if (alone && alone.by >= CHANGE) good.push(t("Mots réussis sans aide : {now} % ces 4 dernières semaines, contre {before} % avant.", alone));
  if (sums && sums.by >= CHANGE) good.push(t("Calculs réussis du premier coup : {now} % ces 4 dernières semaines, contre {before} % avant.", sums));
  const known = st.boxes[3].n + st.boxes[4].n;
  if (known) good.push(tn(known, "{n} mot bien connu, réussi plusieurs fois de suite.", "{n} mots bien connus, réussis plusieurs fois de suite."));
  const sure = r.tables.filter((x) => x.sure).map((x) => x.table);
  if (sure.length) good.push(tn(sure.length, "La table de {tables} est presque toujours juste.", "Les tables de {tables} sont presque toujours justes.", { tables: listOf(sure) }));

  const easier = t("Pour retrouver des réussites : des missions plus courtes, ou le niveau juste en dessous.");
  if (found && found.by <= -CHANGE) block(t("Moins de mots trouvés, même avec aide : {now} % ces 4 dernières semaines, contre {before} % avant.", found), easier);
  if (sums && sums.by <= -CHANGE) block(t("Moins de calculs justes : {now} % ces 4 dernières semaines, contre {before} % avant.", sums), easier);
  const table = weakest(r.tables);
  if (table) block(t("La table de {n} : {pct} % de calculs justes.", { n: table.table, pct: pct(table.ok, table.n) }),
    t("Pour la table de {n} : une mission avec la seule façon de jouer « Construire les groupes ».", { n: table.table }));
  const op = weakest(["add", "sub"].map((k) => ({ k, ...r.ops[k] })));
  if (op) block(t(op.k === "add" ? "Les additions : {pct} % justes." : "Les soustractions : {pct} % justes.", { pct: pct(op.ok, op.n) }),
    t(op.k === "add" ? "Pour les additions : une mission avec aide, sans retenue ou avec des nombres plus petits." : "Pour les soustractions : une mission avec aide, sans retenue ou avec des nombres plus petits."));
  const kind = Object.keys(ERROR_NAMES).map((k) => ({ k, ...r.errors[k] })).sort((a, b) => b.n - a.n)[0];
  if (kind.n >= 3) block(
    t("Une erreur qui revient : {kind}, {n} fois.", { kind: t(ERROR_NAMES[kind.k]), n: kind.n }) + " " + t("Par exemple « {got} » pour « {want} ».", { got: kind.examples[0].answer, want: word(kind.examples[0].text) }),
    errorAdvice(kind.k, st.child));
  if (weakest([r.phrases])) block(t("Les phrases à remettre dans l'ordre : {pct} % justes du premier coup.", { pct: pct(r.phrases.ok, r.phrases.n) }),
    t("Pour les phrases : une mission avec aide, avec des phrases plus courtes."));
  if (weakest([r.homophones])) block(t("Choisir entre des mots qui se disent pareil : {pct} % justes du premier coup.", { pct: pct(r.homophones.ok, r.homophones.n) }),
    t("Pour les mots qui se disent pareil : une mission « Choisir le mot » avec un seul groupe, au niveau « Avec aide »."));
  if (r.missed.length) block(tn(r.missed.length, "Un mot souvent raté : {words}.", "Des mots souvent ratés : {words}.", { words: listOf(r.missed.map(word)) }),
    t("Pour les mots souvent ratés : une petite mission avec ces mots seulement, avec aide."));
  // Une classe (CE1, Year 2…) n'est pas une difficulté : on ne garde que les vraies familles.
  const family = weakest(r.tags.filter((x) => !LEVELS_ORDER.includes(x.tag)));
  if (family) block(t("Les mots de la famille « {tag} » : {pct} % réussis sans aide.", { tag: family.tag, pct: pct(family.ok, family.n) }),
    t("Pour la famille « {tag} » : une mission courte avec 3 à 5 de ses mots.", { tag: family.tag }));

  const next = [];
  if (!r.last_at) next.push(t("Prépare une première mission courte : 3 à 5 mots suffisent pour commencer."));
  else if (Date.now() - r.last_at > 7 * 86400000) next.push(t("Rien de joué depuis une semaine ou plus. Une mission courte suffit pour reprendre."));
  next.push(...new Set(advice.slice(0, 3)));
  if (r.feeling != null && r.feeling < 2.5) next.push(t("{name} trouve souvent les missions difficiles : essaie des missions plus courtes.", { name: st.child.name }));
  const due = st.due_today + st.mult_due_today;
  if (due) next.push(tn(due, "Une révision est prête pour aujourd'hui, dans « Révisions ».", "{n} révisions sont prêtes pour aujourd'hui, dans « Révisions »."));
  if (!next.length) next.push(t("Continue comme ça : quelques minutes, plusieurs fois par semaine."));

  return { good: good.slice(0, 3), hard: hard.slice(0, 3), next: next.slice(0, 3), compared: !!(alone || sums), enough: r.words.now.n + r.sums.now.n + r.phrases.n + r.homophones.n >= MIN_PERIOD };
}
