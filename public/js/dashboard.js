/* QG du guide (parent, orthophoniste, enseignant…) : missions, mots tagués, enfants, statistiques. */
import { api } from "./api.js";
import { speech, recorder } from "./audio.js";
import { READ_DEFAULTS, readPages, renderPage } from "./reading.js";
import { readPhoto } from "./ocr.js";
import { $, el, keepFocus, askConfirm, isLetter, displayText, show, toast, FEELINGS, KINDS, KIND_GROUPS, STEP_KINDS, DEFAULT_STEPS, pictureCode, serverLabel } from "./util.js";
import { LEVELS_ORDER } from "./wordlists.js";
import { graphemes, joinsOf } from "./graphemes.js";
import { recordWords } from "./recordall.js";
import { learningCards } from "./learning.js";
import { t, tn, locale, getLang, LANGS } from "./i18n.js";
import { APPS } from "../apps/registry.js";
import { appText } from "./recre.js";

/** Même règle que le serveur : un mot ne diffère pas d'un autre par les majuscules ou les espaces. */
const wordKey = (s) => String(s || "").normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
/** Langue d'un mot : le même texte peut exister en français et en anglais. */
const langOf = (w) => w.lang || "fr";
const sameWord = (a, b) => langOf(a) === langOf(b) && wordKey(a.text) === wordKey(b.text);

const AVATARS = ["🦊", "🐼", "🦁", "🐸", "🐯", "🐨", "🦄", "🐙", "🐧", "🐶", "🐱", "🦖"];
const TABS = ["sessions", "words", "tags", "children", "account", "admin", "news"];
// Les libellés sont des accesseurs : ils sont traduits au moment où on les lit, dans la langue du moment.
const LEVELS = { get help() { return t("💡 Avec aide"); }, get normal() { return t("✏️ Normal"); }, get advanced() { return t("🚀 Avancé"); } };
/** Niveaux du bon mot parmi 3, dans un parcours : le nombre de mots proposés. */
const CHOICE_LEVELS = { get help() { return t("💡 Avec aide (2 mots)"); }, get normal() { return t("✏️ Normal (3 mots)"); }, get advanced() { return t("🚀 Avancé (4 mots)"); } };
const FONTS = [
  { v: "andika", label: "Andika", css: "Andika" },
  { v: "opendyslexic", label: "OpenDyslexic", css: "OpenDyslexic" },
  { v: "lexend", label: "Lexend", css: "Lexend" },
];
const SIZES = [{ v: "normal", label: "Normale" }, { v: "large", label: "Grande" }, { v: "xlarge", label: "Très grande" }];
const THEMES = [
  { v: "cream", label: "Crème" }, { v: "pastel", label: "Pastel" },
  { v: "white", label: "Blanc" }, { v: "contrast", label: "Fort contraste" },
];
const state = {
  children: [], sessions: [], words: [], sessView: { q: "", filter: "all", shown: {} },
  tab: "sessions", draft: null, editChild: null,
  bank: { q: "", tags: [], shown: 40, tagEdit: null }, // filtres de l'onglet Mots
  wordLang: null,                                       // langue des mots montrés dans l'onglet Mots (fr ou en)
  tagView: { open: null, q: "" },                       // onglet Tags : tag ouvert
};

const audioUrl = (w) => (w.has_audio ? `/api/words/${w.id}/audio?v=${w.audio_v}` : null);
const NEW_CODE_MSG = "Un nouveau code déconnecte les appareils déjà ouverts. Continuer ?";
/** « 1 mot », « 3 mots » : traduit ensemble (« {n} mot », « {n} mots »). */
const plural = (n, s, p = s + "s") => tn(n, "{n} " + s, "{n} " + p);

// ---------------------------------------------------------------------------
// Tableau de bord
// ---------------------------------------------------------------------------
export async function showDashboard(tab) {
  // Les tags sont rangés dans l'onglet Mots : #/tags y mène, la partie tags ouverte.
  if (tab === "tags") { tab = "words"; state.tagsOpen = true; }
  if (TABS.includes(tab)) state.tab = tab;
  show("screen-dashboard");
  renderTabs();
  try {
    const [children, sessions, words] = await Promise.all([
      api.get("/api/children"), api.get("/api/sessions"), api.get("/api/words"),
    ]);
    Object.assign(state, { children, sessions, words });
  } catch (err) {
    if (err.status !== 401) toast(err.message, "bad");
    return;
  }
  renderPanels();
}

// Ces listes sont redessinées après chaque action : au clavier, le focus reste sur l'élément touché
// (ou à sa place) au lieu de repartir en haut de la page.
const withFocus = (fn) => (...args) => keepFocus($("screen-dashboard"), () => fn(...args));
renderChildren = withFocus(renderChildren);
renderWordBank = withFocus(renderWordBank);
renderTags = withFocus(renderTags);
renderSessions = withFocus(renderSessions);

function renderTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    const on = tab.dataset.tab === state.tab;
    tab.classList.toggle("active", on);
    if (on) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
  });
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("hidden", p.id !== "panel-" + state.tab));
}

/** Mots de l'onglet Mots : ceux de la langue choisie (celle de l'interface au départ). */
const bankLang = () => state.wordLang || getLang();
const bankWords = () => state.words.filter((w) => langOf(w) === bankLang());
/** Mots qu'on peut mettre dans la mission : une mission ne mélange pas les langues. */
const draftWords = () => state.words.filter((w) => langOf(w) === state.draft.lang);
const childLang = (id) => state.children.find((c) => c.id === id)?.settings?.lang || getLang();
/** Exemple de mot dans les champs de saisie, dans la langue des mots. */
const wordExample = (lang) => (lang === "en" ? "a giraffe" : "la girafe");

/** Choix de la langue des mots : Français / English. */
function wordLangChoice(current, onPick) {
  return el("div", { className: "choices lang-choice", role: "group", "aria-label": t("Langue des mots") },
    el("span", { className: "lang-choice-label", textContent: t("🌍 Mots en") }),
    ...Object.entries(LANGS).map(([code, name]) => el("button", {
      type: "button", className: "choice" + (code === current ? " active" : ""), lang: code, textContent: name,
      "aria-pressed": String(code === current), onclick: () => { if (code !== current) onPick(code); },
    })));
}

function renderPanels() {
  renderChildren();
  renderSessions();
  renderTags();
  renderWordBank();
}

function avatarPicker(current, onPick) {
  return el("div", { className: "avatar-picker", role: "group", "aria-label": t("Choisir un avatar") },
    ...AVATARS.map((a) => el("button", {
      type: "button", className: "avatar-choice" + (a === current ? " active" : ""), textContent: a,
      "aria-label": t("Avatar {a}", { a }), "aria-pressed": String(a === current), onclick: () => onPick(a),
    })));
}

// --- Enfants ---------------------------------------------------------------
async function createChild(name, avatar) {
  // L'enfant reçoit la langue de l'adulte qui le crée ; elle se change sur sa fiche.
  return run(() => api.post("/api/children", { name, avatar, settings: { lang: getLang() } }));
}

function renderChildren() {
  renderChildWizard();
  const ul = $("children-list");
  ul.replaceChildren(...state.children.flatMap((c) => {
    if (state.editChild && state.editChild.id === c.id) {
      const d = state.editChild;
      const input = el("input", { type: "text", value: d.name, maxlength: "40", "aria-label": t("Prénom") });
      input.addEventListener("input", () => (d.name = input.value));
      return el("li", { className: "row row-edit" },
        el("div", { className: "add-row" }, input),
        avatarPicker(d.avatar, (a) => { d.avatar = a; keepFocus($("panel-children"), renderChildren); }),
        settingsEditor(d.settings, () => renderChildren()),
        el("div", { className: "form-actions" },
          el("button", { type: "button", className: "btn btn-ghost", textContent: t("Annuler"), onclick: () => { state.editChild = null; renderChildren(); } }),
          el("button", {
            type: "button", className: "btn btn-go", textContent: t("Enregistrer"),
            onclick: async () => {
              await run(() => api.patch(`/api/children/${c.id}`, { name: d.name, avatar: d.avatar, settings: d.settings }));
              state.editChild = null;
              showDashboard();
            },
          }),
        ),
      );
    }
    const row = el("li", { className: "row" },
      el("span", { className: "row-avatar", textContent: c.avatar }),
      el("strong", { className: "row-title", textContent: c.name }),
      el("span", { className: "row-meta", textContent: (n => n ? plural(n, "mission") : t("aucune mission"))(state.sessions.filter((s) => s.child_id === c.id).length) }),
      el("button", { type: "button", className: "btn btn-small btn-go", textContent: t("📊 Stats"), onclick: () => (location.hash = "#/child/" + c.id) }),
      el("button", {
        type: "button", className: "btn btn-small btn-secondary", textContent: c.access_code ? t("🔑 Accès enfant ✓") : t("🔑 Accès enfant"),
        "aria-expanded": String(state.accessChild === c.id),
        onclick: () => { state.accessChild = state.accessChild === c.id ? null : c.id; renderChildren(); },
      }),
      el("button", {
        type: "button", className: "btn btn-small btn-secondary", textContent: t("✏️ Modifier et réglages"), "aria-label": t("Modifier {name}", { name: c.name }),
        onclick: () => { state.editChild = { id: c.id, name: c.name, avatar: c.avatar, settings: { ...c.settings } }; renderChildren(); },
      }),
      el("button", {
        type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": t("Supprimer {name}", { name: c.name }),
        onclick: async () => {
          if (!(await askConfirm(t("Supprimer {name}, ses missions et ses statistiques ?", { name: c.name }), { ok: t("Supprimer"), danger: true }))) return;
          await run(() => api.del(`/api/children/${c.id}`));
          showDashboard();
        },
      }),
    );
    return state.accessChild === c.id ? [row, el("li", { className: "row row-edit" }, accessBox(c, renderChildren))] : [row];
  }));
  $("children-empty").classList.toggle("hidden", state.children.length > 0 || !!state.childWiz);
}

