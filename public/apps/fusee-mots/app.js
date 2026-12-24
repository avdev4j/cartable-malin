/* The Word Rocket: the child hears a word, and the rocket aims at the rock where it is written. The rock becomes a planet
   that stays in the child's galaxy. The other rocks carry other words from their list, never a misspelt word. */
import { runAction, EN as ENGINE } from "../shared/engine.js";
import { createRocket, EN as GAME, LEVEL_SIZE, levelName } from "../shared/rocket.js";
import { hearRound, EN as SOURCES } from "../shared/sources.js";

export const manifest = {
  id: "fusee-mots",
  icon: "🚀",
  name: { fr: "La Fusée des mots", en: "The Word Rocket" },
  about: {
    fr: "Écoute un mot et vise le rocher où il est écrit : il devient une planète dans ta galaxie.",
    en: "Listen to a word and aim at the rock where it's written: it turns into a planet in your galaxy.",
  },
  skill: { fr: "Lire et reconnaître un mot entendu", en: "Reading and recognising a word you hear" },
  subject: "words",
  ages: "5-10",
};

export const en = { ...ENGINE, ...GAME, ...SOURCES };

export function start(ctx) {
  return runAction(ctx, {
    theme: "fusee",
    needsStart: true,
    instr: "Vise le bon rocher et tire. Bouge avec les flèches ou ton doigt, tire avec Espace ou 🔥.",
    levelSize: LEVEL_SIZE,
    levelName: levelName(ctx.t),
    createGame: createRocket,
    prepare: () => hearRound(ctx),
  });
}
