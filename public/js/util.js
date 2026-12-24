/* Small shared utilities. */
import { t, setLang, deviceLang, locale } from "./i18n.js";
export const $ = (id) => document.getElementById(id);
export const isLetter = (ch) => /\p{L}/u.test(ch);

/** Text displayed to the child: first letter as a capital. */
let lowercase = false;
/** Letters of the word as displayed: capital at the start, unless the "all lowercase" setting is on. */
export function displayText(text) {
  const chars = Array.from(text);
  const first = chars.findIndex(isLetter);
  if (first >= 0 && !lowercase) chars[first] = chars[first].toLocaleUpperCase("fr-FR");
  return chars;
}

/** Text to read aloud: without emojis or symbols. */
export function plainText(text) {
  return String(text || "").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}✓✗✔✕▶⏭➡⏩]/gu, "").replace(/\s+/g, " ").trim();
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
  const screen = document.getElementById(screenId);
  const changed = screen && !screen.classList.contains("active");
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));
  window.scrollTo(0, 0);
  // New screen: the focus goes to its title, so that the keyboard and screen readers start again from the top.
  const h1 = changed && screen.querySelector("h1");
  if (h1) {
    h1.setAttribute("tabindex", "-1");
    h1.focus({ preventScroll: true });
  }
}

/**
 * Screen readers read emojis ("right-pointing triangle, Start").
 * A button with text and emojis gets a name without emojis; it follows changes in the text.
 * Buttons that already have their own aria-label are left alone.
 */
const ICONS = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}✓✗✔✕▶⏭➡⏩⧉↩←→＋➕]/gu;
function labelWithoutEmoji(b) {
  if (b.hasAttribute("aria-label") && !b.hasAttribute("data-auto-label")) return;
  const text = b.textContent.replace(/\s+/g, " ").trim();
  const clean = text.replace(ICONS, "").replace(/\s+/g, " ").trim();
  if (clean !== text && /\p{L}/u.test(clean)) {
    if (b.getAttribute("aria-label") !== clean) b.setAttribute("aria-label", clean);
    b.setAttribute("data-auto-label", "");
  } else if (b.hasAttribute("data-auto-label")) {
    b.removeAttribute("aria-label");
    b.removeAttribute("data-auto-label");
  }
}
export function labelEmojiButtons(root = document.body) {
  const SEL = "button, a[href], summary";
  root.querySelectorAll(SEL).forEach(labelWithoutEmoji);
  new MutationObserver((list) => {
    const seen = new Set();
    for (const m of list) {
      const n = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const own = n?.closest(SEL);
      if (own) seen.add(own);
      for (const a of m.addedNodes) if (a.nodeType === 1) { if (a.matches(SEL)) seen.add(a); a.querySelectorAll(SEL).forEach((x) => seen.add(x)); }
    }
    seen.forEach(labelWithoutEmoji);
  }).observe(root, { childList: true, subtree: true, characterData: true });
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';
const focusables = (root) => Array.from(root.querySelectorAll(FOCUSABLE)).filter((e) => e.offsetParent !== null || e === document.activeElement);

/**
 * Redraws an area without losing the keyboard focus: the same element (same id, or same text and same label)
 * takes the focus back, otherwise the one at the same position.
 */
export function keepFocus(root, render) {
  const before = document.activeElement;
  const inside = before && before !== document.body && root.contains(before);
  const sign = (e) => `${e.tagName}|${e.getAttribute("aria-label") || ""}|${e.textContent.trim()}|${e.getAttribute("placeholder") || ""}`;
  const id = inside && before.id;
  const key = inside && sign(before);
  const i = inside ? focusables(root).indexOf(before) : -1;
  render();
  if (!inside || before.isConnected || root.contains(document.activeElement) && document.activeElement !== root) return;
  const list = focusables(root);
  // Several identical elements (the same letter in two words): the one closest to the old position.
  const near = list.map((e, k) => [e, k]).filter(([e]) => sign(e) === key).sort((x, y) => Math.abs(x[1] - i) - Math.abs(y[1] - i))[0];
  const same = (id && document.getElementById(id)) || near?.[0];
  const target = same && root.contains(same) ? same : i >= 0 ? list[Math.min(i, list.length - 1)] : null;
  target?.focus({ preventScroll: true });
}

/**
 * Modal window: the focus enters the window, Tab stays inside, and it goes back where it was on closing.
 * Returns the function to call on closing.
 */
export function trapFocus(root, first) {
  const opener = document.activeElement;
  const onKey = (e) => {
    if (e.key !== "Tab") return;
    const list = focusables(root);
    if (!list.length) return;
    const a = list[0];
    const z = list[list.length - 1];
    if (!root.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
    else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };
  document.addEventListener("keydown", onKey);
  setTimeout(() => ((typeof first === "function" ? first() : first) || focusables(root)[0])?.focus({ preventScroll: true }), 50);
  return () => {
    document.removeEventListener("keydown", onKey);
    if (opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true });
  };
}

/** Creates an element: el("button", { className: "btn", onclick }, "text", child...) */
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
  const box = $("toast");
  box.textContent = text;
  box.className = "toast show " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.className = "toast"), 3500);
}

