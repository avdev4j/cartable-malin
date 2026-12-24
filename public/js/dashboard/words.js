/* Onglet Mots : banque de mots, tags, recherche, voix, découpe en sons. */
import { api } from "../api.js";
import { recorder, speech } from "../audio.js";
import { renderPanels } from "../dashboard.js";
import { graphemes, joinsOf } from "../graphemes.js";
import { locale, t, tn } from "../i18n.js";
import { deleteVoice } from "../recordall.js";
import { $, askConfirm, displayText, el, isLetter, toast } from "../util.js";
import { LEVELS_ORDER } from "../wordlists.js";
import { newDraft } from "./mission-form.js";
import { renderSessions } from "./sessions.js";
import {
  allTags, audioUrl, bankLang, bankWords, filterWords, plural, run, sameWord, state, tagKey, withFocus, wordExample, wordKey, wordLangChoice,
} from "./state.js";
import { cleanItem, cleanQuery, findWord, onPasteList, splitWords, wordsFromList } from "./word-entry.js";

/** Rangée de tags à cocher (filtre). Les niveaux sont toujours visibles, les autres tags sur demande. */
const tagBarOpen = {};
export function tagBar(words, selected, onChange, key) {
  const sel = selected.map(tagKey);
  const all = allTags(words);
  if (!all.length) return el("p", { className: "hint", textContent: t("Pas encore de famille de mots.") });
  const open = !!tagBarOpen[key];
  const tags = open ? all : all.filter(({ tag }) => LEVELS_ORDER.includes(tag) || sel.includes(tagKey(tag)));
  const toggle = el("button", {
    type: "button", className: "choice tag-more", textContent: open ? t("Moins de familles ▴") : t("🏷 Sons, thèmes et tes familles ({n}) ▾", { n: all.length - tags.length }),
    onclick: () => { tagBarOpen[key] = !open; onChange(selected); },
  });
  return el("div", { className: "choices tag-bar" }, ...tags.map(({ tag, n }) => {
    const on = sel.includes(tagKey(tag));
    return el("button", {
      type: "button", className: "choice tag-choice" + (on ? " active" : ""), "aria-pressed": String(on),
      onclick: () => onChange(on ? selected.filter((t) => tagKey(t) !== tagKey(tag)) : [...selected, tag]),
    }, `🏷 ${tag} `, el("small", { textContent: String(n) }));
  }), toggle);
}

// --- Banque de mots ----------------------------------------------------------
export function renderWordBank() {
  const b = state.bank;
  const words = bankWords();
  $("words-lang").replaceChildren(wordLangChoice(bankLang(), (lang) => {
    state.wordLang = lang;
    Object.assign(b, { q: "", tags: [], shown: 40 });
    $("bank-filter").value = "";
    state.tagView.open = null;
    renderTags();
    renderWordBank();
  }));
  $("bank-input").placeholder = t("Nouveau mot (ex. {example})…", { example: wordExample(bankLang()) });
  const dupCount = new Map();
  words.forEach((w) => dupCount.set(wordKey(w.text), (dupCount.get(wordKey(w.text)) || 0) + 1));
  const list = filterWords(words, b.q, b.tags);
  const filtered = !!(b.q.trim() || b.tags.length);
  $("bank-tags").replaceChildren(tagBar(words, b.tags, (tags) => { b.tags = tags; b.shown = 40; renderWordBank(); }, "bank"));
  $("bank-count").textContent = filtered ? t("{part} sur {total}", { part: plural(list.length, "mot"), total: words.length }) : plural(words.length, "mot");
  $("bank-bulk").classList.toggle("hidden", !filtered || !list.length);
  const novoice = list.filter((w) => !w.has_audio).length;
  $("bank-record").classList.toggle("hidden", !filtered || !novoice || !recorder.supported);
  $("bank-record").textContent = novoice === 1 ? t("🎙 Enregistrer ma voix pour le mot affiché sans voix") : t("🎙 Enregistrer ma voix pour les {n} mots affichés sans voix", { n: novoice });
  $("bank-bulk-btn").textContent = list.length === 1 ? t("Ajouter le mot affiché à cette famille") : t("Ajouter les {n} mots affichés à cette famille", { n: list.length });
  $("bank-create-hint").textContent = b.tags.length ? t("Le nouveau mot recevra : {tags}.", { tags: b.tags.join(", ") }) : "";
  $("all-tags").replaceChildren(...allTags(words).map(({ tag }) => el("option", { value: tag })));
  $("bank-words").replaceChildren(...list.slice(0, b.shown).map((w, i) => wordItem(w, i, {
    rerender: renderWordBank,
    meta: (dupCount.get(wordKey(w.text)) > 1 ? t("⚠️ doublon · ") : "") + (w.session_count ? t("dans {missions}", { missions: plural(w.session_count, "mission") }) : ""),
    extra: tagEditor(w, renderWordBank),
    remove: {
      icon: "🗑", label: t("Supprimer"),
      run: async () => {
        const msg = w.session_count
          ? t("Supprimer « {word} » ? Il sera retiré de {missions}.", { word: w.text, missions: plural(w.session_count, "mission") })
          : t("Supprimer « {word} » ?", { word: w.text });
        if (!(await askConfirm(msg, { ok: t("Supprimer"), danger: true }))) return;
        await run(() => api.del(`/api/words/${w.id}`));
        state.words = state.words.filter((x) => x !== w);
        state.sessions.forEach((s) => (s.word_ids = s.word_ids.filter((id) => id !== w.id)));
        renderWordBank();
        renderSessions();
      },
    },
  })));
  const more = list.length - b.shown;
  $("bank-more").classList.toggle("hidden", more <= 0);
  $("bank-more").textContent = t("Voir plus ({n} autres)", { n: more });
  $("bank-empty").classList.toggle("hidden", list.length > 0);
  $("bank-empty").textContent = filtered ? t("Aucun mot ne correspond.") : t("Aucun mot pour l'instant.");
}
renderWordBank = withFocus(renderWordBank);

