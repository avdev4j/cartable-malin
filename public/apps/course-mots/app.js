/* La Route des lettres : on écoute un mot, et la voiture prend la route de la bonne lettre, puis de la suivante…
   À la fin de la partie, la voiture arrive quelque part : une carte postale de plus. Pas de score ni de chrono. */
import { runAction, EN as ENGINE } from "../commun/moteur.js";
import { createCourse, EN as GAME, LEVEL_SIZE, levelName } from "../commun/course.js";
import { spellRound, EN as SOURCES } from "../commun/sources.js";

export const manifest = {
  id: "course-mots",
  icon: "🚗",
  name: { fr: "La Route des lettres", en: "The Letter Road" },
  about: {
    fr: "Écoute un mot et conduis la voiture sous le portique de chaque lettre, dans l'ordre.",
    en: "Listen to a word and drive the car under the gate of each letter, in order.",
  },
  skill: { fr: "Écrire un mot entendu, lettre après lettre", en: "Spelling a word you hear, letter by letter" },
  subject: "words",
  ages: "5-10",
};

export const en = { ...ENGINE, ...GAME, ...SOURCES };

export function start(ctx) {
  return runAction(ctx, {
    theme: "course",
    needsStart: true,
    instr: "Passe sous le bon portique. Tourne avec les flèches, ton doigt ou les boutons.",
    levelSize: LEVEL_SIZE,
    levelName: levelName(ctx.t),
    createGame: createCourse,
    prepare: () => spellRound(ctx),
  });
}