/** The 5 levels of the child's self-assessment. */
export const FEELINGS = [
  // The child only sees the faces (nothing to read); "say" is read aloud, "label" is for the guide.
  { level: 1, emoji: "😭", get label() { return t("Très difficile"); }, get say() { return t("C'était très dur"); } },
  { level: 2, emoji: "😣", get label() { return t("Difficile"); }, get say() { return t("C'était un peu dur"); } },
  { level: 3, emoji: "😐", get label() { return t("Moyen"); }, get say() { return t("Ça allait"); } },
  { level: 4, emoji: "😊", get label() { return t("Facile"); }, get say() { return t("C'était facile"); } },
  { level: 5, emoji: "🤩", get label() { return t("Très facile"); }, get say() { return t("C'était super facile"); } },
];

// ---------------------------------------------------------------------------
// Dys aids
// ---------------------------------------------------------------------------
const VOWELS = "aeiouyàâäéèêëîïôöùûüœæ";
const isVowel = (c) => VOWELS.includes(c);
// Groups of consonants that are never cut (« ta-ble », « ca-pri-ce »).
const INSEPARABLE = new Set(["bl", "br", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "pl", "pr", "tr", "vr", "ch", "ph", "th", "gn"]);

/**
 * Approximate split into written syllables (school method, close to the spoken one).
 * Returns for each character of the text the number of its syllable (-1 outside letters).
 */
export function syllableIndexes(text, lang = "fr") {
  if (lang === "en") return englishSyllableIndexes(text);
  const chars = Array.from(text.toLocaleLowerCase("fr-FR"));
  const out = new Array(chars.length).fill(-1);
  let syl = 0;
  let i = 0;
  while (i < chars.length) {
    if (!isLetter(chars[i])) { i++; continue; }
    // A word: a run of letters (the apostrophe and the hyphen cut the word).
    let j = i;
    while (j < chars.length && isLetter(chars[j])) j++;
    const w = chars.slice(i, j);
    // « u » after q, and after g before e/i, counts as a consonant.
    const vowel = w.map((c, k) => isVowel(c) && !(c === "u" && (w[k - 1] === "q" || (w[k - 1] === "g" && "eéèêiî".includes(w[k + 1] || "")))));
    // Vowel nuclei: runs of vowels.
    const nuclei = [];
    for (let k = 0; k < w.length; k++) {
      if (vowel[k] && (k === 0 || !vowel[k - 1])) nuclei.push([k, k]);
      if (vowel[k]) nuclei[nuclei.length - 1][1] = k;
    }
    // A final « e » after a consonant (« ta-ble ») stays a syllable; without a nucleus, a single block.
    const cuts = [];
    for (let n = 0; n + 1 < nuclei.length; n++) {
      const a = nuclei[n][1] + 1;      // first consonant between the two nuclei
      const b = nuclei[n + 1][0];      // start of the next nucleus
      const len = b - a;
      if (len <= 1) { cuts.push(a); continue; }
      const last2 = w.slice(b - 2, b).join("");
      if (len === 2) cuts.push(INSEPARABLE.has(last2) ? a : a + 1);
      else cuts.push(INSEPARABLE.has(last2) ? b - 2 : b - 1);
    }
    let k = 0;
    for (let p = 0; p < w.length; p++) {
      if (k < cuts.length && p === cuts[k]) { syl++; k++; }
      out[i + p] = syl;
    }
    syl++;
    i = j;
  }
  return out;
}

