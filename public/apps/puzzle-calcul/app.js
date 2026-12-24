/* The Sum Puzzle: each space of the puzzle carries a sum, each piece a result.
   The child puts each result on its sum, and the picture appears. The finished picture joins the album.
   Additions, subtractions or times tables, to choose. No score or timer. */
import { runPuzzle, EN as ENGINE } from "../shared/puzzle.js";
import { chooseCalc, calcList, EN as SOURCES } from "../shared/sources.js";

export const manifest = {
  id: "puzzle-calcul",
  icon: "🖼️",
  name: { fr: "Le Puzzle des calculs", en: "The Sum Puzzle" },
  about: {
    fr: "Pose chaque résultat sur son calcul : l'image du puzzle apparaît pièce après pièce.",
    en: "Put each answer on its sum: the puzzle picture appears piece by piece.",
  },
  skill: { fr: "Calculer : additions, soustractions, tables", en: "Maths: additions, subtractions, times tables" },
  subject: "maths",
  ages: "6-10",
};

export const en = {
  ...ENGINE, ...SOURCES,
  "Glisse chaque résultat sur son calcul. Touche un calcul pour l'entendre.": "Slide each answer onto its sum. Touch a sum to hear it.",
};

const COLS = 3, ROWS = 3;

export function start(ctx) {
  return runPuzzle(ctx, {
    needsStart: false,
    instr: "Glisse chaque résultat sur son calcul. Touche un calcul pour l'entendre.",
    prepare: async (box) => {
      const cfg = await chooseCalc(ctx, box, ctx.progress.calc);
      ctx.save({ ...ctx.progress, calc: cfg });
      // Never the same result twice: each piece has only one place.
      const list = calcList(ctx, cfg, COLS * ROWS, { uniqueResults: true });
      const cols = list.length >= 9 ? COLS : 2;
      const rows = [];
      for (let i = 0; i + cols <= list.length && rows.length < ROWS; i += cols) {
        rows.push(list.slice(i, i + cols).map((c) => ({ v: c.r, text: c.text, say: () => ctx.say(c.spoken) })));
      }
      return { rows };
    },
  });
}
