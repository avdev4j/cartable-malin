/* La Fusée des mots : on écoute un mot, et la fusée vise le rocher où il est écrit. Le rocher devient une planète
   qui reste dans la galaxie de l'enfant. Les autres rochers portent d'autres mots de sa liste, jamais un mot mal écrit. */
import { runAction, EN as ENGINE } from "../commun/moteur.js";
import { createFusee, EN as GAME, LEVEL_SIZE, levelName } from "../commun/fusee.js";
import { hearRound, EN as SOURCES } from "../commun/sources.js";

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
    createGame: createFusee,
    prepare: () => hearRound(ctx),
  });
}