// --- English syllables (phonics rules as taught in English schools) ---------------------------------
// E.g. "rab-bit", "ti-ger", "ap-ple", "farm-er": approximate, but consistent, as in French.
const EN_VOWELS = "aeiou";
// Consonants that are never separated: they stay with the syllable before ("moth-er", "chick-en")…
const EN_KEEP_LEFT = ["tch", "ck", "ch", "sh", "th", "ng", "gh", "x"];
// …or with the one after ("dol-phin", "some-where").
const EN_KEEP_RIGHT = ["ph", "wh", "qu"];
// Groups that start a syllable ("hun-dred", "mon-ster").
const EN_BLENDS = new Set(["bl", "br", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "pl", "pr", "sc", "sk", "sl", "sm", "sn", "sp", "st", "sw", "tr", "tw", "str", "spr", "scr"]);
// Vowels that follow each other but are read separately ("li-on", "gi-ant").
const EN_HIATUS = new Set(["io", "ia", "eo", "ua", "uo"]);

// Common words where the vowel before a single consonant stays short ("sev-en", not "se-ven").
const EN_SYLLABLE_WORDS = Object.fromEntries(["sev-en", "el-e-phant", "jan-u-ar-y", "sat-ur-day", "lem-on", "rob-in", "riv-er",
  "nev-er", "ev-er-y", "plan-et", "drag-on", "cab-in", "sev-en-ty", "e-lev-en", "met-al", "pan-ic", "lim-it", "vis-it",
  "fam-i-ly", "an-i-mal", "pres-ent", "cam-el", "wag-on", "shad-ow", "wid-ow", "lev-el", "mod-el", "hab-it"]
  .map((s) => [s.replace(/-/g, ""), s]));

/** Splits an English word (lowercase letters): positions where a new syllable starts. */
function englishCuts(w) {
  const known = EN_SYLLABLE_WORDS[w.join("")];
  if (known) {
    const cuts = [];
    let k = 0;
    for (const ch of known) { if (ch === "-") cuts.push(k); else k++; }
    return cuts;
  }
  const n = w.length;
  const vowel = w.map((c, k) => EN_VOWELS.includes(c) || (c === "y" && k > 0 && !EN_VOWELS.includes(w[k - 1])));
  // "u" after "q" is read with it.
  w.forEach((c, k) => { if (c === "u" && w[k - 1] === "q") vowel[k] = false; });
  // Silent final "e": "cake", "five" (but "the", "me" keep their only vowel).
  const consLe = n >= 3 && w[n - 1] === "e" && w[n - 2] === "l" && !vowel[n - 3];
  if (n >= 3 && w[n - 1] === "e" && !vowel[n - 2] && !consLe && vowel.slice(0, n - 2).some(Boolean)) vowel[n - 1] = false;
  // Nuclei: runs of vowels, cut between two vowels that are read separately.
  const nuclei = [];
  for (let k = 0; k < n; k++) {
    if (!vowel[k]) continue;
    if (k > 0 && vowel[k - 1] && !EN_HIATUS.has(w[k - 1] + w[k])) nuclei[nuclei.length - 1][1] = k;
    else nuclei.push([k, k]);
  }
  const cuts = [];
  for (let i = 0; i + 1 < nuclei.length; i++) {
    let a = nuclei[i][1] + 1; // first consonant after the nucleus
    const b = nuclei[i + 1][0];
    // "r" after a vowel stays with it: "far-mer", "bird-ie".
    if (a < b && w[a] === "r") a++;
    const cl = w.slice(a, b).join("");
    if (!cl.length) { cuts.push(b); continue; }
    // Consonant + final "le": "ta-ble", "ap-ple", "can-dle".
    if (consLe && i + 1 === nuclei.length - 1) { cuts.push(Math.max(a, b - 2)); continue; }
    const left = EN_KEEP_LEFT.find((g) => cl.startsWith(g));
    if (left) { cuts.push(a + left.length); continue; }
    const right = EN_KEEP_RIGHT.find((g) => cl.endsWith(g));
    if (right && cl.length >= right.length) { cuts.push(b - right.length); continue; }
    if (cl.length === 1) { cuts.push(a); continue; }           // "ti-ger", "ba-by"
    if (cl.length === 2 || EN_BLENDS.has(cl.slice(1))) { cuts.push(a + 1); continue; } // "rab-bit", "hun-dred"
    cuts.push(b - 1);                                            // "sand-wich", "hand-bag"
  }
  return cuts;
}

