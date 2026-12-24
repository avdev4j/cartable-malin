/* Sample app for Playtime: the starting point of a new app.
   Copy this folder (public/apps/my-app/), change the manifest, write the game in start(),
   then add the app to public/apps/registry.js. This one is not in the catalog.

   Rules to follow (see the README):
   - no score, stars, lives or timer that makes the child lose;
   - one subject per app (words or sums, never both);
   - everything goes through ctx: no network call, no image or script from another site;
   - texts in French in the code, translated into English in the en export;
   - ctx.calm true: no animation. */

export const manifest = {
  id: "sample",                         // lowercase letters, digits and dashes; also the folder's name
  icon: "🧩",                            // an emoji
  name: { fr: "Appli modèle", en: "Sample app" },
  about: { fr: "Écoute un mot et touche-le.", en: "Listen to a word and touch it." },
  skill: { fr: "Reconnaître un mot entendu", en: "Recognising a word you hear" },
  subject: "words",                     // words or maths
  ages: "5-10",
};

export const en = {
  "Touche le mot que tu entends.": "Touch the word you hear.",
  "C'est bien lui !": "That's the one!",
  "Écoute encore.": "Listen again.",
};

/** Starts the app. Can return a function that is called when the child leaves the app (to stop a timer…). */
export async function start(ctx) {
  const { el, t, root } = ctx;
  const { words } = await ctx.words();
  const word = words[0];
  if (!word) return;
  const options = ctx.shuffle(words.slice(0, 3));
  const msg = el("p", { className: "feedback", role: "status" });
  root.replaceChildren(
    el("p", { textContent: t("Touche le mot que tu entends.") }),
    el("button", { type: "button", className: "btn btn-listen", "aria-label": t("Écouter"), textContent: "🔊", onclick: () => ctx.sayWord(word) }),
    el("div", { className: "choice-row" }, ...options.map((w) => el("button", {
      type: "button", className: "btn btn-big btn-secondary",
      textContent: ctx.letters(w).map((l) => l.ch).join(""),
      onclick: () => {
        const ok = w === word;
        msg.textContent = ok ? t("C'est bien lui !") : t("Écoute encore.");
        if (ok) { ctx.sfx.good(); ctx.save({ ...ctx.progress, found: (ctx.progress.found || 0) + 1 }, { items: 1 }); }
      },
    }))),
    msg);
  ctx.sayWord(word);
}