/** Tags d'un mot : × pour retirer, ＋ pour en ajouter (avec la liste des tags existants). */
function tagEditor(w, rerender) {
  const save = async (tags) => {
    const before = w.tags;
    w.tags = tags;
    rerender();
    try { Object.assign(w, await api.patch(`/api/words/${w.id}`, { tags })); }
    catch (err) { w.tags = before; toast(err.message, "bad"); }
    rerender();
  };
  const box = el("div", { className: "word-tags" }, ...(w.tags || []).map((tag) => el("span", { className: "tag" }, tag,
    el("button", { type: "button", className: "tag-x", textContent: "×", "aria-label": t("Retirer {word} de la famille {tag}", { word: w.text, tag }),
      onclick: () => save(w.tags.filter((x) => x !== tag)) }))));
  if (state.bank.tagEdit === w.id) {
    const input = el("input", { type: "text", maxlength: "30", list: "all-tags", placeholder: t("ex. animaux, CP"), "aria-label": t("Nouvelle famille de mots") });
    const form = el("form", { className: "tag-form", onsubmit: (e) => {
      e.preventDefault();
      const tag = input.value.trim();
      state.bank.tagEdit = null;
      if (tag && !(w.tags || []).some((x) => tagKey(x) === tagKey(tag))) save([...(w.tags || []), tag]);
      else rerender();
    } }, input, el("button", { type: "submit", className: "btn btn-small btn-secondary", textContent: "OK" }));
    box.append(form);
    setTimeout(() => input.focus(), 0);
  } else {
    box.append(el("button", { type: "button", className: "tag tag-add", textContent: t("＋ famille"), "aria-label": t("Ranger {word} dans une famille de mots", { word: w.text }),
      onclick: () => { state.bank.tagEdit = w.id; rerender(); } }));
  }
  return box;
}

/**
 * Met à jour un mot dans la liste, ou l'ajoute. Un mot de départ (identifiant « c-… ») copié dans le compte
 * revient avec un nouvel identifiant : on le retrouve par son texte. Renvoie true si le mot est nouveau.
 */
export function upsertWord(w) {
  const old = state.words.find((x) => x.id === w.id) || state.words.find((x) => sameWord(x, w));
  // Mot de départ modifié : il change d'identifiant, et la mission en cours le garde.
  if (old && old.id !== w.id && state.draft) state.draft.word_ids = state.draft.word_ids.map((id) => (id === old.id ? w.id : id));
  if (old) Object.assign(old, w);
  else state.words.push(w);
  state.words.sort((a, b) => a.text.localeCompare(b.text, locale()));
  return !old;
}

