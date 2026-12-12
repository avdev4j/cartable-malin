/* Sons en blocs : découpe d'un mot en graphèmes, les lettres qui font un son ensemble (« ou », « ch », « eau »).
   Chaque graphème reçoit un son simple (« ou », « an », « è »…), qui sert à colorer le son travaillé dans la mission.
   Ce sont des règles d'école, pas un dictionnaire : quelques mots sortent du lot (« chorale », « femme »).
   Fichier partagé par la page et les tests. */

const LETTER = /\p{L}/u;
const isLetter = (ch) => LETTER.test(ch);
const lower = (ch) => ch.toLocaleLowerCase("fr-FR");

// ---------------------------------------------------------------------------
// Français
// ---------------------------------------------------------------------------
const FR_VOWELS = "aeiouyàâäéèêëîïôöùûüœæ";
const isV = (c) => !!c && FR_VOWELS.includes(c);
const VOWEL_SOUNDS = new Set(["a", "e", "é", "è", "i", "o", "u", "ou", "on", "an", "in", "oin", "eu", "wa"]);
const SOFT = "eéèêëiîïy"; // c et g deviennent « s » et « j » devant ces lettres
// Groupes de consonnes qui commencent une syllabe : « e » devant eux reste un « e » (« le-vrier », « se-cret »).
const ONSETS = new Set(["bl", "br", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "pl", "pr", "tr", "vr", "ch", "ph", "th", "gn"]);
// Mots où « ill » se lit « il » : « i » puis « ll ».
const ILL_AS_IL = /^(ville|villes|village|villages|mille|milles|million|millions|milliard|milliards|tranquille|tranquilles|lille)$/;