/** Accès enfant : un code (ou un lien) pour ouvrir ses sessions sans le compte du guide. */
function accessBox(c, rerender) {
  // Le lien porte le code de famille puis le code de l'enfant : sans le premier, le second ne sert à rien.
  const link = c.access_code ? `${location.origin}/#/enfant/${c.family_code}/${c.access_code}` : null;
  const family = String(c.family_code || "").replace(/^(.{5})(.+)$/, "$1-$2");
  const pics = pictureCode(c.access_code);
  const setCode = async (method, code, pictures = false) => {
    let r;
    try { r = await run(() => (method === "DELETE" ? api.del(`/api/children/${c.id}/access`) : api.post(`/api/children/${c.id}/access`, code ? { code } : pictures ? { pictures: true } : {}))); }
    catch (_) { return; } // message déjà affiché
    c.access_code = r.access_code || null;
    if (r.family_code) c.family_code = r.family_code;
    rerender();
  };
  // Code choisi à la main, plus facile à retenir.
  const custom = el("input", { type: "text", maxlength: "20", placeholder: t("ex. LEOFUSEE"), "aria-label": t("Code choisi"), autocapitalize: "characters", spellcheck: "false" });
  const customForm = el("form", { className: "add-row", onsubmit: async (e) => {
    e.preventDefault();
    if (!custom.value.trim()) return;
    if (c.access_code && !(await askConfirm(t(NEW_CODE_MSG), { ok: t("Changer le code") }))) return;
    setCode("POST", custom.value);
  } }, custom, el("button", { type: "submit", className: "btn btn-small btn-secondary", textContent: t("Choisir ce code") }));
  const customHint = el("p", { className: "hint", textContent: t("Ou choisis un code facile à retenir : 6 lettres ou chiffres au moins (les accents et espaces sont ignorés).") });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast(t("Lien copié 👍")); } catch (_) { toast(t("Copie impossible : sélectionne le lien à la main"), "bad"); }
  };
  return el("div", { className: "access-box" },
      el("h3", { textContent: t("🔑 Accès de {name}", { name: c.name }) }),
      c.access_code
        ? el("div", { className: "access-inner" },
            pics
              ? el("p", { className: "hint", textContent: t("La première fois, ouvre ce lien ou scanne le QR code sur l'appareil de {name} : il reste connecté. Pour se reconnecter plus tard, {name} touche « Je suis un enfant » puis ces 5 images dans l'ordre.", { name: c.name }) })
              : el("p", { className: "hint", textContent: t("La première fois, ouvre ce lien ou scanne le QR code sur l'appareil de {name} : il reste connecté. Pour se reconnecter plus tard, {name} touche « Je suis un enfant » et tape ce code.", { name: c.name }) }),
            pics
              ? el("span", { className: "access-pics", "aria-label": t("Code en images : ") + pics.map((p) => t(p[1])).join(", ") }, ...pics.map((p) => el("span", { className: "access-pic", textContent: p[0] })))
              : el("span", { className: "access-code", textContent: c.access_code }),
            qrBox(link, c.name),
            el("span", { className: "access-link", textContent: link }),
            el("p", { className: "hint access-family", textContent: t("Sans le lien ni le QR code, tape d'abord le code de famille {family} sur l'appareil. Il se tape une seule fois.", { family }) }),
            el("p", { className: "hint access-offline", textContent: t("📴 Sans internet : chaque fois que {name} ouvre l'app avec internet, ses missions et La Récré sont gardées sur l'appareil. {name} peut ensuite y jouer sans réseau. Les résultats arrivent ici au retour d'internet. Sur iPhone ou iPad, ajoute l'app à l'écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil »), sinon Safari peut effacer ces données après 7 jours sans ouverture.", { name: c.name }) }),
            el("div", { className: "form-actions" },
              el("button", { type: "button", className: "btn btn-small btn-go", textContent: t("📋 Copier le lien"), onclick: copy }),
              el("button", {
                type: "button", className: "btn btn-small btn-secondary", textContent: t("🔄 Code au hasard"),
                onclick: async () => (await askConfirm(t(NEW_CODE_MSG), { ok: t("Nouveau code") })) && setCode("POST"),
              }),
              el("button", {
                type: "button", className: "btn btn-small btn-secondary", textContent: pics ? t("🔄 Autres images") : t("🐶 Code en images"),
                onclick: async () => (await askConfirm(t(NEW_CODE_MSG), { ok: t("Nouveau code") })) && setCode("POST", null, true),
              }),
              el("button", {
                type: "button", className: "btn btn-small btn-ghost", textContent: t("🚫 Retirer l'accès"),
                onclick: async () => (await askConfirm(t("Retirer l'accès de {name} ? Ses appareils seront déconnectés.", { name: c.name }), { ok: t("Retirer l'accès"), danger: true })) && setCode("DELETE"),
              }),
            ),
            customHint, customForm)
        : el("div", { className: "access-inner" },
            el("p", { className: "hint", textContent: t("Crée un code pour que {name} retrouve toutes ses missions sans passer par ton compte. Seules ses missions sont visibles, sans rien pouvoir modifier.", { name: c.name }) }),
            el("div", { className: "form-actions" },
              el("button", { type: "button", className: "btn btn-small btn-go", textContent: t("🐶 Code en images (conseillé)"), onclick: () => setCode("POST", null, true) }),
              el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: t("Code en lettres au hasard"), onclick: () => setCode("POST") })),
            customHint, customForm),
    );
}

// --- Assistant d'ajout d'enfant : prénom, confort de lecture, accès -------------------
const CHILD_PAGES = ["name", "settings", "access", "done"];
const CHILD_TITLES = { name: "Prénom", settings: "Confort de lecture", access: "Accès", done: "C'est fait" };

function openChildWizard() {
  state.childWiz = { page: "name", name: "", avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], child: null };
  state.editChild = null;
  state.accessChild = null;
  renderChildren();
  $("child-wizard").scrollIntoView({ block: "nearest" });
  $("child-wizard").querySelector("input")?.focus();
}
function closeChildWizard() {
  const created = !!state.childWiz?.child;
  state.childWiz = null;
  if (created) showDashboard("children"); else renderChildren();
}
function childPage(page) {
  state.childWiz.page = page;
  renderChildren();
  $("child-wizard").querySelector(".wizard-q")?.focus({ preventScroll: true });
}

function renderChildWizard() {
  const box = $("child-wizard");
  const w = state.childWiz;
  box.classList.toggle("hidden", !w);
  $("new-child-btn").classList.toggle("hidden", !!w);
  if (!w) { box.replaceChildren(); return; }
  const i = CHILD_PAGES.indexOf(w.page);
  const c = w.child;
  const stepper = el("ol", { className: "wizard-steps" }, ...CHILD_PAGES.map((p, k) => el("li", { className: "wizard-step" + (k === i ? " current" : k < i ? " done" : "") },
    el("span", { className: "wizard-step-btn", "aria-current": k === i ? "step" : null },
      el("span", { className: "wizard-num", "aria-hidden": "true", textContent: k < i ? "✓" : String(k + 1) }),
      el("span", { className: "wizard-label", textContent: t(CHILD_TITLES[p]) })))));
  const q = (text) => el("h4", { className: "wizard-q", tabindex: "-1", textContent: text });
  const nav = (...buttons) => el("div", { className: "form-actions wizard-nav" }, ...buttons);
  const btn = (text, cls, onclick, type = "button") => el("button", { type, className: "btn " + cls, textContent: text, onclick });
  let page;

  if (w.page === "name") {
    // Étape 1 : le prénom et l'avatar. L'enfant est créé en passant à la suite, rien ne se perd si on s'arrête là.
    const input = el("input", { type: "text", maxlength: "40", value: w.name, placeholder: t("Prénom"), "aria-label": t("Prénom de l'enfant"), autocomplete: "off" });
    input.addEventListener("input", () => { w.name = input.value; });
    page = el("form", { className: "wizard-page", onsubmit: async (e) => {
      e.preventDefault();
      if (!w.name.trim()) { input.focus(); return; }
      if (c) {
        try { await run(() => api.patch(`/api/children/${c.id}`, { name: w.name, avatar: w.avatar })); } catch (_) { return; }
        Object.assign(c, { name: w.name.trim(), avatar: w.avatar });
      } else {
        try { w.child = await createChild(w.name, w.avatar); } catch (_) { return; }
        w.child.settings = { ...w.child.settings };
        state.children.push(w.child);
      }
      childPage("settings");
    } },
      q(t("Comment s'appelle l'enfant ?")),
      el("p", { className: "hint", textContent: t("Un prénom ou un surnom suffit. L'avatar l'aide à se repérer.") }),
      el("div", { className: "add-row" }, input),
      avatarPicker(w.avatar, (a) => { w.avatar = a; renderChildren(); }),
      nav(btn(t("Annuler"), "btn-ghost", closeChildWizard), btn(t("Suivant →"), "btn-go", null, "submit")));
  } else if (w.page === "settings") {
    // Étape 2 : le confort de lecture. Les réglages de départ conviennent, on peut passer.
    page = el("div", { className: "wizard-page" },
      q(t("Quel confort de lecture pour {name} ?", { name: c.name })),
      settingsEditor(c.settings, () => renderChildren()),
      nav(btn(t("← Retour"), "btn-secondary", () => { w.name = c.name; childPage("name"); }),
        btn(t("Suivant →"), "btn-go", async () => {
          try { await run(() => api.patch(`/api/children/${c.id}`, { settings: c.settings })); } catch (_) { return; }
          childPage("access");
        })));
  } else if (w.page === "access") {
    // Étape 3 : l'accès de l'enfant sur son appareil. Facultatif : on peut le créer plus tard.
    page = el("div", { className: "wizard-page" },
      q(t("Sur quel appareil joue {name} ?", { name: c.name })),
      el("p", { className: "hint", textContent: t("Si {name} joue sur ton appareil, avec ton compte, passe cette étape. Sinon, crée son accès.", { name: c.name }) }),
      accessBox(c, renderChildren),
      nav(btn(t("← Retour"), "btn-secondary", () => childPage("settings")),
        btn(c.access_code ? t("Suivant →") : t("Passer cette étape"), c.access_code ? "btn-go" : "btn-secondary", () => childPage("done"))));
  } else {
    // Fin : proposer la première mission.
    page = el("div", { className: "wizard-page" },
      q(t("✅ Tout est prêt pour {name}.", { name: `${c.avatar} ${c.name}` })),
      el("p", { className: "hint", textContent: t("Tu peux changer ses réglages et son accès quand tu veux, depuis la liste des enfants.") }),
      nav(btn(t("Terminer"), "btn-secondary", closeChildWizard),
        btn(t("🎯 Préparer une mission pour {name}", { name: c.name }), "btn-go", () => {
          state.childWiz = null;
          state.draft = { ...newDraft(c.id), page: "kind", scroll: true };
          location.hash = "#/sessions";
        })));
  }
  box.replaceChildren(el("h3", { textContent: t("Nouvel enfant") }), stepper, page);
}

/** QR code du lien direct : la tablette de l'enfant le scanne avec son appareil photo et reste connectée. */
function qrBox(link, name) {
  const box = el("figure", { className: "access-qr" },
    el("figcaption", { className: "hint", textContent: t("📷 Ou scanne ce QR code avec l'appareil photo de la tablette de {name}.", { name }) }));
  import("./vendor/qrcode.js").then(({ default: qrcode }) => {
    const qr = qrcode(0, "M");
    qr.addData(link);
    qr.make();
    const n = qr.getModuleCount(), q = 4; // marge blanche de 4 modules, exigée par les lecteurs
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${n + 2 * q} ${n + 2 * q}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", t("QR code du lien d'accès de {name}", { name }));
    svg.setAttribute("shape-rendering", "crispEdges");
    let d = "";
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) d += `M${col + q} ${r + q}h1v1h-1z`;
    const bg = document.createElementNS(ns, "rect");
    bg.setAttribute("width", "100%"); bg.setAttribute("height", "100%"); bg.setAttribute("fill", "#fff");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d); path.setAttribute("fill", "#000");
    svg.append(bg, path);
    box.prepend(svg);
  }).catch(() => box.remove());
  return box;
}

