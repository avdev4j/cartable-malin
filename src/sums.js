/* Calculs des missions : tables de multiplication (avec ou sans nombre qui manque), additions et soustractions. */

/** Missions de calcul : tables, additions et soustractions. */
export const isSums = (kind) => kind === "mult" || kind === "calc";

/** Façons de jouer un calcul, toujours dans cet ordre : construire les groupes, trouver parmi 3, écrire le résultat. */
export const MULT_STEPS = ["build", "choose", "type"];
/** Nombres de calculs proposés, et jusqu'où va le second nombre (10 : pas plus haut que 4 × 10). */
export const MULT_COUNTS = [3, 5, 10, 15, 20, 30];
export const MULT_MAX = [5, 10, 12];
/** Additions et soustractions : opérations, et plus grand nombre du calcul. */
export const SUM_OPS = ["add", "sub"];
export const SUM_MAX = [10, 20, 50, 100];

const SIGN = { x: "×", "+": "+", "-": "−" };
const RESULT = { x: (a, b) => a * b, "+": (a, b) => a + b, "-": (a, b) => a - b };

/** Un identifiant de calcul (« mult:7x8 », « calc:7+5 », « calc:12-5 ») : { op, a, b }, ou null s'il ne vient pas de l'app. */
export function parseSum(id) {
  const m = /^(mult|calc):([1-9]\d{0,2})([x+-])([1-9]\d{0,2})$/.exec(String(id || ""));
  if (!m || (m[1] === "mult") !== (m[3] === "x")) return null;
  const op = m[3], a = +m[2], b = +m[4];
  if (op === "x" ? a > 12 || b > 12 : op === "+" ? a + b > 100 : a > 100 || b >= a) return null;
  return { op, a, b };
}
export const sumId = ({ op, a, b }) => (op === "x" ? `mult:${a}x${b}` : `calc:${a}${op}${b}`);
/** Le calcul tel qu'il est écrit dans l'historique : « 7 × 8 », « 12 − 5 », « 7 × ? = 56 ». */
export const sumText = ({ op, a, b }, hole = false) => (hole && op === "x" ? `${a} × ? = ${a * b}` : `${a} ${SIGN[op]} ${b}`);

/** La question envoyée au jeu. hole (tables seulement) : l'enfant cherche le nombre qui manque, pas le résultat. */
function question(s, hole) {
  const total = RESULT[s.op](s.a, s.b);
  const holed = !!hole && s.op === "x";
  return { id: sumId(s), op: s.op, a: s.a, b: s.b, total, hole: holed, text: String(holed ? s.b : total), prompt: sumText(s),
    asked: holed ? sumText(s, true) : `${sumText(s)} = ?`, solved: `${sumText(s)} = ${total}`, silent: [], has_audio: false, audio_v: 0 };
}

/** Tous les calculs possibles d'une mission. */
function allSums(kind, config) {
  const all = [];
  if (kind === "mult") {
    const tables = Array.isArray(config.tables) && config.tables.length ? config.tables : [2];
    const max = MULT_MAX.includes(config.max) ? config.max : 10;
    for (const a of tables) for (let b = 1; b <= max; b++) all.push({ op: "x", a, b });
    return all;
  }
  const ops = SUM_OPS.filter((o) => (config.ops || []).includes(o));
  const max = SUM_MAX.includes(config.sum_max) ? config.sum_max : 20;
  // Sans retenue : les unités s'ajoutent sans dépasser 9, ou se retirent sans emprunter une dizaine ; pareil pour les dizaines, donc jamais 100. Jusqu'à 10, la question ne se pose pas.
  const plain = config.carry === false && max > 10;
  for (let a = 1; a <= max; a++) {
    if (!ops.length || ops.includes("add")) for (let b = 1; a + b <= max; b++) if (!plain || ((a % 10) + (b % 10) < 10 && a + b < 100)) all.push({ op: "+", a, b });
    if (ops.includes("sub")) for (let b = 1; b < a; b++) if (!plain || (a % 10 >= b % 10 && a < 100)) all.push({ op: "-", a, b });
  }
  return all;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

/** Les calculs d'une partie, tirés au hasard (sans doublon tant que possible), ou la liste fixe des calculs du jour. */
export function sumQuestions(kind, config) {
  if (Array.isArray(config.items)) return config.items.map((s) => question(s, config.hole));
  const count = config.count || 10;
  const all = allSums(kind, config);
  const out = [];
  if (kind === "calc" && config.ops && config.ops.length > 1) {
    // Additions et soustractions : autant des unes que des autres.
    const plus = shuffle(all.filter((s) => s.op === "+")), minus = shuffle(all.filter((s) => s.op === "-"));
    for (let i = 0; out.length < count; i++) { const from = i % 2 ? minus : plus; out.push(from[(i >> 1) % from.length]); }
    shuffle(out);
  }
  while (out.length < count) out.push(...shuffle(all.slice()).slice(0, count - out.length));
  return out.map((s) => question(s, config.hole));
}

export function multSteps(config) {
  const raw = Array.isArray(config.mult_steps) ? config.mult_steps : [config.mult_mode];
  const steps = MULT_STEPS.filter((m) => raw.includes(m));
  return steps.length ? steps : ["choose"];
}

/** Réglages communs aux missions de calcul, vérifiés. wrong(message) refuse la demande. */
export function sumConfig(kind, c, wrong) {
  const raw = Array.isArray(c.mult_steps) ? c.mult_steps : [c.mult_mode || "choose"];
  const hole = kind === "mult" && c.hole === true;
  let steps = MULT_STEPS.filter((m) => raw.includes(m));
  if (!steps.length) wrong("Choisis au moins une façon de jouer");
  // Construire des groupes montre le résultat d'une table : pas pour un nombre qui manque, ni pour une addition.
  if (hole || kind === "calc") steps = steps.filter((m) => m !== "build");
  if (!steps.length) steps = ["choose"];
  const count = MULT_COUNTS.includes(Number(c.count)) ? Number(c.count) : 10;
  if (kind === "calc") {
    const ops = SUM_OPS.filter((o) => Array.isArray(c.ops) && c.ops.includes(o));
    if (!ops.length) wrong("Choisis les additions, les soustractions, ou les deux");
    return { ops, sum_max: SUM_MAX.includes(Number(c.sum_max)) ? Number(c.sum_max) : 20, carry: c.carry !== false, count, mult_mode: steps[0], mult_steps: steps };
  }
  // Tables de multiplication : les tables choisies (1 à 10) et le nombre de questions.
  const tables = Array.isArray(c.tables) ? [...new Set(c.tables.map(Number))].filter((t) => Number.isInteger(t) && t >= 1 && t <= 10).sort((x, y) => x - y) : [];
  if (!tables.length) wrong("Choisis au moins une table");
  const max = MULT_MAX.includes(Number(c.max)) ? Number(c.max) : 10;
  return { tables, count, max, hole, mult_mode: steps[0], mult_steps: steps, mult_order: c.mult_order === "items" ? "items" : "groups" };
}