/** Découpe d'un mot français (lettres en minuscules) : [{ start, end, sound }] (positions dans le mot, fin incluse). */
function frenchUnits(w, mute) {
  const units = [];
  const c = (k) => w[k] || "";
  const at = (k, s) => w.startsWith(s, k) && ![...Array(s.length).keys()].some((d) => mute(k + d));
  // « an », « on », « in »… se lisent en un son si la lettre d'après n'est ni une voyelle, ni un autre n ou m.
  const nasal = (k) => !isV(c(k)) && c(k) !== "n" && c(k) !== "m" && c(k) !== "h";
  // « ai », « ei », « oui »… : le « i » reste libre s'il commence « ill » ou « il » final (« paille », « soleil »).
  const iTaken = (k) => w.startsWith("ill", k) || (w.startsWith("il", k) && k + 2 === w.length);
  let i = 0;
  const push = (len, sound) => { units.push({ start: i, end: i + len - 1, sound }); i += len; };
  while (i < w.length) {
    if (mute(i)) { push(1, ""); continue; }
    const x = c(i);
    const prev = units.length ? w[units[units.length - 1].end] : "";
    // --- « ill » et « il » (le son « ill ») ---
    if (x === "i" && at(i, "ill") && !ILL_AS_IL.test(w)) { push(3, "ill"); continue; }
    if (x === "i" && at(i, "il") && i + 2 === w.length && isV(prev)) { push(2, "ill"); continue; }
    // --- Voyelles de trois lettres ---
    if (at(i, "eau")) { push(3, "o"); continue; }
    if (at(i, "oeu") || at(i, "œu")) { push(at(i, "oeu") ? 3 : 2, "eu"); continue; }
    if ((at(i, "ain") || at(i, "aim") || at(i, "ein") || at(i, "eim")) && nasal(i + 3)) { push(3, "in"); continue; }
    if (at(i, "oin") && nasal(i + 3)) { push(3, "oin"); continue; }
    // --- Voyelles de deux lettres ---
    if (at(i, "ou") || at(i, "où") || at(i, "oû")) { push(2, "ou"); continue; }
    if ((at(i, "oi") || at(i, "oî")) && !iTaken(i + 1)) { push(2, "wa"); continue; }
    if (at(i, "oy")) { push(2, "wa"); continue; }
    if (at(i, "au")) { push(2, "o"); continue; }
    if ((at(i, "ai") || at(i, "aî") || at(i, "ei")) && !iTaken(i + 1)) { push(2, "è"); continue; }
    if (at(i, "eu") || at(i, "eû")) { push(2, "eu"); continue; }
    if (at(i, "œ")) { push(1, "eu"); continue; }
    if ((at(i, "an") || at(i, "am")) && nasal(i + 2)) { push(2, "an"); continue; }
    if ((at(i, "en") || at(i, "em")) && nasal(i + 2)) {
      // « chien », « moyen », « européen » : « en » après i, y ou é se lit « in ».
      const sound = at(i, "en") && "iyé".includes(prev) && prev ? "in" : "an";
      push(2, sound); continue;
    }
    if ((at(i, "on") || at(i, "om")) && nasal(i + 2)) { push(2, "on"); continue; }
    if ((at(i, "in") || at(i, "im") || at(i, "yn") || at(i, "ym")) && nasal(i + 2)) { push(2, "in"); continue; }
    if ((at(i, "un") || at(i, "um")) && nasal(i + 2)) { push(2, "in"); continue; }
    if (at(i, "ez") && i + 2 === w.length) { push(2, "é"); continue; }
    // --- Voyelles d'une lettre ---
    if (x === "é") { push(1, "é"); continue; }
    if ("èêë".includes(x)) { push(1, "è"); continue; }
    if (x === "e") {
      let k = i + 1;
      while (k < w.length && mute(k)) k++;
      if (k === w.length) {
        // « pie(d) », « ne(z) », « e(t) » : un « e » suivi de consonnes muettes se lit « é » ; tout seul à la fin, il est muet.
        // Mais « ils chante(nt) », « des pomme(s) » : le « e » reste muet.
        const after = w.slice(i + 1);
        if (!after && !units.some((u) => VOWEL_SOUNDS.has(u.sound))) { push(1, "e"); continue; } // « le », « je », « que »
        push(1, after && !/^(s|es|nt|ent)$/.test(after) && /[^e]/.test(after) ? "é" : ""); continue;
      }
      if (iTaken(i + 1)) { push(1, "è"); continue; } // « soleil », « abeille »
      const n1 = c(i + 1), n2 = c(i + 2);
      const twoCons = n1 && !isV(n1) && n2 && !isV(n2) && !ONSETS.has(n1 + n2);
      const lastCons = n1 && !isV(n1) && i + 2 === w.length && n1 !== "s";
      push(1, n1 === "x" || twoCons || lastCons ? "è" : "e"); continue;
    }
    if ("aàâä".includes(x)) { push(1, "a"); continue; }
    if ("iîïy".includes(x)) { push(1, "i"); continue; }
    if ("oôö".includes(x)) { push(1, "o"); continue; }
    if ("uûüù".includes(x)) { push(1, "u"); continue; }
    // --- Consonnes ---
    if (at(i, "ch")) { push(2, "ch"); continue; }
    if (at(i, "ph")) { push(2, "f"); continue; }
    if (at(i, "th")) { push(2, "t"); continue; }
    if (at(i, "gn")) { push(2, "gn"); continue; }
    if (at(i, "qu")) { push(2, "k"); continue; }
    if (at(i, "gu") && SOFT.includes(c(i + 2)) && c(i + 2)) { push(2, "g"); continue; }
    if (at(i, "ge") && "aoâô".includes(c(i + 2)) && c(i + 2)) { push(2, "j"); continue; }
    if (at(i, "ck")) { push(2, "k"); continue; }
    if (at(i, "sh")) { push(2, "ch"); continue; }
    if (at(i, "ss")) { push(2, "s"); continue; }
    if (x === c(i + 1) && "bdflmnprtz".includes(x) && !mute(i + 1)) { push(2, x); continue; }
    if (x === "c") { push(1, SOFT.includes(c(i + 1)) && c(i + 1) ? "s" : "k"); continue; }
    if (x === "ç") { push(1, "s"); continue; }
    if (x === "g") { push(1, SOFT.includes(c(i + 1)) && c(i + 1) ? "j" : "g"); continue; }
    if (x === "s") { push(1, isV(prev) && isV(c(i + 1)) ? "z" : "s"); continue; }
    if (x === "t" && at(i, "tion") && i > 0) { push(1, "s"); continue; }
    if (x === "x") { push(1, "ks"); continue; }
    if (x === "h") { push(1, ""); continue; }
    push(1, x);
  }
  return units;
}

