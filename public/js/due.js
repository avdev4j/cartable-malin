/* Due date: a mission's date, said in simple words, and the order of the child's missions. */
import { getLang, locale, t } from "./i18n.js";

/** Number of days between today (on the device's clock) and a YYYY-MM-DD date: 0 today, 1 tomorrow, -1 yesterday. */
export function daysLeft(due, now = new Date()) {
  const [y, m, d] = due.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}
const dated = (due, options) => { const [y, m, d] = due.split("-").map(Number); const text = new Date(y, m - 1, d).toLocaleDateString(locale(), options); return d === 1 && getLang() === "fr" ? text.replace(/\b1 /, "1er ") : text; };

/** For the adult: « Pour demain », « Pour jeudi 24 décembre ». */
export function dueText(due) {
  const n = daysLeft(due);
  if (n === 0) return t("Pour aujourd'hui");
  if (n === 1) return t("Pour demain");
  return t("Pour {day}", { day: dated(due, { weekday: "long", day: "numeric", month: "long", ...(Math.abs(n) > 300 ? { year: "numeric" } : {}) }) });
}

/** For a week after the date, the mission stays at the top; then it goes back among the others. */
const LATE_DAYS = 7;
const active = (s) => !!s.due_on && daysLeft(s.due_on) >= -LATE_DAYS;

/** For the child: « Pour demain », « Pour jeudi ». A past date is not mentioned: no blame, just « Dès que tu peux ». */
export function kidDueText(s) {
  if (!active(s) || s.plays) return "";
  const n = daysLeft(s.due_on);
  if (n < 0) return t("Dès que tu peux");
  return n > 1 && n < 7 ? t("Pour {day}", { day: dated(s.due_on, { weekday: "long" }) }) : dueText(s.due_on);
}

/**
 * Missions to do, most urgent first: those due tomorrow at the latest, then today's mission, then the other dates,
 * and finally those without a date (newest first, as before).
 */
export function byUrgency(todo) {
  const rank = (s) => (active(s) ? (daysLeft(s.due_on) <= 1 ? 0 : 2) : s.daily ? 1 : 3);
  return todo.map((s, i) => [s, i]).sort(([a, i], [b, j]) => rank(a) - rank(b)
    || (active(a) && active(b) ? a.due_on.localeCompare(b.due_on) : 0) || i - j).map(([s]) => s);
}