/** Réglages de confort de lecture d'un enfant, appliqués pendant ses sessions. */
function settingsEditor(st, rerender) {
  const choice = (key, options, renderLabel) => el("div", { className: "choices" }, ...options.map((o) => el("button", {
    type: "button", className: "choice" + (st[key] === o.v ? " active" : ""), "aria-pressed": st[key] === o.v,
    onclick: () => { st[key] = o.v; rerender(); },
  }, renderLabel ? renderLabel(o) : t(o.label))));
  const toggle = (key, label) => el("label", { className: "check" },
    el("input", { type: "checkbox", checked: !!st[key], onchange: (e) => { st[key] = e.target.checked; rerender(); } }), " ", t(label));
  const sample = el("div", { className: `settings-preview font-${st.font} theme-${st.theme} ${st.mirror_colors ? "mirror-on" : ""} ${st.syllables ? "syll-on" : ""} ${st.spacing ? "spacing-on" : ""}` },
    ...[["b", "mir-b"], ["o", ""], ["n", "mir-n syl-a"], ["b", "mir-b syl-b"], ["o", "syl-b"], ["n", "mir-n syl-b"]].map(([c, cl], i) =>
      el("span", { className: `mini ${i < 3 ? "syl-a" : "syl-b"} ${st.mirror_colors ? cl : ""}`, textContent: i === 0 && !st.lowercase ? "B" : c })),
    el("span", { className: "preview-sep", textContent: "  " }),
    ...["d", "p", "q", "m"].map((c) => el("span", { className: `mini ${st.mirror_colors ? "mir-" + c : ""}`, textContent: c })),
    // Sons en blocs : « chapeau », avec un arc sous « ch » et sous « eau ».
    ...(st.graphemes ? [el("span", { className: "preview-sep", textContent: "  " }),
      ...[["c", "h"], ["a"], ["p"], ["e", "a", "u"]].map((g) => (g.length > 1
        ? el("span", { className: "gph gph-show" }, ...g.map((c) => el("span", { className: "mini", textContent: c })))
        : el("span", { className: "mini", textContent: g[0] })))] : []));
  return el("div", { className: "settings" },
    el("h3", { textContent: t("⚙️ Réglages de l'enfant") }),
    el("p", { className: "hint", textContent: t("Ce sont ses réglages de départ pour toutes ses missions. Pendant une mission, l'enfant peut les changer avec le bouton ⚙️.") }),
    sample,
    el("h4", { className: "settings-section", textContent: t("🌍 Langue") }),
    el("div", { className: "setting" }, el("span", { textContent: t("Langue des écrans et des consignes") }),
      choice("lang", Object.entries(LANGS).map(([v, label]) => ({ v, label })), (o) => el("span", { lang: o.v, textContent: o.label }))),
    el("h4", { className: "settings-section", textContent: t("📖 Aide à la lecture") }),
    el("div", { className: "setting" }, el("span", { textContent: t("Police") }),
      choice("font", FONTS, (o) => el("span", { style: `font-family:${o.css}`, textContent: o.label }))),
    el("div", { className: "setting" }, el("span", { textContent: t("Taille des lettres") }), choice("size", SIZES)),
    toggle("spacing", "Lettres plus espacées"),
    toggle("mirror_colors", "Lettres qui se ressemblent en couleur (b, d, p, q, m, n)"),
    toggle("syllables", "Syllabes en couleur (mot modèle, corrections, cases en niveau « avec aide »)"),
    toggle("graphemes", "Sons en blocs : un arc sous les lettres qui font un seul son (ch, ou, eau), en orange pour le son travaillé dans la mission"),
    toggle("lowercase", "Mots tout en minuscules (sans majuscule au début)"),
    el("h4", { className: "settings-section", textContent: t("🎨 Écran") }),
    el("div", { className: "setting" }, el("span", { textContent: t("Fond") }), choice("theme", THEMES)),
    toggle("calm", "Mode calme : pas de confettis ni de son d'erreur, moins d'animations"),
    el("h4", { className: "settings-section", textContent: t("🔊 Sons et voix") }),
    toggle("read_aloud", "Lire à voix haute les consignes et les encouragements"),
    el("p", { className: "hint" }, t("Tu peux aussi les enregistrer avec ta voix : "),
      el("a", { href: "#/account", textContent: t("Mon compte → Ma voix pour les consignes") }), "."),
    toggle("sounds", "Bruitages : un petit son quand l'enfant pose une lettre, quand c'est juste et quand c'est faux"),
    el("h4", { className: "settings-section", textContent: t("⏱️ Rythme") }),
    toggle("short_series", "Séries courtes : 5 mots, puis une pause (au lieu de 10)"),
    el("label", { className: "check" },
      el("input", { type: "checkbox", checked: st.pace === "manual", onchange: (e) => { st.pace = e.target.checked ? "manual" : "auto"; rerender(); } }),
      " ", t("L'enfant passe lui-même au mot suivant (et le mot modèle reste affiché)")),
  );
}

// --- Tags et recherche -------------------------------------------------------
const tagKey = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
/** Recherche sans accents ni majuscules : « ecole » trouve « l'école ». */
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function allTags(words) {
  const counts = new Map();
  for (const w of words) for (const t of w.tags || []) {
    const k = tagKey(t);
    const cur = counts.get(k) || { tag: t, n: 0 };
    cur.n++;
    counts.set(k, cur);
  }
  const rank = (t) => { const i = LEVELS_ORDER.indexOf(t); return i < 0 ? 99 : i; };
  return [...counts.values()].sort((a, b) => rank(a.tag) - rank(b.tag) || a.tag.localeCompare(b.tag, locale()));
}

function filterWords(words, q, tags) {
  const f = fold(q.trim());
  const keys = tags.map(tagKey);
  return words.filter((w) => (!f || fold(w.text).includes(f))
    && keys.every((k) => (w.tags || []).some((t) => tagKey(t) === k)));
}

/** Rangée de tags à cocher (filtre). Les niveaux sont toujours visibles, les autres tags sur demande. */
const tagBarOpen = {};
function tagBar(words, selected, onChange, key) {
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
function renderWordBank() {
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
function upsertWord(w) {
  const old = state.words.find((x) => x.id === w.id) || state.words.find((x) => sameWord(x, w));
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

function renderTags() {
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

  const q = tv.q.normalize("NFC").replace(/\s+/g, " ").trim();
  const inTag = new Set(mine.map((w) => w.id));
  const matches = q ? filterWords(bankWords(), q, []).filter((w) => !inTag.has(w.id)) : [];
  const exact = q && bankWords().find((w) => wordKey(w.text) === wordKey(q));
  const addWord = async (w) => { try { await changeTag([w], { add: tag }); } catch (_) { return; } tv.q = ""; renderPanels(); focusTagSearch(); };
  const results = [];
  if (q && !exact && Array.from(q).some(isLetter)) {
    results.push(el("button", { type: "button", className: "suggestion create", onclick: async () => {
      let w;
      try { w = await run(() => api.post("/api/words", { text: q, tags: [tag], lang: bankLang() })); } catch (_) { return; }
      upsertWord(w);
      tv.q = "";
      renderPanels();
      focusTagSearch();
    } }, el("span", { textContent: t("＋ Créer ") }), el("strong", { textContent: t("« {q} »", { q }) })));
  }
  results.push(...matches.slice(0, 30).map((w) => el("button", { type: "button", className: "suggestion", onclick: () => addWord(w) },
    el("span", { textContent: "＋" }), " ", displayText(w.text).join(""))));
  const search = el("input", { id: "tag-search", type: "search", value: tv.q, placeholder: t("🔍 Chercher ou créer un mot à ajouter"), autocomplete: "off", autocapitalize: "off", spellcheck: "false",
    oninput: (e) => { tv.q = e.target.value; renderTags(); focusTagSearch(); },
    onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); (box.querySelector(".tag-results .suggestion:not(.create)") || box.querySelector(".tag-results .create"))?.click(); } } });

  box.replaceChildren(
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
  );
}
function focusTagSearch() {
  const i = $("tag-search");
  if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

// --- Sessions ----------------------------------------------------------------
function renderSessions() {
  const box = $("sessions-by-child");
  const noChild = !state.children.length;
  $("sessions-missing").textContent = noChild ? t("Pour créer une mission, ajoute d'abord un enfant.") : "";
  $("new-session-btn").disabled = noChild;
  const guided = renderGettingStarted();
  $("sessions-missing").classList.toggle("hidden", !noChild || guided);
  renderSessionNext();
  renderSessionForm();

  const byId = new Map(state.words.map((w) => [w.id, w]));
  // Recherche et filtre (À jouer / Déjà jouées), puis 5 missions par enfant et « Voir plus ».
  const sv = state.sessView;
  $("sessions-tools").classList.toggle("hidden", state.sessions.length <= 5);
  $("sessions-filter").replaceChildren(...[["all", "Toutes"], ["todo", "À jouer"], ["done", "Déjà jouées"]].map(([v, label]) => el("button", {
    type: "button", className: "choice" + (sv.filter === v ? " active" : ""), "aria-pressed": String(sv.filter === v), textContent: t(label),
    onclick: () => { sv.filter = v; renderSessions(); },
  })));
  const q = fold(sv.q.trim());
  box.replaceChildren(...state.children.map((c) => {
    const all = state.sessions.filter((s) => s.child_id === c.id);
    const groupOf = (s) => (KINDS[s.kind] || KINDS.spell).group;
    const order = Object.keys(KIND_GROUPS);
    // Rangées par type (Mots, puis Maths), dans l'ordre d'origine à l'intérieur de chaque type.
    const matching = all.filter((s) => (sv.filter === "all" || (sv.filter === "done") === !!s.plays) && (!q || fold(s.name).includes(q)))
      .map((s, i) => [s, i]).sort((a, b) => order.indexOf(groupOf(a[0])) - order.indexOf(groupOf(b[0])) || a[1] - b[1]).map(([s]) => s);
    const shown = sv.shown[c.id] || 5;
    const mine = matching.slice(0, shown);
    const more = matching.length - mine.length;
    const empty = all.length ? t("Aucune mission ne correspond.") : t("Pas encore de mission.");
    return el("section", { className: "child-block" },
      el("h3", {}, el("span", { className: "row-avatar", textContent: c.avatar }), " ", c.name,
        all.length ? el("small", { className: "row-meta", textContent: ` · ${plural(all.length, "mission")}` }) : null),
      !mine.length ? el("p", { className: "empty", textContent: empty }) : null,
      ...order.map((g) => mine.filter((s) => groupOf(s) === g)).filter((list) => list.length).map((list) => el("div", { className: "session-group" },
        el("h4", { className: "kind-group-title", textContent: KIND_GROUPS[groupOf(list[0])] }),
        el("ul", { className: "session-list" }, ...list.map((s) => {
        const mult = s.kind === "mult";
        const read = s.kind === "read";
        const words = s.word_ids.map((id) => byId.get(id)).filter(Boolean);
        const preview = words.slice(0, 8).map((w) => w.text).join(" · ") + (words.length > 8 ? " …" : "");
        const kind = KINDS[s.kind] || KINDS.spell;
        const playable = mult || read || words.length;
        return el("li", { className: "session-card" + (s.plays ? " done" : "") },
          el("div", { className: "session-info" },
            el("strong", { textContent: s.name }),
            el("div", { className: "badges" },
              el("span", { className: "badge", textContent: `${kind.icon} ${kind.label}` }),
              read ? null : el("span", { className: "badge", textContent: s.mode === "continuous" ? t("⏩ Continu") : t("🎯 Correction immédiate") }),
              ["spell", "missing", "syllables"].includes(s.kind || "spell") ? el("span", { className: "badge", textContent: LEVELS[s.level] || LEVELS.normal }) : null,
              s.kind === "path" ? el("span", { className: "badge", textContent: stepsText(s.config.steps) }) : null,
              mult ? el("span", { className: "badge", textContent: multStepsText(multStepsOf(s.config)) }) : null,
            ),
            read
              ? el("span", { className: "row-meta read-excerpt", textContent: `${tn(countWords(s.config.text), "{n} mot", "{n} mots")} : ${excerpt(s.config.text)}` })
              : mult
              ? el("span", { className: "row-meta", textContent: t("Tables de {tables}", { tables: (s.config.tables || []).join(", ") }) + " · " + plural(s.config.count || 10, "calcul") + (s.config.max && s.config.max !== 10 ? " · " + t("jusqu'à × {max}", { max: s.config.max }) : "") })
              : words.length
              ? el("span", { className: "row-meta", textContent: `${plural(words.length, "mot")} : ${preview}` })
              : el("span", { className: "row-meta warn", textContent: t("⚠️ Aucun mot : modifie la mission pour en ajouter.") }),
            el("span", { className: "row-meta", textContent: s.plays ? t("Jouée {n} fois", { n: s.plays }) : t("Pas encore jouée") }),
            s.path && s.path.step > 1 ? el("span", { className: "row-meta", textContent: t("En cours : étape {step} sur {total}", s.path) }) : null,
          ),
          el("div", { className: "session-actions" },
            el("button", { type: "button", className: "btn btn-go", textContent: t("▶ Jouer"), disabled: !playable, onclick: () => (location.hash = "#/play/" + s.id) }),
            el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "✏️", "aria-label": t("Modifier {name}", { name: s.name }),
              onclick: () => openDraft(s, false),
            }),
            el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "⧉", "aria-label": t("Dupliquer {name}", { name: s.name }), title: t("Dupliquer"),
              onclick: () => openDraft(s, true),
            }),
            !mult && s.kind !== "path" && words.length ? el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "📚", "aria-label": t("Faire un parcours avec les mots de {name}", { name: s.name }),
              title: t("Faire un parcours avec ces mots"),
              onclick: () => openDraft(s, true, "path"),
            }) : null,
            el("button", {
              type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": t("Supprimer {name}", { name: s.name }),
              onclick: async () => {
                if (!(await askConfirm(t("Supprimer la mission « {name} » ?", { name: s.name }), { ok: t("Supprimer"), danger: true }))) return;
                await run(() => api.del(`/api/sessions/${s.id}`));
                showDashboard();
              },
            }),
          ),
        );
      })))),
      more > 0 ? el("button", {
        type: "button", className: "btn btn-small btn-ghost", textContent: tn(more, "Voir plus ({n} autre)", "Voir plus ({n} autres)"),
        onclick: () => { sv.shown[c.id] = shown + 10; renderSessions(); },
      }) : null,
    );
  }));
}