// ---------------------------------------------------------------------------
// Anglais (phonics des classes anglaises)
// ---------------------------------------------------------------------------
const EN_PATTERNS = [
  ["tch", "ch"], ["igh", "igh"], ["dge", "j"], ["air", "air"], ["ear", "ear"], ["eer", "ear"],
  ["sh", "sh"], ["ch", "ch"], ["th", "th"], ["ph", "f"], ["wh", "w"], ["ck", "k"], ["ng", "ng"], ["qu", "qu"],
  ["ee", "ee"], ["ea", "ee"], ["ai", "ai"], ["ay", "ai"], ["oa", "oa"], ["oo", "oo"], ["ou", "ow"], ["ow", "ow"],
  ["oi", "oi"], ["oy", "oi"], ["ar", "ar"], ["er", "er"], ["ir", "er"], ["ur", "er"], ["or", "or"], ["aw", "or"],
  ["au", "or"], ["ew", "oo"], ["ue", "oo"],
];
function englishUnits(w, mute) {
  const units = [];
  let i = 0;
  const free = (k, len) => ![...Array(len).keys()].some((d) => mute(k + d));
  while (i < w.length) {
    if (mute(i)) { units.push({ start: i, end: i, sound: "" }); i++; continue; }
    const p = EN_PATTERNS.find(([s]) => w.startsWith(s, i) && free(i, s.length));
    if (p) { units.push({ start: i, end: i + p[0].length - 1, sound: p[1] }); i += p[0].length; continue; }
    const x = w[i];
    if (x === w[i + 1] && "bdfglmnprstz".includes(x) && free(i, 2)) { units.push({ start: i, end: i + 1, sound: x }); i += 2; continue; }
    // « e » final après une consonne (« cake ») : il ne se lit pas.
    // Mais « he », « she », « the » : sans autre voyelle avant, il se lit.
    const sound = x === "e" && i === w.length - 1 && i > 1 && !"aeiou".includes(w[i - 1]) && /[aeiouy]/.test(w.slice(0, i - 1)) ? "" : x;
    units.push({ start: i, end: i, sound });
    i++;
  }
  return units;
}

// ---------------------------------------------------------------------------
// Découpe d'un texte entier (« la poule », « l'oiseau »)
// ---------------------------------------------------------------------------
/**
 * Graphèmes d'un texte. Renvoie { unit, units } :
 * - units : [{ start, end, text, sound }], positions en caractères du texte (fin incluse) ;
 * - unit : pour chaque caractère, le numéro de son graphème (-1 hors lettres).
 * silent : positions des lettres muettes (chacune est un graphème à part, sans son).
 * joins : découpe corrigée par l'adulte, les positions des lettres reliées à la suivante (null : découpe automatique).
 */
export function graphemes(text, lang = "fr", silent = [], joins = null) {
  if (Array.isArray(joins)) return manualGraphemes(text, lang, silent, joins);
  const chars = Array.from(String(text || ""));
  const unit = new Array(chars.length).fill(-1);
  const units = [];
  const mutes = new Set(silent || []);
  let i = 0;
  while (i < chars.length) {
    if (!isLetter(chars[i])) { i++; continue; }
    let j = i;
    while (j < chars.length && isLetter(chars[j])) j++;
    const w = chars.slice(i, j).map(lower).join("");
    const base = i;
    const found = (lang === "en" ? englishUnits : frenchUnits)(w, (k) => mutes.has(base + k));
    for (const u of found) {
      const start = base + u.start, end = base + u.end;
      for (let k = start; k <= end; k++) unit[k] = units.length;
      units.push({ start, end, text: chars.slice(start, end + 1).join(""), sound: u.sound });
    }
    i = j;
  }
  return { unit, units };
}

