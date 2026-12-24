/* The Sum Road: a sum is shown, and the car takes the road of the right result.
   Additions, subtractions or times tables, as the child likes. No score or timer. */
import { runAction, EN as ENGINE } from "../shared/engine.js";
import { createRoad, EN as GAME, LEVEL_SIZE, levelName } from "../shared/road.js";
import { chooseCalc, calcRound, EN as SOURCES } from "../shared/sources.js";

export const manifest = {
  id: "course-calcul",
  icon: "🏎️",
  name: { fr: "La Route des calculs", en: "The Sum Road" },
  about: {
    fr: "Fais le calcul et conduis la voiture sous le portique du bon résultat.",
    en: "Work out the sum and drive the car under the gate with the right answer.",
  },
  skill: { fr: "Calculer : additions, soustractions, tables", en: "Maths: additions, subtractions, times tables" },
  subject: "maths",
  ages: "6-10",
};

export const en = { ...ENGINE, ...GAME, ...SOURCES };

export function start(ctx) {
  return runAction(ctx, {
    theme: "course",
    needsStart: false,
    instr: "Passe sous le bon portique. Tourne avec les flèches, ton doigt ou les boutons.",
    levelSize: LEVEL_SIZE,
    levelName: levelName(ctx.t),
    createGame: createRoad,
    prepare: async (box) => {
      const cfg = await chooseCalc(ctx, box, ctx.progress.calc);
      ctx.save({ ...ctx.progress, calc: cfg });
      return calcRound(ctx, cfg);
    },
  });
}
