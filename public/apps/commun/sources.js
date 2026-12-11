/* Questions des jeux d'arcade de La Récré (La Route… et La Fusée…).
   Une source donne une partie : une liste d'« objets » (un mot ou un calcul), chacun fait d'une ou plusieurs étapes.
   Une étape = un affichage (prompt) et 3 réponses possibles, dont une seule est juste.
   Une appli n'utilise qu'une source : les mots et les calculs ne se mélangent jamais. */

/* Textes en anglais des sources (à ajouter à l'export en de chaque appli). */
export const EN = {
  "{a} plus {b}": "{a} plus {b}",
  "{a} moins {b}": "{a} minus {b}",
  "{a} fois {b}": "{a} times {b}",
  "Quels calculs ?": "Which sums?",
  "➕ Additions": "➕ Additions",
  "➖ Soustractions": "➖ Subtractions",
  "✖️ Tables": "✖️ Times tables",
  "Quelle table ?": "Which table?",
  "Table de {n}": "{n} times table",
  "Toutes les tables": "All the tables",
  "Écoute le calcul": "Listen to the sum",
  "Écoute le mot": "Listen to the word",
  "Lettre {ch}": "Letter {ch}",
  "Lettre {ch} (muette)": "Letter {ch} (silent)",
  "Lettre à trouver": "Letter to find",
  "Pas de mot pour l'instant.": "No words right now.",
};

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// ---------------------------------------------------------------------------
// Calculs : additions et soustractions jusqu'à 20, tables de multiplication.
// ---------------------------------------------------------------------------
const OPS = { add: "+", sub: "−", mult: "×" };

function makeCalc(cfg) {
  if (cfg.op === "sub") { const a = rand(2, 20); const b = rand(1, Math.min(10, a)); return { a, b, r: a - b }; }
  if (cfg.op === "mult") { const a = cfg.table >= 2 && cfg.table <= 10 ? cfg.table : rand(2, 10); const b = rand(1, 10); return { a, b, r: a * b }; }
  const a = rand(1, 10); const b = rand(1, 10); return { a, b, r: a + b };
}

/** 2 mauvaises réponses proches de la bonne (on se trompe souvent de 1, ou d'une ligne de la table). */
function calcDecoys(cfg, c) {
  const near = cfg.op === "mult" ? [c.r - c.a, c.r + c.a, c.r - 1, c.r + 1, c.r + 2] : [c.r - 1, c.r + 1, c.r - 2, c.r + 2, c.r + 10];
  const out = [];
  for (const n of shuffleList(near)) if (n >= 0 && n !== c.r && !out.includes(n) && out.length < 2) out.push(n);
  return out;
}

function shuffleList(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Écran de choix des calculs. Renvoie une promesse avec { op, table }. */
export function chooseCalc(ctx, box, last) {
  const { el, t } = ctx;
  return new Promise((resolve) => {
    const done = (cfg) => resolve(cfg);
    const tables = () => box.replaceChildren(el("div", { className: "card arcade-picker" },
      el("h2", { textContent: t("Quelle table ?") }),
      el("div", { className: "arcade-picker-grid" },
        ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => el("button", {
          type: "button", className: "btn btn-big btn-secondary" + (last && last.op === "mult" && last.table === n ? " current" : ""),
          "aria-label": t("Table de {n}", { n }), textContent: "× " + n, onclick: () => done({ op: "mult", table: n }),
        })),
        el("button", { type: "button", className: "btn btn-big btn-secondary arcade-all", textContent: t("Toutes les tables"), onclick: () => done({ op: "mult", table: 0 }) }))));
    box.replaceChildren(el("div", { className: "card arcade-picker" },
      el("h2", { textContent: t("Quels calculs ?") }),
      el("div", { className: "arcade-picker-grid arcade-ops" },
        el("button", { type: "button", className: "btn btn-big btn-secondary" + (last && last.op === "add" ? " current" : ""), textContent: t("➕ Additions"), onclick: () => done({ op: "add" }) }),
        el("button", { type: "button", className: "btn btn-big btn-secondary" + (last && last.op === "sub" ? " current" : ""), textContent: t("➖ Soustractions"), onclick: () => done({ op: "sub" }) }),
        el("button", { type: "button", className: "btn btn-big btn-secondary" + (last && last.op === "mult" ? " current" : ""), textContent: t("✖️ Tables"), onclick: tables }))));
  });
}

/**
 * n calculs différents : { a, b, r, text (« 3 × 4 »), spoken (« 3 fois 4 ») }.
 * uniqueResults : jamais deux fois le même résultat (le puzzle, où chaque résultat va sur un seul calcul).
 */
export function calcList(ctx, cfg, n, { uniqueResults = false } = {}) {
  const { t } = ctx;
  const list = [];
  const seen = new Set();
  const results = new Set();
  for (let tries = 0; list.length < n && tries < 300; tries++) {
    const c = makeCalc(cfg);
    const key = `${c.a}${OPS[cfg.op] || "+"}${c.b}`;
    if (seen.has(key) && tries < 150) continue;
    if (uniqueResults && results.has(c.r)) continue;
    seen.add(key);
    results.add(c.r);
    const text = `${c.a} ${OPS[cfg.op] || "+"} ${c.b}`;
    const spoken = t(cfg.op === "sub" ? "{a} moins {b}" : cfg.op === "mult" ? "{a} fois {b}" : "{a} plus {b}", { a: c.a, b: c.b });
    list.push({ ...c, text, spoken });
  }
  return list;
}

