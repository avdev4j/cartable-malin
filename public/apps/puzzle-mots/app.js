/* The Word Puzzle: the child hears a word and puts its letters in order, on one row of the puzzle.
   Each well-placed letter shows a piece of the picture. One word per row; the finished picture joins the album.
   No score or timer: a piece put in the wrong place goes back to the tray. */
import { runPuzzle, EN as ENGINE } from "../shared/puzzle.js";
import { EN as SOURCES } from "../shared/sources.js";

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

const ROWS = 5; // one puzzle = 5 words at most, one per row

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