// --- Tags --------------------------------------------------------------------
/** Ajoute / retire / renomme un tag sur des mots, côté serveur puis dans la page. */
async function changeTag(words, { add, remove }) {
  if (!words.length) return;
  await run(() => api.post("/api/words/tags", { ids: words.map((w) => w.id), add, remove }));
  for (const w of words) {
    let tags = (w.tags || []).filter((t) => !remove || tagKey(t) !== tagKey(remove));
    if (add && !tags.some((t) => tagKey(t) === tagKey(add))) tags = [...tags, add];
    w.tags = tags;
  }
}
const wordsWithTag = (tag) => bankWords().filter((w) => (w.tags || []).some((t) => tagKey(t) === tagKey(tag)));

export function renderTags() {
  const tv = state.tagView;
  const box = $("tags-body");
  if (state.tagsOpen || tv.open) { $("tags-card").open = true; state.tagsOpen = false; }
  $("tags-count").textContent = `(${allTags(bankWords()).length})`;
  if (!tv.open) {
    const tags = allTags(bankWords());
    box.replaceChildren(
      el("form", { className: "add-row", autocomplete: "off", onsubmit: (e) => {
        e.preventDefault();
        const name = e.target.querySelector("input").value.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 30);
        if (!name) return;
        tv.open = tags.find((x) => tagKey(x.tag) === tagKey(name))?.tag || name;
        tv.q = "";
        renderTags();
      } }, el("input", { type: "text", maxlength: "30", placeholder: t("Nouvelle famille (ex. dictée 12)"), "aria-label": t("Nouvelle famille de mots") }),
      el("button", { type: "submit", className: "btn btn-primary", textContent: t("Créer") })),
      tags.length
        ? el("ul", { className: "rows" }, ...tags.map(({ tag, n }) => el("li", { className: "row" },
            el("span", { className: "row-avatar", textContent: "🏷" }),
            el("strong", { className: "row-title", textContent: tag }),
            el("span", { className: "row-meta", textContent: plural(n, "mot") }),
            el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: t("✏️ Ouvrir"), onclick: () => { tv.open = tag; tv.q = ""; tv.all = false; renderTags(); } }),
          )))
        : el("p", { className: "empty", textContent: t("Aucune famille de mots pour l'instant.") }));
    return;
  }

  // Un tag ouvert : renommer, supprimer, ses mots, ajouter des mots.
  const tag = tv.open;
  const mine = wordsWithTag(tag);
  const nameInput = el("input", { type: "text", maxlength: "30", value: tag, "aria-label": t("Nom de la famille") });
  const rename = el("form", { className: "add-row", onsubmit: async (e) => {
    e.preventDefault();
    const to = nameInput.value.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 30);
    if (!to || to === tag) return;
    if (mine.length) { try { await changeTag(mine, { add: to, remove: tag }); } catch (_) { return; } }
    tv.open = allTags(bankWords()).find((x) => tagKey(x.tag) === tagKey(to))?.tag || to;
    toast(t("Famille renommée en « {name} »", { name: to }), "good");
    renderPanels();
  } }, nameInput, el("button", { type: "submit", className: "btn btn-small btn-secondary", textContent: t("Renommer") }));

  const q = cleanQuery(tv.q);
  const inTag = new Set(mine.map((w) => w.id));
  const matches = q ? filterWords(bankWords(), q, []).filter((w) => !inTag.has(w.id)) : [];
  const exact = q && bankWords().find((w) => wordKey(w.text) === wordKey(q));
  // La case est vidée tout de suite : le mot suivant se tape pendant l'enregistrement.
  const clear = () => { tv.q = ""; renderTags(); focusTagSearch(); };
  const restore = (text) => { if (!tv.q) { tv.q = text; renderTags(); focusTagSearch(); } };
  const refresh = () => { renderPanels(); focusTagSearch(); };
  const addWord = async (w) => { clear(); try { await changeTag([w], { add: tag }); } catch (_) { restore(w.text); return; } refresh(); };
  const createWord = async (text) => {
    clear();
    let w;
    try { w = await run(() => api.post("/api/words", { text, tags: [tag], lang: bankLang() })); } catch (_) { restore(text); return; }
    upsertWord(w);
    refresh();
  };
  const addList = async (list) => {
    const known = bankWords();
    const got = await wordsFromList(list, (text) => findWord(known, text), { lang: bankLang(), tags: [tag] });
    if (!got) return;
    try { await changeTag(got.words.filter((w) => !inTag.has(w.id)), { add: tag }); } catch (_) { return; }
    tv.q = got.missed.join(", ");
    refresh();
  };
  const results = [];
  const typed = splitWords(q);
  if (typed && typed.length) {
    results.push(el("button", { type: "button", className: "suggestion create", textContent: tn(typed.length, "＋ Ajouter {n} mot", "＋ Ajouter {n} mots"), onclick: () => addList(typed) }));
  } else if (q && !exact && Array.from(q).some(isLetter)) {
    results.push(el("button", { type: "button", className: "suggestion create", onclick: () => createWord(q) }, el("span", { textContent: t("＋ Créer ") }), el("strong", { textContent: t("« {q} »", { q }) })));
  }
  results.push(...matches.slice(0, 30).map((w) => el("button", { type: "button", className: "suggestion", onclick: () => addWord(w) },
    el("span", { textContent: "＋" }), " ", displayText(w.text).join(""))));
  const search = el("input", { id: "tag-search", type: "search", value: tv.q, placeholder: t("🔍 Chercher ou créer un mot à ajouter"), autocomplete: "off", autocapitalize: "off", spellcheck: "false",
    oninput: (e) => { tv.q = e.target.value; renderTags(); focusTagSearch(); },
    onkeydown: (e) => {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      if (typed) { if (typed.length) addList(typed); return; }
      const word = cleanItem(q);
      if (!Array.from(word).some(isLetter)) return;
      const w = findWord(bankWords(), word);
      if (!w) createWord(word); else if (inTag.has(w.id)) { toast(t("« {word} » est déjà dans la famille", { word: w.text })); clear(); } else addWord(w);
    } });
  onPasteList(search, addList);

  box.replaceChildren(...[
    el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("← Toutes les familles"), onclick: () => { tv.open = null; renderTags(); } }),
    el("h3", { textContent: `🏷 ${tag}` }),
    rename,
    el("p", { className: "hint", textContent: mine.length ? t("{words} dans cette famille. × sort le mot de la famille (il reste dans tes mots).", { words: plural(mine.length, "mot") }) : t("Aucun mot pour l'instant : ajoute-en ci-dessous.") }),
    mine.length ? el("button", { type: "button", className: "btn btn-go", textContent: t("🎯 Créer une mission avec ces {words}", { words: plural(mine.length, "mot") }), onclick: () => {
      if (!state.children.length) { toast(t("Ajoute d'abord un enfant dans l'onglet Enfants."), "bad"); return; }
      state.draft = { ...newDraft(), lang: bankLang(), word_ids: mine.map((w) => w.id), name: tag, scroll: true };
      location.hash = "#/sessions";
    } }) : null,
    el("div", { className: "picked-words" }, ...(tv.all ? mine : mine.slice(0, 40)).map((w) => el("span", { className: "picked-word" }, displayText(w.text).join(""),
      el("button", { type: "button", className: "tag-x", textContent: "×", "aria-label": t("Sortir {word} de la famille", { word: w.text }),
        onclick: async () => { try { await changeTag([w], { remove: tag }); } catch (_) { return; } renderPanels(); } })))),
    mine.length > 40 && !tv.all ? el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Voir les {n} mots", { n: mine.length }), onclick: () => { tv.all = true; renderTags(); } }) : null,
    el("div", { className: "word-picker" }, search, el("div", { className: "suggestions tag-results" }, ...results)),
    mine.length ? el("button", { type: "button", className: "btn btn-small btn-del-text", textContent: t("🗑 Supprimer cette famille"), onclick: async () => {
      if (!(await askConfirm(t("Supprimer la famille « {tag} » ? Ses {words} restent dans tes mots.", { tag, words: plural(mine.length, "mot") }), { ok: t("Supprimer la famille"), danger: true }))) return;
      try { await changeTag(mine, { remove: tag }); } catch (_) { return; }
      tv.open = null;
      toast(t("Famille supprimée"));
      renderPanels();
    } }) : null,
  ].filter(Boolean));
}
renderTags = withFocus(renderTags);
function focusTagSearch() {
  const i = $("tag-search");
  if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

// ---------------------------------------------------------------------------
// Un mot (chips des lettres, tags, micro, écoute, suppression) : onglet Mots
// ---------------------------------------------------------------------------
function wordItem(w, index, { rerender, remove, meta, extra }) {
  const chips = el("div", { className: "word-chips" });
  displayText(w.text).forEach((ch, ci) => {
    if (ch === " ") chips.append(el("span", { className: "chip-space" }));
    else if (!isLetter(ch)) chips.append(el("span", { className: "chip-fixed", textContent: ch }));
    else {
      const silent = w.silent.includes(ci);
      chips.append(el("button", {
        type: "button", className: "chip" + (silent ? " silent" : ""), textContent: ch, "aria-pressed": silent,
        title: silent ? t("Lettre muette (toucher pour annuler)") : t("Toucher pour marquer comme muette"),
        onclick: async () => {
          const before = w.silent;
          w.silent = silent ? w.silent.filter((x) => x !== ci) : [...w.silent, ci];
          rerender();
          try { await api.patch(`/api/words/${w.id}`, { silent: w.silent }); }
          catch (err) { w.silent = before; rerender(); toast(err.message, "bad"); }
        },
      }));
    }
  });
  if (w.has_audio) chips.append(el("span", { className: "rec-badge", textContent: t("ta voix") }));
  if (meta) chips.append(el("span", { className: "word-meta", textContent: meta }));

  const recording = recorder.isRecording(w.id);
  const mic = el("button", {
    type: "button",
    className: "btn btn-icon btn-mic" + (recording ? " recording" : w.has_audio ? " has-rec" : ""),
    textContent: recording ? "⏹" : "🎙",
    title: recording ? t("Arrêter l'enregistrement") : w.has_audio ? t("Réenregistrer ma voix") : t("Enregistrer ma voix"),
    disabled: !recorder.supported,
    onclick: () => toggleRecord(w, rerender),
  });
  mic.setAttribute("aria-label", t("{action} pour {word}", { action: mic.title, word: w.text }));

  const gphBtn = el("button", {
    type: "button", className: "btn btn-icon btn-secondary btn-gph" + (gphOpen.has(w.id) ? " active" : ""), textContent: "⌒",
    title: t("Sons en blocs : corriger la découpe"), "aria-expanded": String(gphOpen.has(w.id)),
    onclick: () => { if (gphOpen.has(w.id)) gphOpen.delete(w.id); else gphOpen.add(w.id); rerender(); },
  });
  gphBtn.setAttribute("aria-label", t("{action} pour {word}", { action: gphBtn.title, word: w.text }));

  const delVoice = w.has_audio && !recording ? el("button", {
    type: "button", className: "btn btn-small btn-ghost btn-del-voice", textContent: t("🗑 Effacer ma voix"),
    "aria-label": t("{action} pour {word}", { action: t("Effacer ma voix"), word: w.text }),
    onclick: async () => { if (await deleteVoice(w, `/api/words/${w.id}/audio`)) rerender(); },
  }) : null;

  return el("li", { className: "word-item" },
    el("span", { className: "word-num", textContent: index + 1 }),
    el("div", { className: "word-main" }, chips, delVoice, extra || null, gphOpen.has(w.id) ? gphEditor(w, rerender) : null),
    el("div", { className: "word-actions" },
      gphBtn,
      mic,
      el("button", {
        type: "button", className: "btn btn-icon btn-secondary", textContent: "🔊", "aria-label": t("Écouter {word}", { word: w.text }),
        onclick: () => speech.say(w.text, { audioUrl: audioUrl(w), lang: w.lang || "fr" }),
      }),
      el("button", {
        type: "button", className: "btn btn-icon btn-del", textContent: remove.icon, title: remove.label,
        "aria-label": `${remove.label} ${w.text}`, onclick: remove.run,
      }),
    ),
  );
}

// Sons en blocs : l'adulte relie ou sépare les lettres d'un même son quand la découpe automatique se trompe.
const gphOpen = new Set();
function gphEditor(w, rerender) {
  const chars = displayText(w.text);
  const g = graphemes(w.text, w.lang || "fr", w.silent, w.graphemes);
  const joins = new Set(joinsOf(g.units));
  const save = async (next) => {
    const before = w.graphemes;
    w.graphemes = next;
    rerender();
    try { await api.patch(`/api/words/${w.id}`, { graphemes: next }); }
    catch (err) { w.graphemes = before; rerender(); toast(err.message, "bad"); }
  };
  // Aperçu tel que l'enfant le voit : un arc sous chaque bloc de plusieurs lettres.
  const preview = [];
  chars.forEach((ch, ci) => {
    const u = g.unit[ci] >= 0 ? g.units[g.unit[ci]] : null;
    const letter = el("span", { className: "mini" + (w.silent.includes(ci) ? " silent" : ""), textContent: ch });
    if (!u) preview.push(ch === " " ? el("span", { className: "mini-gap" }) : el("span", { className: "chip-fixed", textContent: ch }));
    else if (u.end === u.start) preview.push(letter);
    else if (ci === u.start) preview.push(el("span", { className: "gph gph-show" }, letter));
    else preview[preview.length - 1].append(letter);
  });
  // Entre deux lettres d'un même mot : un bouton pour les relier ou les séparer.
  const links = [];
  chars.forEach((ch, ci) => {
    if (!isLetter(ch)) { links.push(el("span", { className: "gph-gap", textContent: ch === " " ? "\u00a0" : ch })); return; }
    links.push(el("span", { className: "gph-char", textContent: ch }));
    if (!isLetter(chars[ci + 1] || "")) return;
    const on = joins.has(ci);
    links.push(el("button", {
      type: "button", className: "gph-link" + (on ? " on" : ""), "aria-pressed": String(on), textContent: on ? "⌒" : "+",
      "aria-label": on ? t("Séparer {a} et {b}", { a: ch, b: chars[ci + 1] }) : t("Relier {a} et {b}", { a: ch, b: chars[ci + 1] }),
      onclick: () => {
        const next = new Set(joins);
        if (on) next.delete(ci); else next.add(ci);
        save([...next].sort((a, b) => a - b));
      },
    }));
  });
  return el("div", { className: "gph-edit" },
    el("div", { className: "result-word gph-preview" }, ...preview),
    el("div", { className: "gph-links" }, ...links),
    el("p", { className: "hint", textContent: w.graphemes
      ? t("Découpe corrigée à la main. Touche + pour relier deux lettres en un seul son, ⌒ pour les séparer.")
      : t("Découpe automatique. Touche + pour relier deux lettres en un seul son, ⌒ pour les séparer.") }),
    w.graphemes ? el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: t("↺ Revenir à la découpe automatique"), onclick: () => save(null) }) : null);
}