/** Découpe corrigée : les blocs suivent les lettres reliées ; le son d'un bloc est celui que les règles lui donnent seul. */
function manualGraphemes(text, lang, silent, joins) {
  const chars = Array.from(String(text || ""));
  const unit = new Array(chars.length).fill(-1);
  const units = [];
  const linked = new Set(joins);
  const mutes = new Set(silent || []);
  // Un bloc que la découpe automatique avait aussi garde son son (lu dans le mot) ; sinon, son son tout seul.
  const auto = new Map(graphemes(text, lang, silent).units.map((u) => [`${u.start}-${u.end}`, u.sound]));
  for (let i = 0; i < chars.length; i++) {
    if (!isLetter(chars[i])) continue;
    const start = i;
    while (linked.has(i) && i + 1 < chars.length && isLetter(chars[i + 1])) i++;
    const piece = chars.slice(start, i + 1).join("");
    let sound = auto.get(`${start}-${i}`) ?? "";
    if (!auto.has(`${start}-${i}`) && !(start === i && mutes.has(start))) {
      const alone = graphemes(piece, lang).units;
      sound = alone.length === 1 ? alone[0].sound : "";
    }
    for (let k = start; k <= i; k++) unit[k] = units.length;
    units.push({ start, end: i, text: piece, sound });
  }
  return { unit, units };
}

/** Lettres reliées à la suivante dans une découpe (pour partir de la découpe automatique et la corriger). */
export function joinsOf(units) {
  const out = [];
  for (const u of units) for (let k = u.start; k < u.end; k++) out.push(k);
  return out;
}

// ---------------------------------------------------------------------------
// Son travaillé dans la mission (d'après les tags « son ou », « sound sh »…)
// ---------------------------------------------------------------------------
const FR_TARGETS = {
  "son ou": ["ou"], "son on": ["on"], "son an/en": ["an"], "son an": ["an"], "son en": ["an"], "son in": ["in", "oin"],
  "son oi": ["wa"], "son ch": ["ch"], "son gn": ["gn"], "son au/eau": ["o"], "son o": ["o"], "son è": ["è"],
  "son é": ["é"], "son s/ç": ["s"], "son s": ["s"], "son g/j": ["g", "j"], "son ill": ["ill"], "son eu": ["eu"],
  "son oin": ["oin"], "son f": ["f"], "son j": ["j"], "son g": ["g"], "son z": ["z"],
};
const EN_TARGETS = {
  "sound sh": ["sh"], "sound ch": ["ch"], "sound th": ["th"], "sound ee": ["ee"], "sound ai": ["ai"], "sound igh": ["igh"],
  "sound oo": ["oo"], "sound ow": ["ow"], "sound ar": ["ar"], "sound oa": ["oa"], "sound oi": ["oi"], "sound or": ["or"],
  "sound er": ["er"], "sound air": ["air"], "sound ear": ["ear"], "sound ng": ["ng"],
};
const tagKey = (t) => String(t || "").normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");

/** Sons à colorer pour une liste de mots : le tag de son que porte au moins la moitié des mots. [] s'il n'y en a pas. */
export function targetSounds(words) {
  const list = (words || []).filter((w) => w && Array.isArray(w.tags));
  if (!list.length) return [];
  const counts = new Map();
  for (const w of list) {
    for (const tag of new Set(w.tags.map(tagKey))) {
      const sounds = FR_TARGETS[tag] || EN_TARGETS[tag];
      if (sounds) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  let best = null;
  for (const [tag, n] of counts) if (!best || n > best[1]) best = [tag, n];
  if (!best || best[1] * 2 < list.length) return [];
  return FR_TARGETS[best[0]] || EN_TARGETS[best[0]];
}
