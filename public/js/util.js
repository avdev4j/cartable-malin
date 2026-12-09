/* Petits utilitaires partagés. */
export const $ = (id) => document.getElementById(id);
export const isLetter = (ch) => /\p{L}/u.test(ch);

/** Texte affiché à l'enfant : première lettre en majuscule. */
export function displayText(text) {
  const chars = Array.from(text);
  const first = chars.findIndex(isLetter);
  if (first >= 0) chars[first] = chars[first].toLocaleUpperCase("fr-FR");
  return chars;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function show(screenId) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));
  window.scrollTo(0, 0);
}

/** Crée un élément : el("button", { className: "btn", onclick }, "texte", enfant...) */
export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "className" || k === "textContent" || k === "value" || k === "checked" || k === "disabled" || k === "type" || k === "htmlFor") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) e.append(c);
  return e;
}

let toastTimer = null;
export function toast(text, kind = "") {
  const t = $("toast");
  t.textContent = text;
  t.className = "toast show " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), 3500);
}

/** Les 5 niveaux d'auto-évaluation de l'enfant. */
export const FEELINGS = [
  { level: 1, emoji: "😫", label: "Très difficile" },
  { level: 2, emoji: "😟", label: "Difficile" },
  { level: 3, emoji: "😐", label: "Moyen" },
  { level: 4, emoji: "🙂", label: "Facile" },
  { level: 5, emoji: "😄", label: "Très facile" },
];
