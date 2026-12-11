/* Le Jardin des mots : on écoute un mot, on plante les graines-lettres dans l'ordre, et une fleur pousse.
   Reprend l'exercice « Recomposer le mot ». Pas de score ni de chrono : une graine mal placée revient dans le sachet.
   Le jardin reste d'une partie à l'autre (les 60 dernières fleurs). */

export const manifest = {
  id: "jardin",
  icon: "🌷",
  name: { fr: "Le Jardin des mots", en: "The Word Garden" },
  about: {
    fr: "Écoute un mot et plante ses lettres dans l'ordre : une fleur pousse dans ton jardin.",
    en: "Listen to a word and plant its letters in order: a flower grows in your garden.",
  },
  skill: { fr: "Écrire un mot entendu (comme « Recomposer le mot »)", en: "Spelling a word you hear (like \"Build the word\")" },
  subject: "words",
  ages: "5-10",
};

/* Textes de l'appli en anglais (la clé est le texte français). */
export const en = {
  "Mon jardin": "My garden",
  "Ton jardin est encore vide. Plante ton premier mot !": "Your garden is still empty. Plant your first word!",
  "Écoute le mot, puis plante les graines dans l'ordre.": "Listen to the word, then plant the seeds in order.",
  "Le sachet de graines": "The seed bag",
  "Le sillon": "The furrow",
  "Graine {ch}": "Seed {ch}",
  "Graine {ch} (muette)": "Seed {ch} (silent)",
  "Case vide": "Empty spot",
  "🌱 Planter": "🌱 Plant",
  "💡 Une graine": "💡 One seed",
  "⏭ Passer ce mot": "⏭ Skip this word",
  "➡ Mot suivant": "➡ Next word",
  "Une fleur a poussé !": "A flower has grown!",
  "Quelques graines n'ont pas germé. Elles sont revenues dans le sachet.": "Some seeds didn't sprout. They went back into the bag.",
  "Le mot était : {word}": "The word was: {word}",
  "Le jardin a bien poussé aujourd'hui !": "Your garden grew well today!",
  "{n} fleurs de plus aujourd'hui.": "{n} more flowers today.",
  "1 fleur de plus aujourd'hui.": "1 more flower today.",
  "🔁 Planter d'autres mots": "🔁 Plant more words",
  "⬅ Retour à La Récré": "⬅ Back to Playtime",
  "Mot {i} sur {n}": "Word {i} of {n}",
  "Pas de mot à planter pour l'instant.": "No words to plant right now.",
};

const FLOWERS = ["🌷", "🌻", "🌼", "🌸", "🌹", "🌺"];
const KEEP = 60;