function englishSyllableIndexes(text) {
  const chars = Array.from(String(text).toLocaleLowerCase("en-GB"));
  const out = new Array(chars.length).fill(-1);
  let syl = 0;
  let i = 0;
  while (i < chars.length) {
    if (!isLetter(chars[i])) { i++; continue; }
    let j = i;
    while (j < chars.length && isLetter(chars[j])) j++;
    const cuts = englishCuts(chars.slice(i, j));
    let k = 0;
    for (let p = i; p < j; p++) {
      if (k < cuts.length && p - i === cuts[k]) { syl++; k++; }
      out[p] = syl;
    }
    syl++;
    i = j;
  }
  return out;
}

/** Letters that get mixed up (mirror or similar shape): each has its colour. */
const MIRROR = { b: "mir-b", d: "mir-d", p: "mir-p", q: "mir-q", m: "mir-m", n: "mir-n" };
export const mirrorClass = (ch) => MIRROR[ch.toLocaleLowerCase("fr-FR")] || "";

const CONFUSABLE = {
  b: "dpq", d: "bpq", p: "qbd", q: "pbd", m: "nu", n: "mu", u: "nv", v: "uf", f: "tv", t: "fl",
  s: "zc", z: "s", c: "sk", k: "c", g: "jq", j: "g", a: "oe", e: "ai", i: "el", o: "au", l: "it", r: "l",
};
/** Extra letters for the advanced level: mostly letters that get mixed up with those of the word. */
export function decoyLetters(word, count, lang = "fr") {
  const letters = Array.from(word.toLocaleLowerCase("fr-FR")).filter(isLetter);
  const pool = [];
  for (const c of letters) for (const x of CONFUSABLE[c] || "") pool.push(x);
  const alphabet = lang === "en" ? "abcdefghijklmnoprstuvwy" : "abcdefghijlmnopqrstuvz";
  const out = [];
  for (let n = 0; n < count; n++) {
    const fromPool = pool.length && Math.random() < 0.7;
    out.push(fromPool ? pool[Math.floor(Math.random() * pool.length)] : alphabet[Math.floor(Math.random() * alphabet.length)]);
  }
  return out;
}

/** Applies a child's settings to the page (font, size, background, colours). */
export function applyChildSettings(settings) {
  const b = document.body;
  [...b.classList].filter((c) => /^(font|size|theme)-/.test(c) || ["mirror-on", "syll-on", "gph-on", "spacing-on", "calm"].includes(c)).forEach((c) => b.classList.remove(c));
  lowercase = !!(settings && settings.lowercase);
  // The child's language (set in their page), otherwise the device's.
  setLang((settings && settings.lang) || deviceLang());
  if (!settings) return;
  if (settings.calm) b.classList.add("calm");
  b.classList.add("font-" + settings.font, "size-" + settings.size, "theme-" + settings.theme);
  if (settings.mirror_colors) b.classList.add("mirror-on");
  if (settings.syllables) b.classList.add("syll-on");
  if (settings.graphemes) b.classList.add("gph-on");
  if (settings.spacing) b.classList.add("spacing-on");
}

