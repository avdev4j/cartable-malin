/* La Route des calculs : un calcul s'affiche, et la voiture prend la route du bon résultat.
   Additions, soustractions ou tables, au choix de l'enfant. Pas de score ni de chrono. */
import { runArcade, EN as ARCADE } from "../commun/arcade.js";
import { chooseCalc, calcRound, EN as SOURCES } from "../commun/sources.js";

export const manifest = {
  id: "course-calcul",
  icon: "🏎️",
  name: { fr: "La Route des calculs", en: "The Sum Road" },
  about: {
    fr: "Fais le calcul et conduis la voiture sur la route du bon résultat.",
    en: "Work out the sum and drive the car down the road with the right answer.",
  },
  skill: { fr: "Calculer : additions, soustractions, tables", en: "Maths: additions, subtractions, times tables" },
  subject: "maths",
  ages: "6-10",
};

export const en = { ...ARCADE, ...SOURCES };

export function start(ctx) {
  return runArcade(ctx, {
    theme: "course",
    prepare: async (box) => {
      const cfg = await chooseCalc(ctx, box, ctx.progress.calc);
      ctx.save({ ...ctx.progress, calc: cfg });
      return calcRound(ctx, cfg);
    },
  });
}
