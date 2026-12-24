/* The Sum Rocket: a sum is shown, and the rocket aims at the rock with the right result.
   The rock becomes a planet that stays in the child's galaxy. No score or timer. */
import { runAction, EN as ENGINE } from "../shared/engine.js";
import { createRocket, EN as GAME, LEVEL_SIZE, levelName } from "../shared/rocket.js";
import { chooseCalc, calcRound, EN as SOURCES } from "../shared/sources.js";

export const manifest = {
  id: "fusee-calcul",
  icon: "🛸",
  name: { fr: "La Fusée des calculs", en: "The Sum Rocket" },
  about: {
    fr: "Fais le calcul et vise le rocher du bon résultat : il devient une planète dans ta galaxie.",
    en: "Work out the sum and aim at the rock with the right answer: it turns into a planet in your galaxy.",
  },
  skill: { fr: "Calculer : additions, soustractions, tables", en: "Maths: additions, subtractions, times tables" },
  subject: "maths",
  ages: "6-10",
};

export const en = { ...ENGINE, ...GAME, ...SOURCES };

export function start(ctx) {
  return runAction(ctx, {
    theme: "fusee",
    needsStart: false,
    instr: "Vise le bon rocher et tire. Bouge avec les flèches ou ton doigt, tire avec Espace ou 🔥.",
    levelSize: LEVEL_SIZE,
    levelName: levelName(ctx.t),
    createGame: createRocket,
    prepare: async (box) => {
      const cfg = await chooseCalc(ctx, box, ctx.progress.calc);
      ctx.save({ ...ctx.progress, calc: cfg });
      return calcRound(ctx, cfg);
    },
  });
}