async function toggleRecord(w, rerender) {
  if (recorder.isRecording(w.id)) { recorder.stop(); return; }
  try {
    await recorder.start(w.id, async (blob) => {
      rerender();
      if (!blob) return;
      try {
        const r = await api.put(`/api/words/${w.id}/audio`, blob);
        w.has_audio = true;
        w.audio_v = r.audio_v;
        rerender();
        speech.say(w.text, { audioUrl: audioUrl(w), lang: w.lang || "fr" });
      } catch (err) { toast(err.message, "bad"); }
    });
    rerender();
  } catch (err) {
    micError(err);
  }
}

function micError(err) {
  const name = (err && err.name) || t("Erreur");
  const msg = (err && err.message) || String(err);
  const help = name === "NotAllowedError"
    ? t("Le micro est refusé : autorise-le pour ce site dans les réglages du navigateur, puis recharge la page.")
    : name === "NotFoundError" ? t("Aucun micro trouvé sur cet appareil.") : t("Le micro n'a pas pu démarrer.");
  document.querySelectorAll(".mic-error").forEach((p) => {
    p.textContent = `${help} (${name} : ${msg})`;
    p.classList.remove("hidden");
  });
  clearTimeout(micError.t);
  micError.t = setTimeout(() => document.querySelectorAll(".mic-error").forEach((p) => p.classList.add("hidden")), 15000);
}