/**
 * Length of the article at the start of the word (« la girafe » -> 3, « l'école » -> 2, "an apple" -> 3), 0 otherwise.
 * In the game, the article is displayed ready-made: the child only builds the noun.
 */
export function articleLength(text, lang = "fr") {
  const re = lang === "en" ? /^(?:the|an|a)\s+/iu : /^(?:(?:le|la|les|un|une|des)\s+|l['’](?=\p{L}))/iu;
  const m = re.exec(text || "");
  if (!m) return 0;
  // Don't handle « la » alone or a word with no noun after it.
  return Array.from(m[0]).length < Array.from(text.trim()).length ? Array.from(m[0]).length : 0;
}

// ---------------------------------------------------------------------------
// "Right word out of 3": plausible mistakes (never the right word)
// ---------------------------------------------------------------------------
const SOUND_SWAPS = [
  ["an", "en"], ["en", "an"], ["ain", "in"], ["ein", "in"], ["in", "ain"], ["eau", "o"], ["au", "o"], ["o", "au"],
  ["é", "er"], ["er", "é"], ["è", "ai"], ["ai", "è"], ["ê", "è"], ["ph", "f"], ["f", "ph"], ["ss", "s"], ["c", "k"],
  ["qu", "k"], ["ge", "je"], ["g", "j"], ["j", "g"], ["m", "n"], ["n", "m"], ["t", "d"], ["d", "t"], ["f", "v"],
  ["v", "f"], ["ç", "ss"], ["s", "z"], ["z", "s"], ["oi", "oa"], ["ou", "o"], ["gn", "ni"], ["ill", "y"], ["y", "ill"],
];
/* In English: the sounds that are spelt in several ways ("ee" / "ea", "ai" / "ay"…). */
const EN_SOUND_SWAPS = [
  ["ee", "ea"], ["ea", "ee"], ["ai", "ay"], ["ay", "ai"], ["oa", "ow"], ["ow", "ou"], ["ou", "ow"], ["oo", "u"],
  ["igh", "i"], ["ck", "k"], ["k", "ck"], ["c", "k"], ["ph", "f"], ["sh", "ch"], ["ch", "sh"], ["th", "f"],
  ["ar", "a"], ["er", "ur"], ["ir", "ur"], ["or", "aw"], ["y", "i"], ["i", "y"], ["s", "z"], ["wh", "w"], ["kn", "n"],
  ["wr", "r"], ["mb", "m"], ["ie", "ei"], ["u", "oo"], ["e", "i"], ["a", "e"],
];
const MIRRORS = { b: "d", d: "b", p: "q", q: "p" };

/** n misspelt variants of a word: similar sound, mirror letter, swapped letters, doubled or forgotten letter. */
export function wordDistractors(text, n, lang = "fr") {
  const art = articleLength(text, lang);
  const head = text.slice(0, art), noun = text.slice(art);
  const out = new Set();
  const add = (v) => { if (v && v !== noun && /\p{L}/u.test(v)) out.add(head + v); };
  for (const [from, to] of lang === "en" ? EN_SOUND_SWAPS : SOUND_SWAPS) {
    let i = noun.indexOf(from, 1);
    if (i < 0 && from.length > 1) i = noun.indexOf(from);
    if (i >= 0) add(noun.slice(0, i) + to + noun.slice(i + from.length));
  }
  Array.from(noun).forEach((ch, i) => { if (MIRRORS[ch]) add(noun.slice(0, i) + MIRRORS[ch] + noun.slice(i + 1)); });
  for (let i = 1; i < noun.length - 1; i++) {
    if (noun[i] !== noun[i + 1] && /\p{L}/u.test(noun[i]) && /\p{L}/u.test(noun[i + 1])) add(noun.slice(0, i) + noun[i + 1] + noun[i] + noun.slice(i + 2));
  }
  for (let i = 1; i < noun.length; i++) {
    if (noun[i] === noun[i - 1]) add(noun.slice(0, i) + noun.slice(i + 1)); // « ballon » -> « balon »
    else if (/[lmnrst]/.test(noun[i]) && /[aeiouéèy]/.test(noun[i - 1] || "")) add(noun.slice(0, i) + noun[i] + noun.slice(i)); // « tomate » -> « tommate »
  }
  if (/[dtsxpe]$/.test(noun) && noun.length > 3) add(noun.slice(0, -1)); // forgotten final silent letter ("cake" -> "cak")
  const pool = shuffle([...out]);
  // Variety: at most one variant for each difference in length, then the rest.
  return pool.slice(0, n).length === n ? pool.slice(0, n) : [...pool, ...[noun + "e", noun + "s"].map((v) => head + v)].slice(0, n);
}

/** Stickers: one per day the child played (playing regularly, with no score or lost streak). */
export const STICKERS = ["🦊", "🐼", "🦁", "🐸", "🐯", "🐨", "🦄", "🐙", "🐧", "🐶", "🐱", "🦖", "🐢", "🦋", "🐝", "🐬", "🦉", "🐰",
  "🌈", "⭐", "🚀", "🎈", "🍓", "🍉", "🌻", "🍀", "⚽", "🎸", "🏰", "🚂", "🦒", "🐘", "🦔", "🐳", "🦜", "🌙", "🍩", "🎨", "🧸", "🏆"];
export const stickerFor = (k) => STICKERS[k % STICKERS.length];

/**
 * Names put together by the server, in French: « Mission du jour », « Calculs du jour », « Dictée · série 1/2 », « Dictée · étape 2/3 »,
 * « Mots à revoir », « Mission supprimée ». The name picked by the adult stays as is, the rest is translated.
 */
export function serverLabel(name) {
  const s = String(name || "");
  if (["Mission du jour", "Calculs du jour", "Mots à revoir", "Série", "Mission supprimée"].includes(s)) return t(s);
  return s
    .replace(/^(?:Mission|Calculs) du jour(?= · |$)/, (m) => t(m))
    .replace(/ · série (\d+)\/(\d+)/g, (m, k, n) => " · " + t("série {k}/{n}", { k, n }))
    .replace(/ · étape (\d+)\/(\d+)/g, (m, k, n) => " · " + t("étape {k}/{n}", { k, n }));
}

/** A size in MB, in the interface language: « 3,2 Mo ». */
export const megas = (bytes) => t("{n} Mo", { n: (bytes / 1048576).toLocaleString(locale(), { maximumFractionDigits: bytes < 10485760 ? 1 : 0 }) });
/** Space taken: a bar, with its value for screen readers. */
export function spaceBar(used, max, label) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  return el("div", { className: "bar space-bar", role: "progressbar", "aria-label": label, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) },
    el("span", { className: "bar-fill", style: `width:${used ? Math.max(1, pct) : 0}%` }));
}