export async function start(ctx) {
  const { el, t, root } = ctx;
  let alive = true;
  let timer = null;
  const garden = () => (Array.isArray(ctx.progress.flowers) ? ctx.progress.flowers : []);

  const gardenBox = el("section", { className: "card jardin-garden", "aria-label": t("Mon jardin") });
  const stage = el("div", { className: "jardin-stage" });
  root.replaceChildren(gardenBox, stage);

  const drawGarden = (fresh = 0) => {
    const list = garden();
    gardenBox.replaceChildren(
      el("h2", { textContent: "🌿 " + t("Mon jardin") }),
      list.length
        ? el("ul", { className: "jardin-flowers" }, ...list.map((f, i) => el("li", {
            className: "jardin-flower" + (i >= list.length - fresh && !ctx.calm ? " grow" : ""), title: f.w,
          }, el("span", { className: "jardin-bloom", "aria-hidden": "true", textContent: FLOWERS[f.f % FLOWERS.length] }),
             el("span", { className: "jardin-label", textContent: f.w }))))
        : el("p", { className: "hint", textContent: t("Ton jardin est encore vide. Plante ton premier mot !") }));
  };
  drawGarden();

  let words = [];
  let index = 0;
  let planted = 0;

  // Une partie : 10 mots au plus, tirés parmi ceux de l'enfant.
  const round = async () => {
    let data;
    try { data = await ctx.words(); } catch (_) { data = { words: [] }; }
    if (!alive) return;
    words = data.words || [];
    index = 0;
    planted = 0;
    if (!words.length) {
      stage.replaceChildren(el("p", { className: "card empty", textContent: t("Pas de mot à planter pour l'instant.") }));
      return;
    }
    playWord();
  };

  const playWord = () => {
    const word = words[index];
    const letters = ctx.letters(word);
    // Une case par lettre à trouver ; les graines sont mélangées dans le sachet.
    const slots = letters.map((l, ci) => ({ ...l, ci })).filter((l) => !l.fixed).map((l) => ({ ...l, seed: null }));
    let seeds = ctx.shuffle(slots.map((s, i) => ({ id: i, ch: s.ch, silent: s.silent, mirror: s.mirror })));
    let done = false;
    let message = "";
    let messageKind = "";

    const say = () => ctx.sayWord(word);
    const free = () => seeds.filter((s) => !slots.some((sl) => sl.seed === s));
    const full = () => slots.every((s) => s.seed);
    const shown = (word.text && ctx.letters(word).map((l) => l.ch).join("")) || "";

    const draw = () => {
      if (!alive) return;
      const bySlotCi = new Map(slots.map((s) => [s.ci, s]));
      const furrow = el("div", { className: "jardin-furrow", role: "group", "aria-label": t("Le sillon") },
        ...letters.map((l, ci) => {
          // Les lettres toutes faites qui se suivent (« La », l'espace) forment un seul bloc.
          if (l.fixed) {
            if (ci > 0 && letters[ci - 1].fixed) return null;
            let end = ci;
            while (end + 1 < letters.length && letters[end + 1].fixed) end++;
            const text = letters.slice(ci, end + 1).map((x) => x.ch).join("");
            return text.trim() ? el("span", { className: "jardin-fixed", textContent: text.trim() }) : null;
          }
          const sl = bySlotCi.get(ci);
          const s = sl.seed;
          return el("button", {
            type: "button", className: "jardin-hole" + (sl.ok ? " ok" : ""), disabled: done || sl.ok,
            "aria-label": s ? t(s.silent ? "Graine {ch} (muette)" : "Graine {ch}", { ch: s.ch }) : t("Case vide"),
            onclick: () => { if (s && !sl.ok) { sl.seed = null; message = ""; draw(); } },
          }, s ? el("span", { className: ctx.tileClass(s) + " jardin-seed", textContent: s.ch }) : el("span", { className: "jardin-dot", "aria-hidden": "true", textContent: "·" }));
        }));
      const bag = el("div", { className: "jardin-bag", role: "group", "aria-label": t("Le sachet de graines") },
        ...free().map((s) => el("button", {
          type: "button", className: ctx.tileClass(s) + " jardin-seed", disabled: done, textContent: s.ch,
          "aria-label": t(s.silent ? "Graine {ch} (muette)" : "Graine {ch}", { ch: s.ch }),
          onclick: () => plant(s),
        })));
      const actions = done
        ? [ctx.settings.pace === "manual" || index + 1 >= words.length
            ? el("button", { type: "button", className: "btn btn-big btn-go", textContent: t("➡ Mot suivant"), onclick: next })
            : null]
        : [
            el("button", { type: "button", className: "btn btn-big btn-validate jardin-plant", disabled: !full(), textContent: t("🌱 Planter"), onclick: check }),
            el("button", { type: "button", className: "btn btn-secondary jardin-hint", textContent: t("💡 Une graine"), onclick: hint }),
            el("button", { type: "button", className: "btn btn-ghost jardin-skip", textContent: t("⏭ Passer ce mot"), onclick: skip }),
          ];
      stage.replaceChildren(...[
        el("p", { className: "jardin-count hint", textContent: t("Mot {i} sur {n}", { i: index + 1, n: words.length }) }),
        el("p", { className: "jardin-instr", textContent: t("Écoute le mot, puis plante les graines dans l'ordre.") }),
        el("button", { type: "button", className: "btn btn-listen jardin-listen", "aria-label": t("Écouter le mot"), textContent: "🔊", onclick: say }),
        furrow,
        el("p", { className: "feedback jardin-msg " + messageKind, role: "status", textContent: message }),
        done ? null : bag,
        el("div", { className: "jardin-actions" }, ...actions.filter(Boolean))].filter(Boolean));
    };

    function plant(seed) {
      const hole = slots.find((s) => !s.seed);
      if (!hole || done) return;
      hole.seed = seed;
      message = "";
      ctx.sfx.drop();
      draw();
    }
    function hint() {
      // La prochaine case pas encore juste reçoit la bonne graine (prise dans le sachet, ou déplacée).
      const sl = slots.find((s) => !s.ok && !(s.seed && s.seed.ch === s.ch && s.seed.silent === s.silent));
      if (!sl) return;
      const good = (s) => s.ch === sl.ch && s.silent === sl.silent;
      const seed = free().find(good) || slots.filter((o) => o !== sl && !o.ok && o.seed && good(o.seed) && !(o.seed.ch === o.ch && o.seed.silent === o.silent)).map((o) => o.seed)[0];
      if (!seed) return;
      slots.forEach((o) => { if (o.seed === seed) o.seed = null; });
      sl.seed = seed;
      sl.ok = true;
      message = "";
      draw();
    }
    function check() {
      const right = (s) => s.seed && s.seed.ch === s.ch && s.seed.silent === s.silent;
      if (slots.every(right)) return grow();
      // Les graines mal placées reviennent dans le sachet ; les bonnes restent.
      slots.forEach((s) => { if (right(s)) s.ok = true; else s.seed = null; });
      message = t("Quelques graines n'ont pas germé. Elles sont revenues dans le sachet.");
      messageKind = "";
      draw();
    }
    function skip() {
      done = true;
      slots.forEach((s) => { s.seed = seeds.find((x) => x.ch === s.ch && x.silent === s.silent && !slots.some((o) => o.seed === x)) || { ch: s.ch, silent: s.silent, mirror: s.mirror }; s.ok = true; });
      message = t("Le mot était : {word}", { word: shown });
      messageKind = "";
      say();
      draw();
      if (ctx.settings.pace !== "manual" && index + 1 < words.length) timer = setTimeout(next, 2500);
    }
    function grow() {
      done = true;
      slots.forEach((s) => (s.ok = true));
      message = t("Une fleur a poussé !");
      messageKind = "good";
      planted++;
      ctx.sfx.good();
      const flowers = garden().concat([{ w: shown, f: Math.floor(Math.random() * FLOWERS.length) }]).slice(-KEEP);
      // save met ctx.progress à jour tout de suite : le jardin peut être redessiné sans attendre le serveur.
      ctx.save({ ...ctx.progress, flowers }, { items: 1 });
      drawGarden(1);
      draw();
      if (ctx.settings.pace !== "manual" && index + 1 < words.length) timer = setTimeout(next, 1800);
    }
    function next() {
      clearTimeout(timer);
      index++;
      if (index >= words.length) return finish();
      playWord();
    }
    draw();
    say();
  };

  const finish = () => {
    if (!alive) return;
    ctx.sfx.end();
    drawGarden(planted);
    const more = planted === 1 ? t("1 fleur de plus aujourd'hui.") : t("{n} fleurs de plus aujourd'hui.", { n: planted });
    stage.replaceChildren(
      el("div", { className: "card jardin-end" },
        el("p", { className: "jardin-end-title", textContent: "🌈 " + t("Le jardin a bien poussé aujourd'hui !") }),
        ...(planted ? [el("p", { className: "hint", textContent: more })] : []),
        el("div", { className: "jardin-actions" },
          el("button", { type: "button", className: "btn btn-big btn-go", textContent: t("🔁 Planter d'autres mots"), onclick: () => { drawGarden(); round(); } }),
          el("button", { type: "button", className: "btn btn-big btn-ghost", textContent: t("⬅ Retour à La Récré"), onclick: () => ctx.exit() }))));
    if (ctx.settings.read_aloud) ctx.say(t("Le jardin a bien poussé aujourd'hui !"));
  };

  await round();
  return () => { alive = false; clearTimeout(timer); };
}
