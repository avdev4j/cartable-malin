/* « À faire pour » : la date d'une mission, dite avec des mots simples, et l'ordre des missions de l'enfant. */
import { getLang, locale, t } from "./i18n.js";

/** Nombre de jours entre aujourd'hui (à l'heure de l'appareil) et une date AAAA-MM-JJ : 0 aujourd'hui, 1 demain, -1 hier. */
export function daysLeft(due, now = new Date()) {
  const [y, m, d] = due.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}
const dated = (due, options) => { const [y, m, d] = due.split("-").map(Number); const text = new Date(y, m - 1, d).toLocaleDateString(locale(), options); return d === 1 && getLang() === "fr" ? text.replace(/\b1 /, "1er ") : text; };

/** Pour l'adulte : « Pour demain », « Pour jeudi 24 décembre ». */
export function dueText(due) {
  const n = daysLeft(due);
  if (n === 0) return t("Pour aujourd'hui");
  if (n === 1) return t("Pour demain");
  return t("Pour {day}", { day: dated(due, { weekday: "long", day: "numeric", month: "long", ...(Math.abs(n) > 300 ? { year: "numeric" } : {}) }) });
}

/** Pendant une semaine après la date, la mission reste en tête ; ensuite, elle reprend sa place avec les autres. */
const LATE_DAYS = 7;
const active = (s) => !!s.due_on && daysLeft(s.due_on) >= -LATE_DAYS;

/** Pour l'enfant : « Pour demain », « Pour jeudi ». Une date passée ne se dit pas : pas de reproche, juste « Dès que tu peux ». */
export function kidDueText(s) {
  if (!active(s) || s.plays) return "";
  const n = daysLeft(s.due_on);
  if (n < 0) return t("Dès que tu peux");
  return n > 1 && n < 7 ? t("Pour {day}", { day: dated(s.due_on, { weekday: "long" }) }) : dueText(s.due_on);
}

/**
 * Missions à faire, la plus urgente d'abord : celles pour demain au plus tard, puis la mission du jour, puis les autres dates,
 * et enfin celles sans date (les plus récentes d'abord, comme avant).
 */
export function byUrgency(todo) {
  const rank = (s) => (active(s) ? (daysLeft(s.due_on) <= 1 ? 0 : 2) : s.daily ? 1 : 3);
  return todo.map((s, i) => [s, i]).sort(([a, i], [b, j]) => rank(a) - rank(b)
    || (active(a) && active(b) ? a.due_on.localeCompare(b.due_on) : 0) || i - j).map(([s]) => s);
}
