/* The missions' sums: times tables (with or without a missing number), additions and subtractions. */

/** Sums missions: tables, additions and subtractions. */
export const isSums = (kind) => kind === "mult" || kind === "calc";

/** Ways to play a sum, always in this order: build the groups, pick out of 3, write the result. */
export const MULT_STEPS = ["build", "choose", "type"];
/** Numbers of sums offered, and how far the second number goes (10: no higher than 4 × 10). */
export const MULT_COUNTS = [3, 5, 10, 15, 20, 30];
export const MULT_MAX = [5, 10, 12];
/** Additions and subtractions: operations, and the sum's largest number. */
export const SUM_OPS = ["add", "sub"];
export const SUM_MAX = [10, 20, 50, 100];

const SIGN = { x: "×", "+": "+", "-": "−" };
const RESULT = { x: (a, b) => a * b, "+": (a, b) => a + b, "-": (a, b) => a - b };

/** A sum's id ("mult:7x8", "calc:7+5", "calc:12-5"): { op, a, b }, or null if it does not come from the app. */
export function parseSum(id) {
  const m = /^(mult|calc):([1-9]\d{0,2})([x+-])([1-9]\d{0,2})$/.exec(String(id || ""));
  if (!m || (m[1] === "mult") !== (m[3] === "x")) return null;
  const op = m[3], a = +m[2], b = +m[4];
  if (op === "x" ? a > 12 || b > 12 : op === "+" ? a + b > 100 : a > 100 || b >= a) return null;
  return { op, a, b };
}
export const sumId = ({ op, a, b }) => (op === "x" ? `mult:${a}x${b}` : `calc:${a}${op}${b}`);
/** The sum as written in the history: « 7 × 8 », « 12 − 5 », « 7 × ? = 56 ». */
export const sumText = ({ op, a, b }, hole = false) => (hole && op === "x" ? `${a} × ? = ${a * b}` : `${a} ${SIGN[op]} ${b}`);

/** The question sent to the game. hole (tables only): the child looks for the missing number, not the result. */
function question(s, hole) {
  const total = RESULT[s.op](s.a, s.b);
  const holed = !!hole && s.op === "x";
  return { id: sumId(s), op: s.op, a: s.a, b: s.b, total, hole: holed, text: String(holed ? s.b : total), prompt: sumText(s),
    asked: holed ? sumText(s, true) : `${sumText(s)} = ?`, solved: `${sumText(s)} = ${total}`, silent: [], has_audio: false, audio_v: 0 };
}

/** All the sums possible in a mission. */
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
  // Without carrying: the ones add up without going past 9, or are taken away without borrowing a ten; same for the tens, so never 100. Up to 10, the question does not arise.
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

/** The sums of a game, drawn at random (without duplicates as far as possible), or the fixed list of today's sums. */
export function sumQuestions(kind, config) {
  if (Array.isArray(config.items)) return config.items.map((s) => question(s, config.hole));
  const count = config.count || 10;
  const all = allSums(kind, config);
  const out = [];
  if (kind === "calc" && config.ops && config.ops.length > 1) {
    // Additions and subtractions: as many of one as of the other.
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

/** Settings common to the sums missions, checked. wrong(message) refuses the request. */
export function sumConfig(kind, c, wrong) {
  const raw = Array.isArray(c.mult_steps) ? c.mult_steps : [c.mult_mode || "choose"];
  const hole = kind === "mult" && c.hole === true;
  let steps = MULT_STEPS.filter((m) => raw.includes(m));
  if (!steps.length) wrong("Choisis au moins une façon de jouer");
  // Building groups shows the result of a table: not for a missing number, nor for an addition.
  if (hole || kind === "calc") steps = steps.filter((m) => m !== "build");
  if (!steps.length) steps = ["choose"];
  const count = MULT_COUNTS.includes(Number(c.count)) ? Number(c.count) : 10;
  if (kind === "calc") {
    const ops = SUM_OPS.filter((o) => Array.isArray(c.ops) && c.ops.includes(o));
    if (!ops.length) wrong("Choisis les additions, les soustractions, ou les deux");
    return { ops, sum_max: SUM_MAX.includes(Number(c.sum_max)) ? Number(c.sum_max) : 20, carry: c.carry !== false, count, mult_mode: steps[0], mult_steps: steps };
  }
  // Times tables: the chosen tables (1 to 10) and the number of questions.
  const tables = Array.isArray(c.tables) ? [...new Set(c.tables.map(Number))].filter((t) => Number.isInteger(t) && t >= 1 && t <= 10).sort((x, y) => x - y) : [];
  if (!tables.length) wrong("Choisis au moins une table");
  const max = MULT_MAX.includes(Number(c.max)) ? Number(c.max) : 10;
  return { tables, count, max, hole, mult_mode: steps[0], mult_steps: steps, mult_order: c.mult_order === "items" ? "items" : "groups" };
}