/** Une partie de 10 calculs. */
export function calcRound(ctx, cfg, n = 10) {
  const { t, el } = ctx;
  const items = [];
  for (const c of calcList(ctx, cfg, n)) {
    const { text, spoken } = c;
    const options = shuffleList([c.r, ...calcDecoys(cfg, c)]);
    items.push({
      label: `${text} = ${c.r}`,
      listen: () => ctx.say(spoken),
      listenLabel: t("Écoute le calcul"),
      autoSay: !!ctx.settings.read_aloud,
      steps: [{
        prompt: (solved) => el("p", { className: "arcade-calc" }, text + " = ", el("span", { className: "arcade-calc-answer" + (solved ? " solved" : ""), textContent: solved ? String(c.r) : "?" })),
        choices: options.map((v) => ({ text: String(v), ok: v === c.r, aria: String(v) })),
      }],
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// Mots
// ---------------------------------------------------------------------------
const CONFUSABLE = {
  b: "dpq", d: "bpq", p: "qbd", q: "pbd", m: "nu", n: "mu", u: "nv", v: "uf", f: "tv", t: "fl",
  s: "zc", z: "s", c: "sk", k: "c", g: "jq", j: "g", a: "oe", e: "ai", i: "el", o: "au", l: "it", r: "l",
  é: "eè", è: "eé", ê: "eè", à: "a", ç: "cs",
};

/** 2 lettres qui ne sont pas la bonne : surtout des lettres qu'on confond avec elle. */
function letterDecoys(ch, lang) {
  const low = ch.toLocaleLowerCase("fr-FR");
  const upper = ch !== low;
  const alphabet = lang === "en" ? "abcdefghijklmnoprstuvwy" : "abcdefghijlmnopqrstuvz";
  const pool = shuffleList(Array.from(CONFUSABLE[low] || "")).concat(shuffleList(Array.from(alphabet)));
  const out = [];
  for (const x of pool) if (x !== low && !out.includes(x) && out.length < 2) out.push(x);
  return out.map((x) => (upper ? x.toLocaleUpperCase("fr-FR") : x));
}

async function loadWords(ctx) {
  let data;
  try { data = await ctx.words(); } catch (_) { data = { words: [] }; }
  return (data && data.words) || [];
}

const shown = (ctx, w) => ctx.letters(w).map((l) => l.ch).join("");

/** Le mot lettre par lettre : on entend le mot, on choisit la lettre qui suit (l'article est déjà écrit). */
export async function spellRound(ctx) {
  const { el, t } = ctx;
  const words = await loadWords(ctx);
  return words.map((w) => {
    const letters = ctx.letters(w);
    const todo = letters.map((l, ci) => ({ ...l, ci })).filter((l) => !l.fixed);
    const lang = w.lang || "fr";
    const word = (upto) => el("p", { className: "arcade-word", "aria-label": t("Écoute le mot") },
      ...letters.map((l, ci) => {
        if (l.fixed) return el("span", { className: "arcade-fixed", textContent: l.ch === " " ? " " : l.ch });
        const k = todo.findIndex((x) => x.ci === ci);
        if (k < upto) return el("span", { className: ctx.tileClass(l) + " arcade-letter", textContent: l.ch });
        return el("span", { className: "arcade-hole" + (k === upto ? " current" : ""), "aria-label": k === upto ? t("Lettre à trouver") : null, textContent: k === upto ? "?" : "" });
      }));
    return {
      label: shown(ctx, w),
      listen: () => ctx.sayWord(w),
      listenLabel: t("Écoute le mot"),
      autoSay: true,
      word: true,
      steps: todo.map((l, k) => ({
        prompt: (solved) => word(solved ? k + 1 : k),
        // Toutes les tuiles ont l'air de la bonne (grisées si la lettre est muette) : la couleur ne donne pas la réponse.
        choices: shuffleList([l.ch, ...letterDecoys(l.ch, lang)]).map((ch) => ({
          text: ch, ok: ch === l.ch, silent: l.silent, tile: ctx.tileClass({ silent: l.silent, mirror: mirrorOf(ch) }),
          aria: t(l.silent ? "Lettre {ch} (muette)" : "Lettre {ch}", { ch }),
        })),
      })),
    };
  });
}

const MIRROR = { b: "mir-b", d: "mir-d", p: "mir-p", q: "mir-q", m: "mir-m" };
const mirrorOf = (ch) => MIRROR[ch.toLocaleLowerCase("fr-FR")] || "";

/** Retrouver le mot entendu parmi 3 mots de l'enfant (pas de mot mal écrit à l'écran). */
export async function hearRound(ctx) {
  const { el, t } = ctx;
  const words = await loadWords(ctx);
  return words.map((w) => {
    const label = shown(ctx, w);
    // Les autres mots de la partie, de préférence de longueur proche : il faut bien lire, pas juste compter.
    const others = shuffleList(words.filter((o) => shown(ctx, o) !== label))
      .sort((a, b) => Math.abs(shown(ctx, a).length - label.length) - Math.abs(shown(ctx, b).length - label.length))
      .slice(0, 2);
    const options = shuffleList([w, ...others]);
    return {
      label,
      listen: () => ctx.sayWord(w),
      listenLabel: t("Écoute le mot"),
      autoSay: true,
      word: true,
      steps: [{
        prompt: (solved) => el("p", { className: "arcade-heard" + (solved ? " solved" : "") }, solved ? label : "🔊 …"),
        choices: options.map((o) => ({ text: shown(ctx, o), ok: o === w, letters: ctx.letters(o), aria: shown(ctx, o) })),
      }],
    };
  });
}