/** Mission types: icon and name. */
export const KINDS = {
  spell: { icon: "🔤", get label() { return t("Recomposer le mot"); }, group: "words" },
  missing: { icon: "🧩", get label() { return t("Lettres manquantes"); }, group: "words" },
  choose: { icon: "👀", get label() { return t("Le bon mot parmi 3"); }, group: "words" },
  syllables: { icon: "🧱", get label() { return t("Assembler les syllabes"); }, group: "words" },
  write: { icon: "✍️", get label() { return t("Écrire le mot"); }, group: "words" },
  mult: { icon: "✖️", get label() { return t("Tables de multiplication"); }, group: "maths" },
  calc: { icon: "➕", get label() { return t("Additions et soustractions"); }, group: "maths" },
  path: { icon: "📚", get label() { return t("Parcours en étapes"); }, group: "words" },
  order: { icon: "🧵", get label() { return t("Remettre la phrase en ordre"); }, group: "phrases" },
  homophones: { icon: "🔀", get label() { return t("Choisir le mot (a ou à)"); }, group: "phrases" },
  read: { icon: "📖", get label() { return t("Lire un texte"); }, group: "reading" },
};

/** Activities possible for a path's step, from the most helped to the hardest. */
export const STEP_KINDS = ["choose", "syllables", "missing", "spell", "write"];
/** Path offered by default: recognise the word, complete it, then write it in full. */
export const DEFAULT_STEPS = [{ kind: "choose", level: "help" }, { kind: "missing", level: "help" }, { kind: "spell", level: "normal" }];

