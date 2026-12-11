/* La Route des calculs : un calcul s'affiche, et la voiture prend la route du bon résultat.
   Additions, soustractions ou tables, au choix de l'enfant. Pas de score ni de chrono. */
import { runAction, EN as ENGINE } from "../commun/moteur.js";
import { createCourse, EN as GAME, LEVEL_SIZE, levelName } from "../commun/course.js";
import { chooseCalc, calcRound, EN as SOURCES } from "../commun/sources.js";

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
    createGame: createCourse,
    prepare: async (box) => {
      const cfg = await chooseCalc(ctx, box, ctx.progress.calc);
      ctx.save({ ...ctx.progress, calc: cfg });
      return calcRound(ctx, cfg);
    },
  });
}
