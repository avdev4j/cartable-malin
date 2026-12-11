/* Appli modèle pour La Récré : le point de départ d'une nouvelle appli.
   Copier ce dossier (public/apps/mon-appli/), changer le manifeste, écrire le jeu dans start(),
   puis ajouter l'appli dans public/apps/registry.js. Cette appli-ci n'est pas dans le catalogue.

   Règles à respecter (voir le README) :
   - pas de score, d'étoiles, de vies ni de chrono qui fait perdre ;
   - une seule matière par appli (des mots ou des calculs, jamais les deux) ;
   - tout passe par ctx : pas d'appel au réseau, pas d'image ni de script d'un autre site ;
   - textes en français dans le code, traduits en anglais dans l'export en ;
   - ctx.calm vrai : pas d'animation. */

export const manifest = {
  id: "modele",                         // minuscules, chiffres et tirets ; c'est aussi le nom du dossier
  icon: "🧩",                            // un emoji
  name: { fr: "Appli modèle", en: "Sample app" },
  about: { fr: "Écoute un mot et touche-le.", en: "Listen to a word and touch it." },
  skill: { fr: "Reconnaître un mot entendu", en: "Recognising a word you hear" },
  subject: "words",                     // words (mots) ou maths (calcul)
  ages: "5-10",
};

export const en = {
  "Touche le mot que tu entends.": "Touch the word you hear.",
  "C'est bien lui !": "That's the one!",
  "Écoute encore.": "Listen again.",
};

/** Lance l'appli. Peut renvoyer une fonction appelée quand l'enfant quitte l'appli (arrêter un minuteur…). */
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
