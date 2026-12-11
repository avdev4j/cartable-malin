/* Le Puzzle des mots : on écoute un mot et on pose ses lettres dans l'ordre, sur une rangée du puzzle.
   Chaque lettre bien placée montre un morceau de l'image. Un mot par rangée ; l'image finie rejoint l'album.
   Pas de score ni de chrono : une pièce posée au mauvais endroit revient dans le bac. */
import { runPuzzle, EN as ENGINE } from "../commun/puzzle.js";
import { EN as SOURCES } from "../commun/sources.js";

export const manifest = {
  id: "puzzle-mots",
  icon: "🧩",
  name: { fr: "Le Puzzle des mots", en: "The Word Puzzle" },
  about: {
    fr: "Écoute un mot et pose ses lettres dans l'ordre : chaque pièce montre un bout de l'image.",
    en: "Listen to a word and put its letters in order: each piece shows a bit of the picture.",
  },
  skill: { fr: "Écrire un mot entendu (comme « Recomposer le mot »)", en: "Spelling a word you hear (like \"Build the word\")" },
  subject: "words",
  ages: "5-10",
};

export const en = {
  ...ENGINE, ...SOURCES,
  "Écoute le mot, puis glisse ses lettres dans l'ordre sur la rangée.": "Listen to the word, then slide its letters in order onto the row.",
};

const ROWS = 5; // un puzzle = 5 mots au plus, un par rangée

export function start(ctx) {
  return runPuzzle(ctx, {
    needsStart: true,
    instr: "Écoute le mot, puis glisse ses lettres dans l'ordre sur la rangée.",
    prepare: async () => {
      let data;
      try { data = await ctx.words(); } catch (_) { data = { words: [] }; }
      const words = ((data && data.words) || [])
        .map((w) => ({ w, letters: ctx.letters(w) }))
        .filter((x) => x.letters.some((l) => !l.fixed))
        .slice(0, ROWS);
      if (!words.length) return null;
      return {
        words: words.map(({ w, letters }) => ({ label: letters.map((l) => l.ch).join(""), letters, listen: () => ctx.sayWord(w) })),
        rows: words.map(({ letters }) => letters.filter((l) => !l.fixed).map((l) => ({ v: l.ch, letter: { ch: l.ch, silent: l.silent, mirror: l.mirror } }))),
      };
    },
  });
}