// --- Démarrage guidé : un enfant, une mission, et l'enfant joue ------------------
const GS_HIDDEN = "cm-gs-hidden";
/** Carte « Pour bien démarrer » en tête des missions, tant que les 3 étapes ne sont pas faites. Renvoie true si elle est affichée. */
function renderGettingStarted() {
  const box = $("getting-started");
  const child = state.children[0];
  const firstSession = child && state.sessions.find((s) => s.child_id === child.id);
  const done = [!!child, !!firstSession, state.children.some((c) => c.access_code) || state.sessions.some((s) => s.plays)];
  let hidden = false;
  try { hidden = localStorage.getItem(GS_HIDDEN) === "1"; } catch (_) { /* pas de stockage */ }
  const visible = !hidden && !done.every(Boolean);
  box.classList.toggle("hidden", !visible);
  if (!visible) return false;
  const current = done.indexOf(false);
  const step = (i, title, body) => el("li", { className: "gs-step" + (done[i] ? " done" : i === current ? " current" : "") },
    el("span", { className: "gs-num", "aria-hidden": "true", textContent: done[i] ? "✓" : String(i + 1) }),
    el("div", { className: "gs-body" }, el("strong", { textContent: title + (done[i] ? t(" (fait)") : "") }), i === current ? body : null));

  // Étape 1 : le prénom suffit (l'avatar et les réglages se changent plus tard).
  const nameInput = el("input", { type: "text", maxlength: "40", placeholder: t("Prénom"), "aria-label": t("Prénom de l'enfant"), autocomplete: "off" });
  const addChild = el("form", { className: "add-row", onsubmit: async (e) => {
    e.preventDefault();
    if (!nameInput.value.trim()) { nameInput.focus(); return; }
    try { await createChild(nameInput.value, AVATARS[Math.floor(Math.random() * AVATARS.length)]); } catch (_) { return; }
    showDashboard("sessions");
  } }, nameInput, el("button", { type: "submit", className: "btn btn-go", textContent: t("Ajouter") }));
  const addChildBox = el("div", { className: "gs-child" }, addChild);

  // Étape 2 : choisir ses mots, ou essayer tout de suite avec des mots de CP.
  const lang = childLang(child?.id);
  const grade = lang === "en" ? "Reception" : "CP";
  const cpWords = state.words.filter((w) => langOf(w) === lang && (w.tags || []).includes(grade));
  const mission = el("div", { className: "form-actions gs-actions" },
    el("button", { type: "button", className: "btn btn-go", textContent: t("＋ Choisir les mots"), onclick: () => {
      state.draft = { ...newDraft(child.id), page: "content", scroll: true };
      renderSessionForm();
      $("session-search").focus();
    } }),
    cpWords.length >= 6 ? el("button", { type: "button", className: "btn btn-secondary", textContent: t("⚡ Essayer avec 6 mots de {grade}", { grade }), onclick: async (e) => {
      e.target.disabled = true;
      const ids = shuffleCopy(cpWords).slice(0, 6).map((w) => w.id);
      let s;
      try { s = await run(() => api.post("/api/sessions", { child_id: child.id, kind: "spell", mode: "immediate", level: "help", word_ids: ids, name: t("Premiers mots ({grade})", { grade }) })); }
      catch (_) { e.target.disabled = false; return; }
      state.next = { id: s.id, child_id: child.id };
      showDashboard("sessions");
    } }) : null);

  // Étape 3 : jouer ici, ou donner un accès à l'enfant sur son appareil.
  const launch = firstSession ? el("div", { className: "form-actions gs-actions" },
    el("button", { type: "button", className: "btn btn-go", textContent: t("▶ Jouer ici avec {name}", { name: child.name }), onclick: () => (location.hash = "#/play/" + firstSession.id) }),
    el("button", { type: "button", className: "btn btn-secondary", textContent: t("🔑 Sur l'appareil de {name}", { name: child.name }), onclick: () => openAccess(child.id) })) : null;

  box.replaceChildren(
    el("div", { className: "card-head" },
      el("h2", { id: "gs-title", textContent: t("🚀 Pour bien démarrer") }),
      el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Masquer"), onclick: () => {
        try { localStorage.setItem(GS_HIDDEN, "1"); } catch (_) { /* tant pis */ }
        renderSessions();
      } })),
    el("p", { className: "hint", textContent: t("En trois étapes, l'enfant peut jouer. Plus de 400 mots sont déjà prêts à l'emploi.") }),
    el("ol", { className: "gs-steps" },
      step(0, t("Ajouter un enfant"), addChildBox),
      step(1, child ? t("Préparer une mission pour {name}", { name: child.name }) : t("Préparer une mission"), mission),
      step(2, child ? t("Lancer la mission avec {name}", { name: child.name }) : t("Lancer la mission"), launch)));
  if (current === 0 && document.activeElement === document.body) setTimeout(() => nameInput.focus(), 0);
  return true;
}
const shuffleCopy = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/** Ouvre l'onglet Enfants sur l'accès de l'enfant. */
function openAccess(childId) {
  state.accessChild = childId;
  location.hash = "#/children";
}

