/* The Letter Road: the child hears a word, and the car takes the road of the right letter, then the next one…
   At the end of the game, the car arrives somewhere: one more postcard. No score or timer. */
import { runAction, EN as ENGINE } from "../shared/engine.js";
import { createRoad, EN as GAME, LEVEL_SIZE, levelName } from "../shared/road.js";
import { spellRound, EN as SOURCES } from "../shared/sources.js";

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
    createGame: createRoad,
    prepare: () => spellRound(ctx),
  });
}