/** Kinds of activities, to sort them by type when choosing the activity. */
export const KIND_GROUPS = { get words() { return t("Mots"); }, get phrases() { return t("Phrases"); }, get reading() { return t("Lecture"); }, get maths() { return t("Maths"); } };

/** Pictures of the child's code (same order as PICTURE_ALPHABET on the server side). */
export const PICTURES = [
  ["🐶", "chien"], ["🐱", "chat"], ["🐰", "lapin"], ["🦊", "renard"], ["🐻", "ours"], ["🐼", "panda"], ["🐸", "grenouille"], ["🐵", "singe"],
  ["🦁", "lion"], ["🐷", "cochon"], ["🐮", "vache"], ["🐔", "poule"], ["🐟", "poisson"], ["🦋", "papillon"], ["🐢", "tortue"], ["🐘", "éléphant"],
];
export const PICTURE_LETTERS = "ABCDEFGHJKMNPRST";
/** Number of pictures in a child's code. */
export const PICTURE_COUNT = 5;
/** « IMGACKTB » -> the 5 pictures, or null if it is not a picture code. */
export function pictureCode(code) {
  const m = /^IMG([A-HJKMNPRST]{4,5})$/.exec(code || "");
  return m ? Array.from(m[1], (c) => PICTURES[PICTURE_LETTERS.indexOf(c)]) : null;
}

/**
 * Confirmation window in the app's colours (in place of the browser's confirm()).
 * Returns a promise: true if the person confirms, false otherwise (Cancel, Escape or a click outside).
 */
export function askConfirm(message, { ok = t("Confirmer"), cancel = t("Annuler"), danger = false, title = "", check = "" } = {}) {
  return new Promise((resolve) => {
    const overlay = el("div", { className: "overlay confirm-overlay", role: "alertdialog", "aria-modal": "true", "aria-labelledby": title ? "confirm-title confirm-msg" : "confirm-msg" });
    let release = () => {};
    const close = (answer) => {
      document.removeEventListener("keydown", onKey);
      release();
      overlay.remove();
      resolve(answer);
    };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); close(false); } };
    const no = el("button", { type: "button", className: "btn btn-ghost confirm-cancel", textContent: cancel, onclick: () => close(false) });
    const yes = el("button", { type: "button", className: "btn confirm-ok " + (danger ? "btn-del" : "btn-go"), textContent: ok, onclick: () => close(box && box.checked ? "checked" : true) });
    const box = check ? el("input", { type: "checkbox" }) : null;
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(false); });
    overlay.append(el("div", { className: "card confirm-box" },
      title ? el("h2", { id: "confirm-title", textContent: title }) : null,
      el("p", { id: "confirm-msg", className: "confirm-msg", textContent: message }),
      box ? el("label", { className: "check" }, box, el("span", { textContent: check })) : null,
      el("div", { className: "confirm-actions" }, cancel ? no : null, yes)));
    document.body.append(overlay);
    document.addEventListener("keydown", onKey);
    // The focus goes to "Cancel": pressing Enter by reflex does not start an action that can't be undone.
    release = trapFocus(overlay, danger && cancel ? no : yes);
  });
}