/** Juste après la création d'une mission : la jouer tout de suite, ou la donner à l'enfant. */
function renderSessionNext() {
  const box = $("session-next");
  const n = state.next;
  const s = n && state.sessions.find((x) => x.id === n.id);
  const c = s && state.children.find((x) => x.id === s.child_id);
  const gsShown = !$("getting-started").classList.contains("hidden");
  box.classList.toggle("hidden", !c || gsShown);
  if (!c || gsShown) return;
  box.replaceChildren(
    el("p", { className: "session-next-title", textContent: t("✅ La mission « {mission} » est prête pour {name}.", { mission: s.name, name: c.name }) }),
    el("p", { className: "hint", textContent: c.access_code
      ? t("{name} la verra en ouvrant son espace enfant.", { name: c.name })
      : t("Pour que {name} la retrouve sur son appareil, crée son accès (un code en images).", { name: c.name }) }),
    el("div", { className: "form-actions gs-actions" },
      el("button", { type: "button", className: "btn btn-go", textContent: t("▶ La jouer maintenant"), onclick: () => { state.next = null; location.hash = "#/play/" + s.id; } }),
      c.access_code ? null : el("button", { type: "button", className: "btn btn-secondary", textContent: t("🔑 Créer l'accès de {name}", { name: c.name }), onclick: () => { state.next = null; openAccess(c.id); } }),
      el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Fermer"), onclick: () => { state.next = null; renderSessionNext(); } })));
}

/** Rappel en tête de la dernière page de l'assistant : pour qui, quelle activité, combien de mots. */
function renderOptionsSummary() {
  const d = state.draft;
  if (!d) return;
  const c = state.children.find((x) => x.id === d.child_id);
  const kind = KINDS[d.kind] || KINDS.spell;
  const parts = [];
  if (c) parts.push(t("Pour {name}", { name: `${c.avatar} ${c.name}` }));
  parts.push(`${kind.icon} ${kind.label}`);
  if (d.kind === "mult") parts.push(t("Tables de {tables}", { tables: d.config.tables.join(", ") }));
  else if (d.kind === "read") parts.push(tn(countWords(d.config.text), "Texte de {n} mot", "Texte de {n} mots"));
  else parts.push(plural(d.word_ids.length, "mot"));
  $("session-recap").textContent = parts.join(" · ");
}

// --- Assistant de mission : une question par page -------------------------------
/** Pages de l'assistant. Avec un seul enfant, il n'y a pas à choisir pour qui. */
const missionPages = () => [...(state.children.length > 1 ? ["child"] : []), "kind", "content", "settings"];
const PAGE_TITLES = { child: "Enfant", kind: "Activité", content: "Contenu", settings: "Réglages" };
/** Le contenu est prêt : des mots, ou au moins une table et une façon de jouer. */
const contentReady = (d) => (d.kind === "mult" ? d.config.tables.length > 0 && d.config.mult_steps.length > 0
  : d.kind === "read" ? countWords(d.config.text) > 0 : d.word_ids.length > 0);
/** Nombre de mots d'un texte à lire. */
const countWords = (text) => (String(text || "").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
/** On peut aller sur une page si toutes celles d'avant sont prêtes (seul le contenu peut manquer). */
const canReach = (d, page) => {
  const pages = missionPages();
  return pages.indexOf(page) <= pages.indexOf("content") || contentReady(d);
};

function goToPage(page) {
  const d = state.draft;
  if (!d || !canReach(d, page)) return;
  d.page = page;
  renderWizard();
  const form = $("session-form");
  form.querySelector(`[data-page="${page}"] .wizard-q`)?.focus({ preventScroll: true });
  if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ block: "start" });
}
function stepPage(delta) {
  const pages = missionPages();
  const i = pages.indexOf(state.draft.page);
  const next = pages[Math.max(0, Math.min(pages.length - 1, i + delta))];
  goToPage(next);
}

/** Montre la page en cours, le fil des étapes et les boutons Retour, Suivant, Créer. */
function renderWizard() {
  const d = state.draft;
  if (!d) return;
  const pages = missionPages();
  if (!pages.includes(d.page)) d.page = pages[0];
  const i = pages.indexOf(d.page);
  const last = i === pages.length - 1;
  document.querySelectorAll("#session-form .wizard-page").forEach((p) => p.classList.toggle("hidden", p.dataset.page !== d.page));
  $("session-stepper").replaceChildren(...pages.map((p, k) => {
    const reach = canReach(d, p);
    return el("li", { className: "wizard-step" + (k === i ? " current" : k < i ? " done" : "") },
      el("button", {
        type: "button", className: "wizard-step-btn", disabled: !reach || k === i, "aria-current": k === i ? "step" : null,
        onclick: () => goToPage(p),
      }, el("span", { className: "wizard-num", "aria-hidden": "true", textContent: k < i ? "✓" : String(k + 1) }),
      el("span", { className: "wizard-label", textContent: t(PAGE_TITLES[p]) })));
  }));
  $("session-content-q").textContent = d.kind === "mult" ? t("Quels calculs ?") : d.kind === "read" ? t("Quel texte ?") : t("Quels mots ?");
  $("session-back").classList.toggle("hidden", i === 0);
  $("session-forward").classList.toggle("hidden", last);
  const blocked = d.page === "content" && !contentReady(d);
  $("session-forward").disabled = blocked;
  $("session-wait").textContent = blocked ? (d.kind === "mult" ? t("Choisis au moins une table pour continuer.")
    : d.kind === "read" ? t("Colle ou scanne un texte pour continuer.") : t("Choisis au moins un mot pour continuer.")) : "";
  // Une mission qui existe déjà s'enregistre depuis n'importe quelle page.
  $("session-create").classList.toggle("hidden", !last && !d.id);
  renderOptionsSummary();
  // L'aperçu se mesure une fois affiché (lignes sur fond de couleur).
  if (d.kind === "read" && d.page === "settings") renderReadPreview();
}

/** Enfants en cartes : on touche la carte de l'enfant pour qui est la mission. */
function renderChildCards() {
  const d = state.draft;
  $("session-children").replaceChildren(...state.children.map((c) => {
    const on = d.child_id === c.id;
    const n = state.sessions.filter((s) => s.child_id === c.id).length;
    return el("button", {
      type: "button", role: "radio", "aria-checked": String(on), className: "child-card" + (on ? " active" : ""),
      onclick: () => {
        d.child_id = c.id;
        // Pas encore de mot choisi : la mission prend la langue de l'enfant.
        if (!d.word_ids.length && d.lang !== childLang(c.id)) { d.lang = childLang(c.id); d.tags = []; }
        renderSessionForm();
        if (!d.id) stepPage(1);
      },
    }, el("span", { className: "child-card-avatar", "aria-hidden": "true", textContent: c.avatar }),
      el("strong", { className: "child-card-name", textContent: c.name }),
      el("small", { className: "child-card-meta", textContent: n ? plural(n, "mission") : t("aucune mission") }));
  }));
}

function newDraft(childId = state.children[0]?.id) {
  return { page: missionPages()[0], child_id: childId, lang: childLang(childId), kind: "spell", config: { tables: [2], count: 5, max: 10, show_model: false, model_time: 0, syl_max: 3, steps: cloneSteps(DEFAULT_STEPS), mult_steps: MULT_STEPS.slice(), mult_order: "groups", text: "", format: childFormat(childId) }, mode: "immediate", level: "normal", article: false, word_ids: [], name: "", q: "", tags: [] };
}
/** Ouvre le formulaire pour modifier une session, ou pour la dupliquer (nouvelle session pré-remplie). */
function openDraft(s, copy, kind = null) {
  state.draft = {
    id: copy ? undefined : s.id, page: copy ? missionPages()[0] : "content", child_id: s.child_id, mode: s.mode, level: s.level || "normal", article: !!s.article,
    kind: s.kind || "spell", config: { tables: [2], count: 5, max: 10, syl_max: 3, text: "", ...(s.config || {}), steps: cloneSteps(s.config?.steps || DEFAULT_STEPS),
      format: { ...childFormat(s.child_id), ...(s.config?.format || {}) } },
    word_ids: s.word_ids.slice(), name: copy ? t("{name} (copie)", { name: s.name }) : s.name, q: "", tags: [],
  };
  // Langue de la mission : celle de ses mots.
  const first = state.words.find((w) => s.word_ids.includes(w.id));
  state.draft.lang = s.kind === "read" ? (s.config?.lang === "en" ? "en" : "fr") : first ? langOf(first) : childLang(s.child_id);
  state.draft.config.mult_steps = s.kind === "mult" ? multStepsOf(s.config || {}) : MULT_STEPS.slice();
  // « Faire un parcours avec ces mots » : mêmes mots, en étapes.
  if (kind) { state.draft.kind = kind; state.draft.name = t("{name} (parcours)", { name: s.name }); }
  renderSessionForm();
  $("session-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderSessionForm() {
  const form = $("session-form");
  form.classList.toggle("hidden", !state.draft);
  if (!state.draft) return;
  const d = state.draft;
  $("session-form-title").textContent = d.id ? t("Modifier la mission") : t("Nouvelle mission");
  $("session-create").textContent = d.id ? t("Enregistrer") : t("Créer la mission");
  if (document.activeElement !== $("session-name")) $("session-name").value = d.name || "";
  if (!state.children.some((c) => c.id === d.child_id)) d.child_id = state.children[0]?.id;
  renderChildCards();
  document.querySelectorAll('input[name="session-mode"]').forEach((r) => (r.checked = r.value === d.mode));
  document.querySelectorAll('input[name="session-level"]').forEach((r) => (r.checked = r.value === d.level));
  $("session-article").checked = !!d.article;
  $("session-model").checked = !!d.config.show_model;
  $("session-model-time").value = String(d.config.model_time || 0);
  $("session-model-time-field").classList.toggle("hidden", !d.config.show_model);
  renderKind();
  renderWordPicker();
  renderWizard();
  if (d.scroll && !$("panel-sessions").classList.contains("hidden")) {
    d.scroll = false;
    setTimeout(() => $("session-form").scrollIntoView({ block: "start" }), 0);
  }
}

/** Le bouton de création attend un enfant, et des mots (ou au moins une table pour les multiplications). */
function updateCreateButton() {
  const d = state.draft;
  if (!d) return;
  renderSylField(); // l'exemple de répartition suit le nombre de mots
  $("session-create").disabled = !d.child_id || !contentReady(d);
  renderWizard();
}

const cloneSteps = (steps) => steps.map((st) => ({ ...st }));

/** Tables : les façons de jouer chaque calcul, toujours dans cet ordre (construire, trouver parmi 3, écrire). */
const MULT_STEPS = ["build", "choose", "type"];
const MULT_STEP_INFO = {
  build: ["🧺", "Construire les groupes", "L'enfant remplit un groupe en y glissant des objets, puis le copie autant de fois qu'il faut. Sous chaque groupe, le total monte : 3, 6, 9…"],
  choose: ["🎯", "Trouver le résultat", "L'enfant voit le calcul et touche le bon résultat parmi 3."],
  type: ["⌨️", "Écrire le résultat", "L'enfant tape le résultat sur un pavé de chiffres, sans propositions."],
};
const multStepsOf = (config) => {
  const raw = Array.isArray(config.mult_steps) ? config.mult_steps : [config.mult_mode || "choose"];
  return MULT_STEPS.filter((m) => raw.includes(m));
};
/** « 🧺 → 🎯 → ⌨️ · 3 étapes », ou le nom de la seule étape. */
function multStepsText(steps) {
  if (steps.length === 1) return `${MULT_STEP_INFO[steps[0]][0]} ${t(MULT_STEP_INFO[steps[0]][1])}`;
  return steps.map((m) => MULT_STEP_INFO[m][0]).join(" → ") + " " + t("pour chaque calcul");
}
/** « 👀 → 🧩 → 🔤 » : les étapes d'un parcours en un coup d'œil. */
function stepsText(steps = []) {
  return steps.map((st) => (KINDS[st.kind] || KINDS.spell).icon).join(" → ") + " · " + t("{n} étapes", { n: steps.length });
}

/** Étapes d'un parcours : une activité et un niveau chacune, de 2 à 4 étapes. */
function renderSteps() {
  const d = state.draft;
  const steps = d.config.steps;
  $("session-steps").replaceChildren(...steps.map((st, i) => el("li", { className: "path-step" },
    el("span", { className: "path-step-n", textContent: t("Étape {n}", { n: i + 1 }) }),
    el("select", {
      "aria-label": t("Activité de l'étape {n}", { n: i + 1 }),
      onchange: (e) => { st.kind = e.target.value; st.level = st.level || "normal"; renderSteps(); renderSylField(); renderOptionsSummary(); },
    }, ...STEP_KINDS.map((k) => el("option", { value: k, selected: st.kind === k, textContent: `${KINDS[k].icon} ${KINDS[k].label}` }))),
    el("select", {
      "aria-label": t("Niveau de l'étape {n}", { n: i + 1 }),
      onchange: (e) => { st.level = e.target.value; },
    }, ...Object.entries(st.kind === "choose" ? CHOICE_LEVELS : LEVELS).map(([v, label]) => el("option", { value: v, selected: (st.level || "normal") === v, textContent: label }))),
    el("button", {
      type: "button", className: "btn btn-icon btn-del", textContent: "✕", "aria-label": t("Retirer l'étape {n}", { n: i + 1 }),
      disabled: steps.length <= 2, onclick: () => { steps.splice(i, 1); renderSteps(); renderSylField(); renderOptionsSummary(); },
    }))));
  $("session-step-add").disabled = steps.length >= 4;
}

/** La mission fait-elle assembler des syllabes (seule ou comme étape d'un parcours) ? */
const usesSyllables = (d) => d.kind === "syllables" || (d.kind === "path" && d.config.steps.some((st) => st.kind === "syllables"));

/** Syllabes : combien de mots au plus sur un écran. Les mots sont répartis au plus juste entre les écrans. */
function renderSylField() {
  const d = state.draft;
  const on = usesSyllables(d);
  $("session-syl-field").classList.toggle("hidden", !on);
  if (!on) return;
  const max = d.config.syl_max || 3;
  $("session-syl-max").value = String(max);
  const n = d.word_ids.length;
  const k = Math.ceil(Math.min(n, 10) / max);
  const sizes = Array.from({ length: k }, (_, i) => Math.round(((i + 1) * Math.min(n, 10)) / k) - Math.round((i * Math.min(n, 10)) / k));
  const example = n > max && n <= 10 ? " " + t("Avec ces {n} mots : {sizes} mots.", { n, sizes: sizes.join(t(" puis ")) }) : "";
  $("session-syl-hint").textContent = t("Les syllabes de plusieurs mots sont mélangées, et l'enfant reforme chaque mot.") + " "
    + t("Les mots sont répartis au plus juste entre les écrans : 5 mots avec 3 au plus, ça fait 3 puis 2.") + example
    + " " + t("Avec aide : l'ampoule place la syllabe suivante. Avancé : quelques syllabes en trop se glissent parmi les bonnes.");
}

// --- Lecture d'un texte : le texte (collé ou scanné) et sa mise en forme ---------------
const MAX_READ_TEXT = 6000;
/** Mise en forme de départ : celle de l'enfant (police, taille, couleurs), avec des espaces larges. */
function childFormat(childId) {
  const st = state.children.find((c) => c.id === childId)?.settings || {};
  return { ...READ_DEFAULTS, font: st.font || READ_DEFAULTS.font, size: st.size === "xlarge" ? "xlarge" : "large",
    syllables: st.syllables ?? READ_DEFAULTS.syllables, mirror: !!st.mirror_colors, sounds: !!st.graphemes, letters: !!st.spacing };
}
/** Début d'un texte, pour la liste des missions. */
const excerpt = (text, n = 90) => { const s = String(text || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n).replace(/\s\S*$/, "") + " …" : s; };

function renderRead() {
  const d = state.draft;
  $("session-read-lang").replaceChildren(wordLangChoice(d.lang, (lang) => { d.lang = lang; renderRead(); }));
  $("session-read-lang").firstChild.setAttribute("aria-label", t("Langue du texte"));
  $("session-read-lang").querySelector(".lang-choice-label").textContent = t("🌍 Texte en");
  if ($("session-read-text").value !== d.config.text) $("session-read-text").value = d.config.text || "";
  renderReadCount();
  renderReadFormat();
}
function renderReadCount() {
  const text = state.draft.config.text || "";
  const n = countWords(text);
  $("session-read-count").textContent = n ? tn(n, "{n} mot", "{n} mots") + " · " + t("{n} caractères sur {max}", { n: text.length, max: MAX_READ_TEXT }) : "";
  $("session-read-clear").classList.toggle("hidden", !text);
  renderReadPreview();
}

/** Choix de la mise en forme : des boutons pour les valeurs, des cases pour les aides. */
const READ_CHOICES = [
  ["chunk", "Le texte s'affiche", [["all", "en entier"], ["para", "un paragraphe à la fois"], ["sentence", "une phrase à la fois"]]],
  ["font", "Police", [["andika", "Andika"], ["opendyslexic", "OpenDyslexic"], ["lexend", "Lexend"]]],
  ["size", "Taille des lettres", [["normal", "A"], ["large", "A+"], ["xlarge", "A++"]]],
  ["line", "Espace entre les lignes", [["normal", "normal"], ["large", "grand"], ["xlarge", "très grand"]]],
  ["words", "Espace entre les mots", [["normal", "normal"], ["large", "grand"]]],
];
const READ_CHECKS = [
  ["syllables", "Syllabes en couleur (une sur deux)"],
  ["mirror", "b d p q en couleur"],
  ["sounds", "Sons en blocs (« ou », « ch »… reliés par un arc)"],
  ["letters", "Lettres espacées"],
  ["alt_lines", "Une ligne sur deux sur fond de couleur"],
];
function renderReadFormat() {
  const f = state.draft.config.format;
  const set = (k, v) => { f[k] = v; keepFocus($("session-read-options"), renderReadFormat); };
  $("session-read-options").replaceChildren(
    ...READ_CHOICES.map(([k, label, opts]) => el("div", { className: "read-format-row", role: "group", "aria-label": t(label) },
      el("span", { textContent: t(label) }),
      el("div", { className: "read-format-choices" }, ...opts.map(([v, text]) => el("button", {
        type: "button", className: "choice" + (f[k] === v ? " active" : ""), "aria-pressed": String(f[k] === v), textContent: t(text),
        onclick: () => set(k, v),
      }))))),
    ...READ_CHECKS.map(([k, label]) => el("label", { className: "check" },
      el("input", { type: "checkbox", checked: !!f[k], onchange: (e) => set(k, e.target.checked) }), " " + t(label))));
  renderReadPreview();
}
function renderReadPreview() {
  const d = state.draft;
  if (!d || d.kind !== "read") return;
  const pages = readPages(d.config.text, d.config.format.chunk);
  const box = $("session-read-preview");
  if (!pages.length) { box.className = ""; box.replaceChildren(el("p", { className: "hint", textContent: t("Le texte apparaîtra ici.") })); return; }
  renderPage(box, pages[0], d.config.format, d.lang);
  if (pages.length > 1) box.append(el("p", { className: "hint", textContent: tn(pages.length, "{n} partie", "{n} parties") + " · " + t("l'enfant passe à la suivante quand il veut.") }));
}

/** Photo d'une page : le texte lu est ajouté à la fin, à relire. */
async function scanPage(file) {
  const d = state.draft;
  const status = $("session-read-ocr");
  const btn = $("session-read-scan");
  btn.disabled = true;
  status.textContent = t("Lecture de la photo…");
  try {
    const text = await readPhoto(file, d.lang, (p) => { status.textContent = t("Lecture de la photo… {p} %", { p: Math.round(p * 100) }); });
    if (state.draft !== d) return;
    if (!text) { status.textContent = t("Aucun texte trouvé sur la photo. Essaie avec une photo plus nette et bien éclairée."); return; }
    d.config.text = ((d.config.text || "").trim() ? d.config.text.trim() + "\n\n" : "") + text;
    if (d.config.text.length > MAX_READ_TEXT) d.config.text = d.config.text.slice(0, MAX_READ_TEXT);
    status.textContent = tn(countWords(text), "{n} mot lu sur la photo. Relis le texte et corrige-le si besoin.", "{n} mots lus sur la photo. Relis le texte et corrige-le si besoin.");
    renderRead();
    updateCreateButton();
  } catch (err) {
    console.warn(err);
    status.textContent = t("La photo n'a pas pu être lue. Tu peux coller le texte à la place.");
  } finally {
    btn.disabled = false;
  }
}

/** Type d'activité : montre seulement les réglages utiles. */
function renderKind() {
  const d = state.draft;
  $("session-kinds").replaceChildren(...Object.entries(KIND_GROUPS).map(([g, title]) => el("div", { className: "kind-group", role: "group", "aria-label": title },
    el("p", { className: "kind-group-title", "aria-hidden": "true", textContent: title }),
    el("div", { className: "kind-choices" }, ...Object.entries(KINDS).filter(([, v]) => v.group === g).map(([k, v]) => el("button", {
      type: "button", role: "radio", "aria-checked": String(d.kind === k), className: "kind-choice" + (d.kind === k ? " active" : ""),
      onclick: () => { d.kind = k; renderKind(); },
    }, el("span", { className: "kind-icon", textContent: v.icon }), el("span", { textContent: v.label })))))));
  const mult = d.kind === "mult";
  const read = d.kind === "read";
  $("session-mult").classList.toggle("hidden", !mult);
  $("session-words-field").classList.toggle("hidden", mult || read);
  $("session-read").classList.toggle("hidden", !read);
  $("session-read-format").classList.toggle("hidden", !read);
  $("session-mode-field").classList.toggle("hidden", read);
  $("session-level-field").classList.toggle("hidden", mult || read || d.kind === "choose" || d.kind === "path");
  $("session-article-field").classList.toggle("hidden", mult || read || d.kind === "choose");
  if (read) renderRead();
  $("session-path").classList.toggle("hidden", d.kind !== "path");
  if (d.kind === "path") renderSteps();
  renderSylField();
  $("session-model-field").classList.toggle("hidden", mult || read);
  $("session-tables").replaceChildren(...Array.from({ length: 10 }, (_, i) => i + 1).map((tb) => {
    const on = d.config.tables.includes(tb);
    return el("button", {
      type: "button", className: "table-choice" + (on ? " active" : ""), "aria-pressed": String(on), textContent: `× ${tb}`,
      onclick: () => { d.config.tables = on ? d.config.tables.filter((x) => x !== tb) : [...d.config.tables, tb].sort((a, b) => a - b); renderKind(); },
    });
  }));
  $("session-count").value = String(d.config.count || 10);
  $("session-max").value = String(d.config.max || 10);
  // Façons de jouer : l'adulte peut en retirer (par exemple la construction, pour un enfant qui a compris).
  const ms = d.config.mult_steps;
  $("session-mult-mode").replaceChildren(...MULT_STEPS.map((v, i) => {
    const [icon, title, help] = MULT_STEP_INFO[v];
    const on = ms.includes(v);
    return el("label", { className: "mode" },
      el("input", { type: "checkbox", value: v, checked: on, disabled: on && ms.length === 1,
        onchange: (e) => { d.config.mult_steps = MULT_STEPS.filter((m) => (m === v ? e.target.checked : ms.includes(m))); renderKind(); } }),
      el("span", { className: "mode-box" }, el("span", { className: "mode-icon", textContent: icon }), el("strong", { textContent: `${i + 1}. ${t(title)}` }), el("small", { textContent: t(help) })));
  }));
  $("session-mult-hint").textContent = ms.length > 1
    ? t("Chaque calcul passe par ces façons de jouer, l'une après l'autre. Ensuite, on passe au calcul suivant.")
    : t("Une seule façon de jouer pour tous les calculs.");
  const order = d.config.mult_order === "items" ? "items" : "groups";
  $("session-mult-order").replaceChildren(...[
    ["groups", "4 groupes de 3", "4 × 3, c'est 4 fois 3 : 4 paniers de 3 pommes."],
    ["items", "3 groupes de 4", "4 × 3, c'est 3 fois 4 : 3 paniers de 4 pommes."],
  ].map(([v, title, help]) => el("label", { className: "mode" },
    el("input", { type: "radio", name: "session-mult-order", value: v, checked: order === v, onchange: () => { d.config.mult_order = v; } }),
    el("span", { className: "mode-box" }, el("strong", { textContent: t(title) }), el("small", { textContent: t(help) })))));
  $("session-mult-order-field").classList.toggle("hidden", !ms.includes("build") && !ms.includes("choose"));
  $("session-mult-help-field").classList.toggle("hidden", !ms.includes("choose"));
  const tb = d.config.tables[0] || 4, max = d.config.max || 10;
  $("session-max-hint").textContent = t("Avec {max}, on ne va pas plus loin que {tb} × {max}.", { max, tb });
  $("session-mult-help").checked = d.level === "help";
  updateCreateButton();
  renderOptionsSummary();
}

/** Choix des mots d'une session : recherche (auto-complétion), tags, création directe. */
function renderWordPicker() {
  const d = state.draft;
  if (!d.lang) d.lang = childLang(d.child_id);
  const byId = new Map(draftWords().map((w) => [w.id, w]));
  d.word_ids = d.word_ids.filter((id) => byId.has(id));
  const chosen = new Set(d.word_ids);
  $("session-lang").replaceChildren(wordLangChoice(d.lang, async (lang) => {
    if (d.word_ids.length && !(await askConfirm(t("Une mission garde une seule langue. Changer de langue retire les mots déjà choisis ?"), { ok: t("Changer de langue") }))) return;
    Object.assign(d, { lang, word_ids: [], tags: [], q: "" });
    renderWordPicker();
  }));
  $("session-search").placeholder = t("🔍 Chercher ou créer un mot (ex. {example})", { example: wordExample(d.lang) });

  // Mots choisis, dans l'ordre.
  $("session-chosen-title").textContent = d.word_ids.length ? t("Mots de la mission ({n})", { n: d.word_ids.length }) : t("Aucun mot choisi pour l'instant");
  $("session-chosen").replaceChildren(...d.word_ids.map((id, i) => el("span", { className: "picked-word" },
    el("small", { textContent: i + 1 }), " ", displayText(byId.get(id).text).join(""),
    el("button", { type: "button", className: "tag-x", textContent: "×", "aria-label": t("Retirer {word}", { word: byId.get(id).text }),
      onclick: () => { d.word_ids = d.word_ids.filter((x) => x !== id); renderWordPicker(); } }))));
  $("session-clear").classList.toggle("hidden", d.word_ids.length < 2);
  // Mots sans voix enregistrée : la voix de l'appareil sera utilisée (moins naturelle).
  const novoice = d.word_ids.map((id) => byId.get(id)).filter((w) => !w.has_audio);
  $("session-novoice").classList.toggle("hidden", !novoice.length || !recorder.supported);
  $("session-novoice-text").textContent = novoice.length === d.word_ids.length
    ? (novoice.length > 1 ? t("🔈 Aucun de ces mots n'a ta voix : la voix de l'appareil sera utilisée.") : t("🔈 Ce mot n'a pas ta voix : la voix de l'appareil sera utilisée."))
    : t("🔈 {words} sans ta voix : la voix de l'appareil sera utilisée.", { words: plural(novoice.length, "mot") });

  if (document.activeElement !== $("session-search")) $("session-search").value = d.q;
  $("session-tags").replaceChildren(tagBar(draftWords(), d.tags, (tags) => { d.tags = tags; renderWordPicker(); }, "session"));

  const q = d.q.normalize("NFC").replace(/\s+/g, " ").trim();
  const searching = !!(q || d.tags.length);
  const matches = searching ? filterWords(draftWords(), q, d.tags).filter((w) => !chosen.has(w.id)) : [];
  const exact = q && draftWords().find((w) => wordKey(w.text) === wordKey(q));
  const results = [];
  if (q && !exact && Array.from(q).some(isLetter)) {
    results.push(el("button", { type: "button", className: "suggestion create", onclick: () => createAndPick(q) },
      el("span", { textContent: t("＋ Créer ") }), el("strong", { textContent: t("« {q} »", { q }) }),
      d.tags.length ? el("small", { textContent: ` (🏷 ${d.tags.join(", ")})` }) : null));
  }
  results.push(...matches.slice(0, 40).map((w) => el("button", {
    type: "button", className: "suggestion", onclick: () => { d.word_ids.push(w.id); renderWordPicker(); },
  }, el("span", { textContent: "＋" }), " ", displayText(w.text).join(""), w.has_audio ? el("span", { textContent: " 🎙" }) : null)));
  $("session-results").replaceChildren(...results);
  $("session-results-hint").textContent = !searching
    ? t("Tape un mot ou touche une famille pour trouver des mots.")
    : matches.length > 40 ? t("40 mots affichés sur {n}.", { n: matches.length }) : matches.length || results.length ? "" : t("Aucun mot trouvé.");
  const addAll = $("session-add-all");
  addAll.classList.toggle("hidden", matches.length < 2);
  addAll.textContent = t("＋ Ajouter les {n} mots trouvés", { n: matches.length });
  updateCreateButton();
}

async function createAndPick(text) {
  const d = state.draft;
  let w;
  try { w = await run(() => api.post("/api/words", { text, tags: d.tags, lang: d.lang })); } catch (_) { return; }
  const before = state.words.find((x) => x.id !== w.id && sameWord(x, w));
  if (before) d.word_ids = d.word_ids.filter((id) => id !== before.id); // mot de départ : il vient de changer d'identifiant
  upsertWord(w);
  if (!d.word_ids.includes(w.id)) d.word_ids.push(w.id);
  d.q = "";
  $("session-search").value = "";
  toast(w.created ? t("« {word} » ajouté à tes mots 👍", { word: w.text }) : t("« {word} » ajouté à la mission", { word: w.text }));
  renderWordPicker();
  renderWordBank();
  $("session-search").focus();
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

  return el("li", { className: "word-item" },
    el("span", { className: "word-num", textContent: index + 1 }),
    el("div", { className: "word-main" }, chips, extra || null, gphOpen.has(w.id) ? gphEditor(w, rerender) : null),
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

// ---------------------------------------------------------------------------
// Statistiques d'un enfant
// ---------------------------------------------------------------------------
export async function showChildStats(id) {
  show("screen-stats");
  $("stats-body").replaceChildren(el("p", { className: "empty", textContent: t("Chargement…") }));
  let st;
  try { st = await api.get(`/api/children/${id}/stats`); } catch (err) {
    if (err.status !== 401) { toast(err.message, "bad"); location.hash = "#/children"; }
    return;
  }
  $("stats-avatar").textContent = st.child.avatar;
  $("stats-title").textContent = st.child.name;
  const pct = (rate) => (rate == null ? "–" : Math.round(rate * 100) + " %");
  const nEvals = Object.values(st.evals).reduce((a, b) => a + b, 0);
  const feel = st.eval_avg == null ? null : FEELINGS[Math.min(4, Math.max(0, Math.round(st.eval_avg) - 1))];

  const tiles = el("div", { className: "stat-tiles" },
    statTile(t("Missions"), String(st.sessions_count), tn(st.sessions_played, "{n} jouée", "{n} jouées")),
    // Mots et calculs séparés, et les mots trouvés avec l'ampoule comptés à part.
    statTile(t("Mots réussis sans aide"), pct(st.success_rate), st.words_played
      ? tn(st.words_played, "sur {n} mot joué", "sur {n} mots joués") + (st.words_helped ? " · " + tn(st.words_helped, "{n} réussi avec aide", "{n} réussis avec aide") : "")
      : t("pas encore de mot joué")),
    ...(st.mults_played ? [statTile(t("Calculs réussis"), pct(st.mults_success_rate), tn(st.mults_played, "sur {n} calcul joué", "sur {n} calculs joués"))] : []),
    statTile(t("Ressenti moyen"), feel ? feel.emoji : "–", feel ? `${feel.label} (${plural(nEvals, "avis", "avis")})` : t("pas encore d'avis")),
  );

  const maxEval = Math.max(1, ...Object.values(st.evals));
  const evalBars = el("div", { className: "card" },
    el("h2", { textContent: t("Comment {name} a trouvé les missions", { name: st.child.name }) }),
    el("ul", { className: "feel-bars" }, ...FEELINGS.map((f) => el("li", {},
      el("span", { className: "feel-emoji", textContent: f.emoji }),
      el("span", { className: "feel-label", textContent: f.label }),
      el("span", { className: "bar" }, el("span", { className: "bar-fill", style: `width:${(st.evals[f.level] / maxEval) * 100}%` })),
      el("span", { className: "feel-n", textContent: st.evals[f.level] }),
    ))),
  );

  const hard = el("div", { className: "card" },
    el("h2", { textContent: t("Mots les plus difficiles") }),
    st.hardest.length
      ? el("ul", { className: "rows" }, ...st.hardest.map((h) => el("li", { className: "row" },
          el("strong", { className: "row-title", textContent: displayText(h.text).join("") }),
          el("span", { className: "row-meta", textContent: t("raté {fails} fois sur {tries}", h) }),
          el("span", { className: "row-meta", textContent: tn(h.avg_attempts, "{n} essai en moyenne", "{n} essais en moyenne") }),
        )))
      : el("p", { className: "empty", textContent: t("Aucun mot raté pour l'instant. 🎉") }),
  );
  const history = el("div", { className: "card" },
    el("h2", { textContent: t("Historique des missions") }),
    el("p", { className: "empty", textContent: t("Chargement…") }));
  const reset = el("div", { className: "card reset-card" },
    el("h2", { textContent: t("Remettre à zéro") }),
    el("p", { className: "hint", textContent: t("Efface les statistiques, l'historique et les ressentis de {name}. Les missions, les mots, les réglages et l'album d'autocollants sont gardés, et les missions repartent de 0.", { name: st.child.name }) }),
    el("button", {
      type: "button", className: "btn btn-small btn-del-text", textContent: t("🗑 Remettre les stats à zéro"),
      onclick: async () => {
        if (!(await askConfirm(t("Effacer toutes les statistiques et l'historique de {name} ? C'est définitif.", { name: st.child.name }), { ok: t("Tout effacer"), danger: true }))) return;
        try { await run(() => api.del(`/api/children/${id}/stats`)); } catch (_) { return; }
        toast(t("Statistiques remises à zéro"));
        showChildStats(id);
      },
    }));
  const learning = learningCards(st, {
    onPlayDaily: () => (location.hash = `#/daily/${id}`),
    onPlayDailyMult: () => (location.hash = `#/daily-mult/${id}`),
    onAdvance: async () => {
      try { await run(() => api.post(`/api/children/${id}/advance`, { days: 1 })); } catch (_) { return; }
      toast(t("Un jour a passé pour les révisions ⏩"), "good");
      showChildStats(id);
    },
  });
  // Bilan imprimable (ou en PDF) à apporter chez l'orthophoniste.
  const today = new Date().toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  const printBar = el("div", { className: "print-bar" },
    el("p", { className: "print-only print-head", textContent: t("Bilan de {name} au {date}, préparé avec Cartable Malin.", { name: st.child.name, date: today }) }),
    el("button", {
      type: "button", className: "btn btn-small btn-secondary no-print", textContent: t("🖨 Imprimer le bilan (orthophoniste, enseignant)"),
      onclick: () => {
        document.querySelectorAll("#stats-body details").forEach((d) => (d.open = true));
        window.print();
      },
    }));
  const recre = el("div", { className: "card recre-card" },
    el("h2", { textContent: t("🛝 La Récré") }),
    el("p", { className: "empty", textContent: t("Chargement…") }));
  // Hors connexion : la dernière fois que l'appareil de l'enfant a pris ses missions.
  const synced = st.child.synced_at
    ? el("p", { className: "hint synced-at", textContent: t("📱 Dernière mise à jour des missions sur l'appareil de {name} : {date}.", { name: st.child.name, date: fmtDate(st.child.synced_at) }) })
    : null;
  $("stats-body").replaceChildren(printBar, tiles, ...(synced ? [synced] : []), learning[0], history, ...learning.slice(1), hard, evalBars, recre, reset);
  renderRecreCard(recre, id, st.child.name);
  try {
    renderHistory(history, await api.get(`/api/children/${id}/history`));
  } catch (err) {
    history.lastChild.textContent = err.message;
  }
}

/** Études sur lesquelles s'appuie La Récré (toutes ouvertes et vérifiées). */
const RECRE_STUDIES = [
  { ref: "Franceschini et al., 2017, Scientific Reports", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5517521",
    text: "28 enfants dyslexiques anglophones, 9 séances de 80 minutes de mini-jeux d'action en 2 semaines. Ils lisent les mots et les pseudo-mots plus vite, sans faire moins d'erreurs. Les jeux sans action ne changent rien. L'échantillon est petit." },
  { ref: "Ronimus et al., 2019, Educational Technology Research and Development", url: "https://link.springer.com/article/10.1007/s11423-019-09658-3",
    text: "37 élèves finlandais de 2e année en difficulté, 6 semaines de jeu GraphoLearn. Ils progressent en lecture de mots, pas en orthographe, en fluence ni en compréhension. Les progrès suivent l'attention que l'enfant porte à la tâche, pas le plaisir ni le temps passé." },
  { ref: "Glatz et al., 2023, PeerJ", url: "https://peerj.com/articles/15499",
    text: "247 élèves belges et néerlandais de première année, jeu GraphoGame. La correspondance lettre-son s'améliore nettement, la fluence un peu. L'article rappelle une méta-analyse de 19 études GraphoGame où l'effet moyen sur la fluence est proche de zéro." },
  { ref: "Menestrina et al., 2021, Sustainability", url: "https://www.mdpi.com/2071-1050/13/18/10334",
    text: "Un jeu sérieux conçu avec des enfants dyslexiques. Une histoire leur donne plus envie de revenir que des points ou des badges. Ils lisent peu les textes à l'écran : il faut des consignes à l'oral et des commandes simples." },
];

/** Fiche explicative de La Récré pour le guide : objectif, construction, études, limites. */
function recreInfo() {
  const list = (items) => el("ul", { className: "recre-info-list" }, ...items.map((x) => el("li", { textContent: t(x) })));
  return el("details", { className: "recre-info" },
    el("summary", { className: "btn btn-small btn-ghost", textContent: t("📖 La Récré : pourquoi et comment") }),
    el("h3", { textContent: t("À quoi elle sert") }),
    list([
      "Donner à l'enfant un temps de jeu qui entraîne ce qu'il apprend en mission : écrire ou reconnaître un mot entendu, faire des additions, des soustractions et ses tables.",
      "Lui laisser le choix : il ouvre La Récré quand il veut, sans que personne le lui demande.",
      "Lui faire revoir ses propres mots dans un autre décor, pour qu'il rencontre plus souvent la même orthographe.",
    ]),
    el("h3", { textContent: t("Comment elle est construite") }),
    list([
      "Chaque jeu reprend le geste d'un exercice des missions, dans un autre décor, et ne travaille qu'un type d'exercice : les mots ou le calcul. Le Jardin des mots, La Route des lettres et Le Puzzle des mots reprennent « Recomposer le mot », et La Fusée des mots reprend « Le bon mot parmi 3 ». Dans les jeux de calcul, l'enfant choisit le résultat parmi 3, ou pose chaque résultat sur son calcul dans le puzzle.",
      "Pas de score, d'étoiles, de vies ni de chrono. Une erreur fait rejouer sans rien perdre. Ce qui reste de la partie, c'est un jardin qui pousse, des cartes postales, des planètes dans une galaxie ou des images dans un album.",
      "Les aides de lecture des missions marchent aussi : police, taille, fond, b/d/p/q en couleur, lettres muettes grisées, voix enregistrée par le guide. Le mode calme coupe les animations.",
      "Les parties ne changent ni les révisions ni les stats des missions. Le suivi des progrès reste celui des missions.",
    ]),
    el("h3", { textContent: t("Les études sur lesquelles on s'appuie") }),
    el("ul", { className: "recre-info-list recre-studies" }, ...RECRE_STUDIES.map((st) => el("li", {},
      el("a", { href: st.url, target: "_blank", rel: "noopener", textContent: st.ref }),
      el("span", { textContent: " : " + t(st.text) })))),
    el("p", { textContent: t("Ce qu'on en retient : un jeu entraîne surtout ce qu'il fait répéter, et il aide quand l'enfant est concentré sur la tâche. Les jeux de La Récré reprennent donc les exercices des missions, avec les mots de l'enfant, et un décor qui évolue à la place des points.") }),
    el("h3", { textContent: t("Ses limites") }),
    list([
      "La Récré complète les missions. Elle ne remplace pas une rééducation, par exemple avec un orthophoniste.",
      "Les études portent sur d'autres jeux et d'autres langues que le français (anglais, finnois, néerlandais). On ne promet aucun effet thérapeutique.",
      "Les compteurs disent ce que l'enfant a ouvert et travaillé. Ce n'est pas une évaluation.",
    ]));
}

/**
 * La Récré dans la fiche de l'enfant : les applis (toutes installées par défaut), ce que l'enfant y a fait,
 * et un bouton pour désinstaller ou réinstaller chacune.
 */
async function renderRecreCard(box, childId, name) {
  const title = box.firstChild;
  let rows;
  try { rows = await api.get(`/api/children/${childId}/apps`); } catch (err) { box.lastChild.textContent = err.message; return; }
  const byId = new Map(rows.map((r) => [r.app_id, r]));
  const info = recreInfo();
  const draw = () => box.replaceChildren(title,
    el("p", { className: "hint", textContent: t("Des jeux en accès libre, à part des missions, sans note ni chrono. Les mots viennent des missions de {name}. Ces parties ne changent pas les révisions.", { name }) }),
    info,
    el("ul", { className: "recre-guide" }, ...APPS.map((a) => {
      const m = a.manifest;
      const r = byId.get(m.id) || { off: false, opens: 0, items: 0 };
      const use = r.opens
        ? tn(r.opens, "Ouvert une fois", "Ouvert {n} fois") + " · " + (m.subject === "maths" ? tn(r.items, "{n} calcul réussi", "{n} calculs réussis") : tn(r.items, "{n} mot réussi", "{n} mots réussis"))
        : t("Pas encore ouvert");
      return el("li", { className: r.off ? "off" : "" },
        el("span", { className: "recre-icon", "aria-hidden": "true", textContent: m.icon }),
        el("span", { className: "recre-guide-info" },
          el("strong", { textContent: appText(m.name) + (r.off ? " · " + t("désinstallé") : "") }),
          el("span", { className: "hint", textContent: appText(m.skill) }),
          el("span", { className: "row-meta", textContent: use })),
        el("button", {
          type: "button", className: "btn btn-small " + (r.off ? "btn-secondary" : "btn-ghost"),
          textContent: r.off ? t("⬇ Réinstaller") : t("Désinstaller"),
          onclick: async () => {
            try { await run(() => api.put(`/api/children/${childId}/apps/${m.id}`, { off: !r.off })); } catch (_) { return; }
            byId.set(m.id, { ...r, off: !r.off });
            toast(r.off ? t("{app} est de nouveau dans La Récré de {name}", { app: appText(m.name), name }) : t("{app} n'est plus dans La Récré de {name}", { app: appText(m.name), name }));
            keepFocus(box, draw);
          },
        }));
    })));
  draw();
}

const LEVEL_LABEL = { help: "Avec aide", normal: "Normal", advanced: "Avancé" };
const fmtDate = (d) => new Date(d).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Historique en lecture seule : chaque partie, ses groupes, et pour chaque mot la réponse, les essais et les aides. */
function renderHistory(box, plays) {
  const title = box.firstChild;
  if (!plays.length) return box.replaceChildren(title, el("p", { className: "empty", textContent: t("Aucune mission jouée pour l'instant.") }));
  let shown = 10;
  const list = el("div", { className: "history" });
  const more = el("button", { type: "button", className: "btn btn-small btn-ghost history-more", textContent: t("Voir plus"), onclick: () => { shown += 10; draw(); } });
  const draw = () => {
    list.replaceChildren(...plays.slice(0, shown).map((p, i) => playItem(p, i === 0)));
    more.classList.toggle("hidden", shown >= plays.length);
  };
  draw();
  box.replaceChildren(title, el("p", { className: "hint", textContent: t("Touche une mission pour revoir les mots. La réponse montrée est le premier essai, les erreurs sont soulignées.") }), list, more);
}

/** Partie jouée sans internet, envoyée plus tard : la date reste celle où l'enfant a joué. */
const offlineBadge = (p) => (p.offline ? el("span", { className: "badge", textContent: `📴 ${t("Sans internet")}`, title: t("Jouée sans internet et envoyée plus tard") }) : null);

/** Une lecture de texte dans l'historique : pas de score, seulement les mots que l'enfant a voulu entendre. */
function readItem(p, open, words) {
  const feel = p.feeling ? FEELINGS[p.feeling - 1] : null;
  const heard = words.map((w) => w.answer).filter(Boolean).join(", ");
  const det = el("details", { className: "history-play" },
    el("summary", {},
      el("span", { textContent: serverLabel(p.session_name) }),
      el("span", { className: "history-date", textContent: fmtDate(p.started_at) }),
      el("span", { className: "badges" }, el("span", { className: "badge", textContent: `📖 ${t("Texte lu")}` }), offlineBadge(p)),
      el("span", { className: "history-score", textContent: tn(words.reduce((n, w) => n + (w.hints || 0), 0), "{n} mot écouté", "{n} mots écoutés") + (feel ? " · " + feel.emoji : "") })),
    el("p", { className: "history-group", textContent: heard ? t("Mots que l'enfant a touchés pour les entendre : {words}", { words: heard }) : t("L'enfant n'a touché aucun mot pour l'entendre.") }));
  det.open = open;
  return det;
}

function playItem(p, open) {
  const words = p.groups.flatMap((g) => g.words);
  if (words.length && words.every((w) => w.read)) return readItem(p, open, words);
  const good = words.filter((w) => w.success).length;
  const feel = p.feeling ? FEELINGS[p.feeling - 1] : null;
  const det = el("details", { className: "history-play" },
    el("summary", {},
      el("span", { textContent: serverLabel(p.session_name) }),
      el("span", { className: "history-date", textContent: fmtDate(p.started_at) }),
      el("span", { className: "badges" },
        el("span", { className: "badge", textContent: p.mode === "continuous" ? t("Continu") : t("Correction immédiate") }),
        p.level ? el("span", { className: "badge", textContent: LEVEL_LABEL[p.level] ? t(LEVEL_LABEL[p.level]) : p.level }) : null,
        offlineBadge(p)),
      el("span", { className: "history-score", textContent: t("{good}/{total} du premier coup", { good, total: words.length }) + (feel ? " · " + feel.emoji : "") })),
    ...p.groups.map((g) => el("div", { className: "history-group" },
      el("h3", { textContent: serverLabel(g.name) }),
      el("table", { className: "history-words" },
        el("thead", {}, el("tr", {},
          el("th", {}, el("span", { className: "sr-only", textContent: t("Résultat") })), el("th", { textContent: t("Mot") }), el("th", { textContent: t("1re réponse") }),
          el("th", { textContent: t("Essais") }), el("th", { textContent: t("Aides 💡") }))),
        el("tbody", {}, ...g.words.map((w) => el("tr", {},
          el("td", { textContent: w.success ? "✅" : w.skipped ? "⏭" : "🔁", title: w.skipped ? t("Mot passé") : "" }),
          el("td", { className: "hw-word" }, ...displayText(w.text).map((ch, ci) => el("span", { className: w.silent.includes(ci) ? "silent" : "", textContent: ch }))),
          el("td", { className: "hw-answer" }, ...answerSpans(w)),
          el("td", { textContent: String(w.attempts) }),
          el("td", { textContent: w.hints ? String(w.hints) : "–" }),
        )))))));
  det.open = open;
  return det;
}

function answerSpans(w) {
  if (!w.answer) return [el("span", { textContent: w.skipped ? t("passé sans répondre") : w.success ? t("juste") : "–" })];
  if (w.item) return [el("span", { className: w.success ? "ok" : "err", textContent: w.answer })];
  const want = displayText(w.text);
  return Array.from(w.answer).map((ch, i) => el("span", { className: isLetter(ch) || ch === "?" ? (ch === want[i] ? "ok" : "err") : "", textContent: ch }));
}

function statTile(label, value, sub) {
  return el("div", { className: "stat-tile" },
    el("span", { className: "stat-label", textContent: label }),
    el("span", { className: "stat-value", textContent: value }),
    el("span", { className: "stat-sub", textContent: sub }));
}

// ---------------------------------------------------------------------------
async function run(fn) {
  try { return await fn(); } catch (err) { if (err.status !== 401) toast(err.message, "bad"); throw err; }
}

export function initDashboard() {
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => (location.hash = "#/" + tab.dataset.tab)));

  $("new-child-btn").addEventListener("click", openChildWizard);

  // Banque de mots
  $("bank-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("bank-input");
    const text = input.value.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!text || !Array.from(text).some(isLetter)) return;
    const w = await run(() => api.post("/api/words", { text, tags: state.bank.tags, lang: bankLang() }));
    if (!upsertWord(w)) toast(t("Le mot « {word} » existe déjà", { word: w.text }));
    input.value = "";
    state.bank.q = w.text;
    $("bank-filter").value = w.text;
    renderWordBank();
  });
  $("bank-filter").addEventListener("input", (e) => { state.bank.q = e.target.value; state.bank.shown = 40; renderWordBank(); });
  $("bank-more").addEventListener("click", () => { state.bank.shown += 40; renderWordBank(); });
  $("bank-bulk").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tag = $("bank-bulk-tag").value.trim();
    if (!tag) return;
    const list = filterWords(bankWords(), state.bank.q, state.bank.tags);
    try { await run(() => api.post("/api/words/tags", { ids: list.map((w) => w.id), add: tag })); } catch (_) { return; }
    list.forEach((w) => { if (!(w.tags || []).some((x) => tagKey(x) === tagKey(tag))) w.tags = [...(w.tags || []), tag]; });
    $("bank-bulk-tag").value = "";
    toast(tn(list.length, "{n} mot rangé dans la famille « {tag} »", "{n} mots rangés dans la famille « {tag} »", { tag }), "good");
    renderWordBank();
  });

  // Sessions
  $("new-session-btn").addEventListener("click", () => {
    state.draft = state.draft && !state.draft.id ? null : newDraft();
    state.next = null;
    renderSessionNext();
    renderSessionForm();
  });
  $("session-back").addEventListener("click", () => stepPage(-1));
  $("session-forward").addEventListener("click", () => stepPage(1));
  $("session-name").addEventListener("input", (e) => { state.draft.name = e.target.value; });
  document.querySelectorAll('input[name="session-mode"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.mode = r.value; renderOptionsSummary(); }));
  document.querySelectorAll('input[name="session-level"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.level = r.value; renderOptionsSummary(); }));
  $("session-article").addEventListener("change", (e) => { state.draft.article = e.target.checked; renderOptionsSummary(); });
  $("session-model").addEventListener("change", (e) => {
    state.draft.config.show_model = e.target.checked;
    $("session-model-time-field").classList.toggle("hidden", !e.target.checked);
    renderOptionsSummary();
  });
  $("session-syl-max").addEventListener("change", (e) => { state.draft.config.syl_max = Number(e.target.value); renderSylField(); renderOptionsSummary(); });
  $("session-model-time").addEventListener("change", (e) => { state.draft.config.model_time = Number(e.target.value); renderOptionsSummary(); });
  $("session-count").addEventListener("change", (e) => { state.draft.config.count = Number(e.target.value); });
  $("session-max").addEventListener("change", (e) => { state.draft.config.max = Number(e.target.value); renderKind(); });
  $("session-mult-help").addEventListener("change", (e) => { state.draft.level = e.target.checked ? "help" : "normal"; renderOptionsSummary(); });
  $("session-cancel").addEventListener("click", () => { state.draft = null; renderSessionForm(); });
  $("session-read-text").addEventListener("input", (e) => { state.draft.config.text = e.target.value; renderReadCount(); updateCreateButton(); });
  $("session-read-scan").addEventListener("click", () => $("session-read-photo").click());
  $("session-read-photo").addEventListener("change", (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) scanPage(f); });
  $("session-read-clear").addEventListener("click", async () => {
    if (!(await askConfirm(t("Effacer tout le texte ?"), { ok: t("Effacer"), danger: true }))) return;
    state.draft.config.text = "";
    renderRead();
    updateCreateButton();
  });
  $("session-step-add").addEventListener("click", () => {
    const steps = state.draft.config.steps;
    if (steps.length < 4) steps.push({ kind: "spell", level: "advanced" });
    renderSteps();
    renderOptionsSummary();
  });
  $("session-search").addEventListener("input", (e) => { state.draft.q = e.target.value; renderWordPicker(); });
  $("session-search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault(); // Entrée : ajoute le premier mot proposé (ou crée le mot)
    const box = $("session-results");
    (box.querySelector(".suggestion:not(.create)") || box.querySelector(".create"))?.click();
  });
  $("session-add-all").addEventListener("click", () => {
    const d = state.draft;
    const chosen = new Set(d.word_ids);
    filterWords(draftWords(), d.q, d.tags).forEach((w) => { if (!chosen.has(w.id)) d.word_ids.push(w.id); });
    renderWordPicker();
  });
  $("sessions-q").addEventListener("input", (e) => { state.sessView.q = e.target.value; state.sessView.shown = {}; renderSessions(); });
  $("session-clear").addEventListener("click", () => { state.draft.word_ids = []; renderWordPicker(); });
  $("session-novoice-btn").addEventListener("click", () => {
    const byId = new Map(state.words.map((w) => [w.id, w]));
    recordWords(state.draft.word_ids.map((id) => byId.get(id)).filter((w) => w && !w.has_audio), () => { renderWordPicker(); renderWordBank(); });
  });
  $("bank-record").addEventListener("click", () => {
    const list = filterWords(bankWords(), state.bank.q, state.bank.tags).filter((w) => !w.has_audio);
    recordWords(list, (n) => { renderWordBank(); if (n) toast(tn(n, "{n} mot enregistré 🎙", "{n} mots enregistrés 🎙"), "good"); });
  });
  $("session-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = state.draft;
    const pages = missionPages();
    if (!d.id && d.page !== pages[pages.length - 1]) { if (!$("session-forward").disabled) stepPage(1); return; }
    if (!contentReady(d)) return;
    const payload = { child_id: d.child_id, mode: d.mode, level: d.level, article: d.article, word_ids: d.kind === "read" ? [] : d.word_ids, name: d.name, kind: d.kind,
      config: d.kind === "read" ? { text: d.config.text, lang: d.lang, format: d.config.format } : d.config };
    if (d.id) {
      await run(() => api.patch(`/api/sessions/${d.id}`, payload));
      toast(t("Mission modifiée"), "good");
    } else {
      // Sans nom, la mission prend la date du jour, dans la langue de l'adulte.
      if (!(payload.name || "").trim()) payload.name = t("Mission du {date}", { date: new Date().toLocaleDateString(locale()) });
      const s = await run(() => api.post("/api/sessions", payload));
      toast(t("Mission créée 🎉"), "good");
      state.next = { id: s.id, child_id: d.child_id };
    }
    state.draft = null;
    showDashboard("sessions");
  });

  $("stats-back").addEventListener("click", () => (location.hash = "#/children"));
}
