/* QG du guide (parent, orthophoniste, enseignant…) : missions, mots tagués, enfants, statistiques. */
import { api } from "./api.js";
import { speech, recorder } from "./audio.js";
import { $, el, keepFocus, askConfirm, isLetter, displayText, show, toast, FEELINGS, KINDS, KIND_GROUPS, STEP_KINDS, DEFAULT_STEPS, pictureCode } from "./util.js";
import { LEVELS_ORDER } from "./wordlists.js";
import { recordWords } from "./recordall.js";
import { learningCards } from "./learning.js";

/** Même règle que le serveur : un mot ne diffère pas d'un autre par les majuscules ou les espaces. */
const wordKey = (t) => String(t || "").normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");

const AVATARS = ["🦊", "🐼", "🦁", "🐸", "🐯", "🐨", "🦄", "🐙", "🐧", "🐶", "🐱", "🦖"];
const TABS = ["sessions", "words", "tags", "children", "account", "admin", "news"];
const LEVELS = { help: "💡 Avec aide", normal: "✏️ Normal", advanced: "🚀 Avancé" };
/** Niveaux du bon mot parmi 3, dans un parcours : le nombre de mots proposés. */
const CHOICE_LEVELS = { help: "💡 Avec aide (2 mots)", normal: "✏️ Normal (3 mots)", advanced: "🚀 Avancé (4 mots)" };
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
/** « Ce qui l'aide » : des repères qu'on coche selon ce qu'on observe chez l'enfant, sans nom de trouble.
 * On peut en cocher plusieurs. Chacun change quelques réglages ; le guide ajuste ensuite le reste. */
const BASE_SETTINGS = { font: "andika", size: "normal", theme: "cream", sounds: true, mirror_colors: true, syllables: true, spacing: false,
  pace: "auto", calm: false, read_aloud: false, lowercase: false, short_series: false };
const NEEDS = [
  { id: "read", label: "📖 Lire plus facilement",
    changes: ["police Lexend", "grandes lettres, plus espacées", "b, d, p, q et syllabes en couleur"],
    set: { font: "lexend", size: "large", spacing: true, mirror_colors: true, syllables: true } },
  { id: "beginner", label: "🌱 Débuter en lecture",
    changes: ["syllabes en couleur", "mots tout en minuscules", "consignes lues à voix haute"],
    set: { syllables: true, lowercase: true, read_aloud: true } },
  { id: "listen", label: "👂 Entendre les consignes",
    changes: ["consignes et encouragements lus à voix haute"],
    set: { read_aloud: true } },
  { id: "touch", label: "✋ Toucher sans effort",
    changes: ["très grandes tuiles, espacées", "l'enfant passe lui-même au mot suivant"],
    set: { size: "xlarge", spacing: true, pace: "manual" } },
  { id: "steps", label: "⏱️ Avancer par petites étapes",
    changes: ["séries courtes de 5 mots, avec une pause après chacune"],
    set: { short_series: true } },
  { id: "calm", label: "🧘 Travailler au calme",
    changes: ["pas de confettis, moins d'animations", "fond blanc uni", "aucun petit son de jeu (la voix qui lit les mots et les consignes reste)"],
    set: { calm: true, theme: "white", sounds: false } },
];
// Quand deux repères changent le même réglage, on garde la valeur qui aide le plus (la dernière de la liste).
const STRONGER = { size: ["normal", "large", "xlarge"], pace: ["auto", "manual"], sounds: [true, false] };
const strength = (k, v) => (STRONGER[k] || [false, true]).indexOf(v);
/** Coche ou décoche un repère : ses réglages s'appliquent, ou reviennent à la base si plus aucun repère coché ne les demande. */
function toggleNeed(st, id) {
  const had = st.needs || [];
  const needs = had.includes(id) ? had.filter((x) => x !== id) : [...had, id];
  const chosen = NEEDS.filter((n) => needs.includes(n.id));
  for (const k of Object.keys(NEEDS.find((n) => n.id === id).set)) {
    const vals = chosen.filter((n) => k in n.set).map((n) => n.set[k]);
    st[k] = vals.length ? vals.reduce((a, b) => (strength(k, b) > strength(k, a) ? b : a)) : BASE_SETTINGS[k];
  }
  st.needs = needs;
}
function needsPicker(st, rerender, label) {
  return el("div", { className: "profile-choices", role: "group", "aria-label": label },
    ...NEEDS.map((n) => {
      const on = (st.needs || []).includes(n.id);
      return el("button", { type: "button", className: "choice" + (on ? " active" : ""), "aria-pressed": String(on), textContent: n.label,
        onclick: () => { toggleNeed(st, n.id); rerender(); } });
    }));
}
const needsChanges = (st) => NEEDS.filter((n) => (st.needs || []).includes(n.id)).flatMap((n) => n.changes);
const NEEDS_HINT = "Coche ce que tu remarques chez l'enfant. Tu peux en cocher plusieurs.";
const state = {
  children: [], sessions: [], words: [], sessView: { q: "", filter: "all", shown: {} },
  tab: "sessions", draft: null, editChild: null,
  bank: { q: "", tags: [], shown: 40, tagEdit: null }, // filtres de l'onglet Mots
  tagView: { open: null, q: "" },                       // onglet Tags : tag ouvert
};

const audioUrl = (w) => (w.has_audio ? `/api/words/${w.id}/audio?v=${w.audio_v}` : null);
const NEW_CODE_MSG = "Un nouveau code déconnecte les appareils déjà ouverts. Continuer ?";
const plural = (n, s, p = s + "s") => `${n} ${n > 1 ? p : s}`;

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
  document.querySelectorAll(".tab").forEach((t) => {
    const on = t.dataset.tab === state.tab;
    t.classList.toggle("active", on);
    if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("hidden", p.id !== "panel-" + state.tab));
}

function renderPanels() {
  renderChildren();
  renderSessions();
  renderTags();
  renderWordBank();
}

function avatarPicker(current, onPick) {
  return el("div", { className: "avatar-picker", role: "group", "aria-label": "Choisir un avatar" },
    ...AVATARS.map((a) => el("button", {
      type: "button", className: "avatar-choice" + (a === current ? " active" : ""), textContent: a,
      "aria-label": "Avatar " + a, "aria-pressed": String(a === current), onclick: () => onPick(a),
    })));
}

// --- Enfants ---------------------------------------------------------------
const GRADES = ["CP", "CE1", "CE2", "CM"];
let newAvatar = AVATARS[0];
/** Ajout d'un enfant : classe et repères facultatifs, choisis tout de suite (tout se change ensuite). */
const newChild = { grade: "", st: { ...BASE_SETTINGS, needs: [] } };
function childSetup(rerender) {
  const chip = (label, on, onclick) => el("button", { type: "button", className: "choice" + (on ? " active" : ""), "aria-pressed": String(on), textContent: label, onclick });
  const changes = needsChanges(newChild.st);
  return el("div", { className: "child-setup" },
    el("div", { className: "setting" }, el("span", { textContent: "Classe" }),
      el("div", { className: "choices", role: "group", "aria-label": "Classe" },
        ...GRADES.map((g) => chip(g, newChild.grade === g, () => { newChild.grade = newChild.grade === g ? "" : g; rerender(); })))),
    el("div", { className: "setting" }, el("span", { textContent: "Ce qui l'aide (facultatif)" }),
      el("p", { className: "hint", textContent: NEEDS_HINT }),
      needsPicker(newChild.st, rerender, "Ce qui l'aide")),
    changes.length ? el("p", { className: "hint", textContent: `Réglages de départ : ${changes.join(", ")}.` }) : null);
}
async function createChild(name, avatar) {
  const settings = { ...newChild.st, grade: newChild.grade };
  const c = await run(() => api.post("/api/children", { name, avatar, settings }));
  newChild.grade = "";
  newChild.st = { ...BASE_SETTINGS, needs: [] };
  return c;
}

function renderChildren() {
  $("avatar-picker").replaceChildren(avatarPicker(newAvatar, (a) => { newAvatar = a; keepFocus($("panel-children"), renderChildren); }));
  $("child-setup").replaceChildren(childSetup(() => keepFocus($("panel-children"), renderChildren)));
  const ul = $("children-list");
  ul.replaceChildren(...state.children.flatMap((c) => {
    if (state.editChild && state.editChild.id === c.id) {
      const d = state.editChild;
      const input = el("input", { type: "text", value: d.name, maxlength: "40", "aria-label": "Prénom" });
      input.addEventListener("input", () => (d.name = input.value));
      return el("li", { className: "row row-edit" },
        el("div", { className: "add-row" }, input),
        avatarPicker(d.avatar, (a) => { d.avatar = a; keepFocus($("panel-children"), renderChildren); }),
        settingsEditor(d.settings, () => renderChildren()),
        el("div", { className: "form-actions" },
          el("button", { type: "button", className: "btn btn-ghost", textContent: "Annuler", onclick: () => { state.editChild = null; renderChildren(); } }),
          el("button", {
            type: "button", className: "btn btn-go", textContent: "Enregistrer",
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
      el("span", { className: "row-meta", textContent: (c.settings && c.settings.grade ? c.settings.grade + " · " : "") + (n => n ? plural(n, "mission") : "aucune mission")(state.sessions.filter((s) => s.child_id === c.id).length) }),
      el("button", { type: "button", className: "btn btn-small btn-go", textContent: "📊 Stats", onclick: () => (location.hash = "#/child/" + c.id) }),
      el("button", {
        type: "button", className: "btn btn-small btn-secondary", textContent: c.access_code ? "🔑 Accès enfant ✓" : "🔑 Accès enfant",
        "aria-expanded": String(state.accessChild === c.id),
        onclick: () => { state.accessChild = state.accessChild === c.id ? null : c.id; renderChildren(); },
      }),
      el("button", {
        type: "button", className: "btn btn-small btn-secondary", textContent: "✏️ Modifier et réglages", "aria-label": "Modifier " + c.name,
        onclick: () => { state.editChild = { id: c.id, name: c.name, avatar: c.avatar, settings: { ...c.settings } }; renderChildren(); },
      }),
      el("button", {
        type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": "Supprimer " + c.name,
        onclick: async () => {
          if (!(await askConfirm(`Supprimer ${c.name}, ses missions et ses statistiques ?`, { ok: "Supprimer", danger: true }))) return;
          await run(() => api.del(`/api/children/${c.id}`));
          showDashboard();
        },
      }),
    );
    return state.accessChild === c.id ? [row, accessBox(c)] : [row];
  }));
  $("children-empty").classList.toggle("hidden", state.children.length > 0);
}

/** Accès enfant : un code (ou un lien) pour ouvrir ses sessions sans le compte du guide. */
function accessBox(c) {
  const link = c.access_code ? `${location.origin}/#/enfant/${c.access_code}` : null;
  const pics = pictureCode(c.access_code);
  const setCode = async (method, code, pictures = false) => {
    let r;
    try { r = await run(() => (method === "DELETE" ? api.del(`/api/children/${c.id}/access`) : api.post(`/api/children/${c.id}/access`, code ? { code } : pictures ? { pictures: true } : {}))); }
    catch (_) { return; } // message déjà affiché
    c.access_code = r.access_code || null;
    renderChildren();
  };
  // Code choisi à la main, plus facile à retenir.
  const custom = el("input", { type: "text", maxlength: "20", placeholder: "ex. LEOFUSEE", "aria-label": "Code choisi", autocapitalize: "characters", spellcheck: "false" });
  const customForm = el("form", { className: "add-row", onsubmit: async (e) => {
    e.preventDefault();
    if (!custom.value.trim()) return;
    if (c.access_code && !(await askConfirm(NEW_CODE_MSG, { ok: "Changer le code" }))) return;
    setCode("POST", custom.value);
  } }, custom, el("button", { type: "submit", className: "btn btn-small btn-secondary", textContent: "Choisir ce code" }));
  const customHint = el("p", { className: "hint", textContent: "Ou choisis un code facile à retenir : 6 lettres ou chiffres au moins (les accents et espaces sont ignorés)." });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast("Lien copié 👍"); } catch (_) { toast("Copie impossible : sélectionne le lien à la main", "bad"); }
  };
  return el("li", { className: "row row-edit" },
    el("div", { className: "access-box" },
      el("h3", { textContent: `🔑 Accès de ${c.name}` }),
      c.access_code
        ? el("div", { className: "access-inner" },
            pics
              ? el("p", { className: "hint", textContent: `${c.name} ouvre Cartable Malin, touche « Je suis un enfant » puis touche ces 5 images dans l'ordre. Ou ouvre directement le lien sur sa tablette : l'appareil reste connecté.` })
              : el("p", { className: "hint", textContent: `${c.name} ouvre Cartable Malin, touche « Je suis un enfant » et tape ce code. Ou ouvre directement le lien sur sa tablette : l'appareil reste connecté.` }),
            pics
              ? el("span", { className: "access-pics", "aria-label": "Code en images : " + pics.map((p) => p[1]).join(", ") }, ...pics.map((p) => el("span", { className: "access-pic", textContent: p[0] })))
              : el("span", { className: "access-code", textContent: c.access_code }),
            qrBox(link, c.name),
            el("span", { className: "access-link", textContent: link }),
            el("div", { className: "form-actions" },
              el("button", { type: "button", className: "btn btn-small btn-go", textContent: "📋 Copier le lien", onclick: copy }),
              el("button", {
                type: "button", className: "btn btn-small btn-secondary", textContent: "🔄 Code au hasard",
                onclick: async () => (await askConfirm(NEW_CODE_MSG, { ok: "Nouveau code" })) && setCode("POST"),
              }),
              el("button", {
                type: "button", className: "btn btn-small btn-secondary", textContent: pics ? "🔄 Autres images" : "🐶 Code en images",
                onclick: async () => (await askConfirm(NEW_CODE_MSG, { ok: "Nouveau code" })) && setCode("POST", null, true),
              }),
              el("button", {
                type: "button", className: "btn btn-small btn-ghost", textContent: "🚫 Retirer l'accès",
                onclick: async () => (await askConfirm(`Retirer l'accès de ${c.name} ? Ses appareils seront déconnectés.`, { ok: "Retirer l'accès", danger: true })) && setCode("DELETE"),
              }),
            ),
            customHint, customForm)
        : el("div", { className: "access-inner" },
            el("p", { className: "hint", textContent: `Crée un code pour que ${c.name} retrouve toutes ses missions sans passer par ton compte. Seules ses missions sont visibles, sans rien pouvoir modifier.` }),
            el("div", { className: "form-actions" },
              el("button", { type: "button", className: "btn btn-small btn-go", textContent: "🐶 Code en images (conseillé)", onclick: () => setCode("POST", null, true) }),
              el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: "Code en lettres au hasard", onclick: () => setCode("POST") })),
            customHint, customForm),
    ));
}

/** QR code du lien direct : la tablette de l'enfant le scanne avec son appareil photo et reste connectée. */
function qrBox(link, name) {
  const box = el("figure", { className: "access-qr" },
    el("figcaption", { className: "hint", textContent: `📷 Ou scanne ce QR code avec l'appareil photo de la tablette de ${name}.` }));
  import("./vendor/qrcode.js").then(({ default: qrcode }) => {
    const qr = qrcode(0, "M");
    qr.addData(link);
    qr.make();
    const n = qr.getModuleCount(), q = 4; // marge blanche de 4 modules, exigée par les lecteurs
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${n + 2 * q} ${n + 2 * q}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `QR code du lien d'accès de ${name}`);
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
  }, renderLabel ? renderLabel(o) : o.label)));
  const toggle = (key, label) => el("label", { className: "check" },
    el("input", { type: "checkbox", checked: !!st[key], onchange: (e) => { st[key] = e.target.checked; rerender(); } }), " ", label);
  const sample = el("div", { className: `settings-preview font-${st.font} theme-${st.theme} ${st.mirror_colors ? "mirror-on" : ""} ${st.syllables ? "syll-on" : ""} ${st.spacing ? "spacing-on" : ""}` },
    ...[["b", "mir-b"], ["o", ""], ["n", "mir-n syl-a"], ["b", "mir-b syl-b"], ["o", "syl-b"], ["n", "mir-n syl-b"]].map(([c, cl], i) =>
      el("span", { className: `mini ${i < 3 ? "syl-a" : "syl-b"} ${st.mirror_colors ? cl : ""}`, textContent: i === 0 && !st.lowercase ? "B" : c })),
    el("span", { className: "preview-sep", textContent: "  " }),
    ...["d", "p", "q", "m"].map((c) => el("span", { className: `mini ${st.mirror_colors ? "mir-" + c : ""}`, textContent: c })));
  return el("div", { className: "settings" },
    el("h3", { textContent: "⚙️ Réglages de l'enfant" }),
    el("p", { className: "hint", textContent: "Ce sont ses réglages de départ pour toutes ses missions. Pendant une mission, l'enfant peut les changer avec le bouton ⚙️." }),
    el("div", { className: "setting" }, el("span", { textContent: "Ce qui l'aide" }),
      el("p", { className: "hint", textContent: NEEDS_HINT + " Chaque réglage reste modifiable plus bas." }),
      needsPicker(st, rerender, "Ce qui l'aide"),
      (st.needs || []).length ? el("div", { className: "profile-summary", role: "status" },
        el("strong", { textContent: "Ce que ça change :" }),
        el("ul", {}, ...needsChanges(st).map((c) => el("li", { textContent: c }))),
        el("span", { className: "hint", textContent: "Pense à enregistrer." })) : null),
    el("div", { className: "setting" }, el("span", { textContent: "Classe (pour proposer des mots de son niveau)" }),
      choice("grade", [{ v: "", label: "Non précisée" }, ...GRADES.map((g) => ({ v: g, label: g }))])),
    el("h4", { className: "settings-section", textContent: "📖 Lecture" }),
    sample,
    el("div", { className: "setting" }, el("span", { textContent: "Police" }),
      choice("font", FONTS, (o) => el("span", { style: `font-family:${o.css}`, textContent: o.label }))),
    el("div", { className: "setting" }, el("span", { textContent: "Taille des lettres" }), choice("size", SIZES)),
    el("div", { className: "setting" }, el("span", { textContent: "Fond" }), choice("theme", THEMES)),
    toggle("mirror_colors", "Lettres qui se ressemblent en couleur (b, d, p, q, m, n)"),
    toggle("syllables", "Syllabes colorées (mot modèle, corrections, cases en niveau « avec aide »)"),
    toggle("spacing", "Lettres plus espacées"),
    toggle("lowercase", "Mots tout en minuscules (sans majuscule au début)"),
    el("h4", { className: "settings-section", textContent: "🤝 Aides" }),
    toggle("sounds", "Petits sons du jeu"),
    toggle("calm", "Mode calme : pas de confettis ni de son d'erreur, moins d'animations"),
    toggle("read_aloud", "Lire à voix haute les consignes et les encouragements"),
    el("p", { className: "hint" }, "Tu peux aussi les enregistrer avec ta voix : ",
      el("a", { href: "#/account", textContent: "Mon compte → Ma voix pour les consignes" }), "."),
    toggle("short_series", "Séries courtes : 5 mots, puis une pause (au lieu de 10)"),
    el("label", { className: "check" },
      el("input", { type: "checkbox", checked: st.pace === "manual", onchange: (e) => { st.pace = e.target.checked ? "manual" : "auto"; rerender(); } }),
      " ", "L'enfant passe lui-même au mot suivant (et le mot modèle reste affiché)"),
  );
}

// --- Tags et recherche -------------------------------------------------------
const tagKey = (t) => String(t || "").normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
/** Recherche sans accents ni majuscules : « ecole » trouve « l'école ». */
const fold = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function allTags(words) {
  const counts = new Map();
  for (const w of words) for (const t of w.tags || []) {
    const k = tagKey(t);
    const cur = counts.get(k) || { tag: t, n: 0 };
    cur.n++;
    counts.set(k, cur);
  }
  const rank = (t) => { const i = LEVELS_ORDER.indexOf(t); return i < 0 ? 99 : i; };
  return [...counts.values()].sort((a, b) => rank(a.tag) - rank(b.tag) || a.tag.localeCompare(b.tag, "fr"));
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
  if (!all.length) return el("p", { className: "hint", textContent: "Pas encore de famille de mots." });
  const open = !!tagBarOpen[key];
  const tags = open ? all : all.filter(({ tag }) => LEVELS_ORDER.includes(tag) || sel.includes(tagKey(tag)));
  const toggle = el("button", {
    type: "button", className: "choice tag-more", textContent: open ? "Moins de familles ▴" : `🏷 Sons, thèmes et tes familles (${all.length - tags.length}) ▾`,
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
  const dupCount = new Map();
  state.words.forEach((w) => dupCount.set(wordKey(w.text), (dupCount.get(wordKey(w.text)) || 0) + 1));
  const list = filterWords(state.words, b.q, b.tags);
  const filtered = !!(b.q.trim() || b.tags.length);
  $("bank-tags").replaceChildren(tagBar(state.words, b.tags, (tags) => { b.tags = tags; b.shown = 40; renderWordBank(); }, "bank"));
  $("bank-count").textContent = filtered ? `${plural(list.length, "mot")} sur ${state.words.length}` : plural(state.words.length, "mot");
  $("bank-bulk").classList.toggle("hidden", !filtered || !list.length);
  const novoice = list.filter((w) => !w.has_audio).length;
  $("bank-record").classList.toggle("hidden", !filtered || !novoice || !recorder.supported);
  $("bank-record").textContent = `🎙 Enregistrer ma voix pour ${novoice === 1 ? "le mot affiché sans voix" : `les ${novoice} mots affichés sans voix`}`;
  $("bank-bulk-btn").textContent = list.length === 1 ? "Ajouter le mot affiché à cette famille" : `Ajouter les ${list.length} mots affichés à cette famille`;
  $("bank-create-hint").textContent = b.tags.length ? `Le nouveau mot recevra : ${b.tags.join(", ")}.` : "";
  $("all-tags").replaceChildren(...allTags(state.words).map(({ tag }) => el("option", { value: tag })));
  $("bank-words").replaceChildren(...list.slice(0, b.shown).map((w, i) => wordItem(w, i, {
    rerender: renderWordBank,
    meta: (dupCount.get(wordKey(w.text)) > 1 ? "⚠️ doublon · " : "") + (w.session_count ? `dans ${plural(w.session_count, "mission")}` : ""),
    extra: tagEditor(w, renderWordBank),
    remove: {
      icon: "🗑", label: "Supprimer",
      run: async () => {
        const msg = w.session_count
          ? `Supprimer « ${w.text} » ? Il sera retiré de ${plural(w.session_count, "mission")}.`
          : `Supprimer « ${w.text} » ?`;
        if (!(await askConfirm(msg, { ok: "Supprimer", danger: true }))) return;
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
  $("bank-more").textContent = `Voir plus (${more} autres)`;
  $("bank-empty").classList.toggle("hidden", list.length > 0);
  $("bank-empty").textContent = filtered ? "Aucun mot ne correspond." : "Aucun mot pour l'instant.";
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
  const box = el("div", { className: "word-tags" }, ...(w.tags || []).map((t) => el("span", { className: "tag" }, t,
    el("button", { type: "button", className: "tag-x", textContent: "×", "aria-label": `Retirer ${w.text} de la famille ${t}`,
      onclick: () => save(w.tags.filter((x) => x !== t)) }))));
  if (state.bank.tagEdit === w.id) {
    const input = el("input", { type: "text", maxlength: "30", list: "all-tags", placeholder: "ex. animaux, CP", "aria-label": "Nouvelle famille de mots" });
    const form = el("form", { className: "tag-form", onsubmit: (e) => {
      e.preventDefault();
      const t = input.value.trim();
      state.bank.tagEdit = null;
      if (t && !(w.tags || []).some((x) => tagKey(x) === tagKey(t))) save([...(w.tags || []), t]);
      else rerender();
    } }, input, el("button", { type: "submit", className: "btn btn-small btn-secondary", textContent: "OK" }));
    box.append(form);
    setTimeout(() => input.focus(), 0);
  } else {
    box.append(el("button", { type: "button", className: "tag tag-add", textContent: "＋ famille", "aria-label": "Ranger " + w.text + " dans une famille de mots",
      onclick: () => { state.bank.tagEdit = w.id; rerender(); } }));
  }
  return box;
}

/**
 * Met à jour un mot dans la liste, ou l'ajoute. Un mot de départ (identifiant « c-… ») copié dans le compte
 * revient avec un nouvel identifiant : on le retrouve par son texte. Renvoie true si le mot est nouveau.
 */
function upsertWord(w) {
  const old = state.words.find((x) => x.id === w.id) || state.words.find((x) => wordKey(x.text) === wordKey(w.text));
  if (old) Object.assign(old, w);
  else state.words.push(w);
  state.words.sort((a, b) => a.text.localeCompare(b.text, "fr"));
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
const wordsWithTag = (tag) => state.words.filter((w) => (w.tags || []).some((t) => tagKey(t) === tagKey(tag)));

function renderTags() {
  const tv = state.tagView;
  const box = $("tags-body");
  if (state.tagsOpen || tv.open) { $("tags-card").open = true; state.tagsOpen = false; }
  $("tags-count").textContent = `(${allTags(state.words).length})`;
  if (!tv.open) {
    const tags = allTags(state.words);
    box.replaceChildren(
      el("form", { className: "add-row", autocomplete: "off", onsubmit: (e) => {
        e.preventDefault();
        const t = e.target.querySelector("input").value.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 30);
        if (!t) return;
        tv.open = tags.find((x) => tagKey(x.tag) === tagKey(t))?.tag || t;
        tv.q = "";
        renderTags();
      } }, el("input", { type: "text", maxlength: "30", placeholder: "Nouvelle famille (ex. dictée 12)", "aria-label": "Nouvelle famille de mots" }),
      el("button", { type: "submit", className: "btn btn-primary", textContent: "Créer" })),
      tags.length
        ? el("ul", { className: "rows" }, ...tags.map(({ tag, n }) => el("li", { className: "row" },
            el("span", { className: "row-avatar", textContent: "🏷" }),
            el("strong", { className: "row-title", textContent: tag }),
            el("span", { className: "row-meta", textContent: plural(n, "mot") }),
            el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: "✏️ Ouvrir", onclick: () => { tv.open = tag; tv.q = ""; tv.all = false; renderTags(); } }),
          )))
        : el("p", { className: "empty", textContent: "Aucune famille de mots pour l'instant." }));
    return;
  }

  // Un tag ouvert : renommer, supprimer, ses mots, ajouter des mots.
  const tag = tv.open;
  const mine = wordsWithTag(tag);
  const nameInput = el("input", { type: "text", maxlength: "30", value: tag, "aria-label": "Nom de la famille" });
  const rename = el("form", { className: "add-row", onsubmit: async (e) => {
    e.preventDefault();
    const to = nameInput.value.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 30);
    if (!to || to === tag) return;
    if (mine.length) { try { await changeTag(mine, { add: to, remove: tag }); } catch (_) { return; } }
    tv.open = allTags(state.words).find((x) => tagKey(x.tag) === tagKey(to))?.tag || to;
    toast(`Famille renommée en « ${to} »`, "good");
    renderPanels();
  } }, nameInput, el("button", { type: "submit", className: "btn btn-small btn-secondary", textContent: "Renommer" }));

  const q = tv.q.normalize("NFC").replace(/\s+/g, " ").trim();
  const inTag = new Set(mine.map((w) => w.id));
  const matches = q ? filterWords(state.words, q, []).filter((w) => !inTag.has(w.id)) : [];
  const exact = q && state.words.find((w) => wordKey(w.text) === wordKey(q));
  const addWord = async (w) => { try { await changeTag([w], { add: tag }); } catch (_) { return; } tv.q = ""; renderPanels(); focusTagSearch(); };
  const results = [];
  if (q && !exact && Array.from(q).some(isLetter)) {
    results.push(el("button", { type: "button", className: "suggestion create", onclick: async () => {
      let w;
      try { w = await run(() => api.post("/api/words", { text: q, tags: [tag] })); } catch (_) { return; }
      upsertWord(w);
      tv.q = "";
      renderPanels();
      focusTagSearch();
    } }, el("span", { textContent: "＋ Créer " }), el("strong", { textContent: `« ${q} »` })));
  }
  results.push(...matches.slice(0, 30).map((w) => el("button", { type: "button", className: "suggestion", onclick: () => addWord(w) },
    el("span", { textContent: "＋" }), " ", displayText(w.text).join(""))));
  const search = el("input", { id: "tag-search", type: "search", value: tv.q, placeholder: "🔍 Chercher ou créer un mot à ajouter", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
    oninput: (e) => { tv.q = e.target.value; renderTags(); focusTagSearch(); },
    onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); (box.querySelector(".tag-results .suggestion:not(.create)") || box.querySelector(".tag-results .create"))?.click(); } } });

  box.replaceChildren(
    el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "← Toutes les familles", onclick: () => { tv.open = null; renderTags(); } }),
    el("h3", { textContent: `🏷 ${tag}` }),
    rename,
    el("p", { className: "hint", textContent: mine.length ? `${plural(mine.length, "mot")} dans cette famille. × sort le mot de la famille (il reste dans tes mots).` : "Aucun mot pour l'instant : ajoute-en ci-dessous." }),
    mine.length ? el("button", { type: "button", className: "btn btn-go", textContent: `🎯 Créer une mission avec ces ${plural(mine.length, "mot")}`, onclick: () => {
      if (!state.children.length) { toast("Ajoute d'abord un enfant dans l'onglet Enfants.", "bad"); return; }
      state.draft = { ...newDraft(), word_ids: mine.map((w) => w.id), name: tag, scroll: true };
      location.hash = "#/sessions";
    } }) : null,
    el("div", { className: "picked-words" }, ...(tv.all ? mine : mine.slice(0, 40)).map((w) => el("span", { className: "picked-word" }, displayText(w.text).join(""),
      el("button", { type: "button", className: "tag-x", textContent: "×", "aria-label": `Sortir ${w.text} de la famille`,
        onclick: async () => { try { await changeTag([w], { remove: tag }); } catch (_) { return; } renderPanels(); } })))),
    mine.length > 40 && !tv.all ? el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: `Voir les ${mine.length} mots`, onclick: () => { tv.all = true; renderTags(); } }) : null,
    el("div", { className: "word-picker" }, search, el("div", { className: "suggestions tag-results" }, ...results)),
    mine.length ? el("button", { type: "button", className: "btn btn-small btn-del-text", textContent: "🗑 Supprimer cette famille", onclick: async () => {
      if (!(await askConfirm(`Supprimer la famille « ${tag} » ? Ses ${plural(mine.length, "mot")} restent dans tes mots.`, { ok: "Supprimer la famille", danger: true }))) return;
      try { await changeTag(mine, { remove: tag }); } catch (_) { return; }
      tv.open = null;
      toast("Famille supprimée");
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
  $("sessions-missing").textContent = noChild ? "Pour créer une mission, ajoute d'abord un enfant." : "";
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
    type: "button", className: "choice" + (sv.filter === v ? " active" : ""), "aria-pressed": String(sv.filter === v), textContent: label,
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
    const empty = all.length ? "Aucune mission ne correspond." : "Pas encore de mission.";
    return el("section", { className: "child-block" },
      el("h3", {}, el("span", { className: "row-avatar", textContent: c.avatar }), " ", c.name,
        all.length ? el("small", { className: "row-meta", textContent: ` · ${plural(all.length, "mission")}` }) : null),
      !mine.length ? el("p", { className: "empty", textContent: empty }) : null,
      ...order.map((g) => mine.filter((s) => groupOf(s) === g)).filter((list) => list.length).map((list) => el("div", { className: "session-group" },
        el("h4", { className: "kind-group-title", textContent: KIND_GROUPS[groupOf(list[0])] }),
        el("ul", { className: "session-list" }, ...list.map((s) => {
        const mult = s.kind === "mult";
        const words = s.word_ids.map((id) => byId.get(id)).filter(Boolean);
        const preview = words.slice(0, 8).map((w) => w.text).join(" · ") + (words.length > 8 ? " …" : "");
        const kind = KINDS[s.kind] || KINDS.spell;
        const playable = mult || words.length;
        return el("li", { className: "session-card" + (s.plays ? " done" : "") },
          el("div", { className: "session-info" },
            el("strong", { textContent: s.name }),
            el("div", { className: "badges" },
              el("span", { className: "badge", textContent: `${kind.icon} ${kind.label}` }),
              el("span", { className: "badge", textContent: s.mode === "continuous" ? "⏩ Continu" : "🎯 Correction immédiate" }),
              ["spell", "missing"].includes(s.kind || "spell") ? el("span", { className: "badge", textContent: LEVELS[s.level] || LEVELS.normal }) : null,
              s.kind === "path" ? el("span", { className: "badge", textContent: stepsText(s.config.steps) }) : null,
              mult ? el("span", { className: "badge", textContent: { type: "⌨️ Écrire la réponse", build: "🧺 Construire des groupes" }[s.config.mult_mode] || "🎯 Trouver la réponse" }) : null,
            ),
            mult
              ? el("span", { className: "row-meta", textContent: `Tables de ${(s.config.tables || []).join(", ")} · ${plural(s.config.count || 10, "calcul")}` })
              : words.length
              ? el("span", { className: "row-meta", textContent: `${plural(words.length, "mot")} : ${preview}` })
              : el("span", { className: "row-meta warn", textContent: "⚠️ Aucun mot : modifie la mission pour en ajouter." }),
            el("span", { className: "row-meta", textContent: s.plays ? `Jouée ${s.plays} fois` : "Pas encore jouée" }),
            s.path && s.path.step > 1 ? el("span", { className: "row-meta", textContent: `En cours : étape ${s.path.step} sur ${s.path.total}` }) : null,
          ),
          el("div", { className: "session-actions" },
            el("button", { type: "button", className: "btn btn-go", textContent: "▶ Jouer", disabled: !playable, onclick: () => (location.hash = "#/play/" + s.id) }),
            el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "✏️", "aria-label": "Modifier " + s.name,
              onclick: () => openDraft(s, false),
            }),
            el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "⧉", "aria-label": "Dupliquer " + s.name, title: "Dupliquer",
              onclick: () => openDraft(s, true),
            }),
            !mult && s.kind !== "path" && words.length ? el("button", {
              type: "button", className: "btn btn-icon btn-secondary", textContent: "📚", "aria-label": "Faire un parcours avec les mots de " + s.name,
              title: "Faire un parcours avec ces mots",
              onclick: () => openDraft(s, true, "path"),
            }) : null,
            el("button", {
              type: "button", className: "btn btn-icon btn-del", textContent: "🗑", "aria-label": "Supprimer " + s.name,
              onclick: async () => {
                if (!(await askConfirm(`Supprimer la mission « ${s.name} » ?`, { ok: "Supprimer", danger: true }))) return;
                await run(() => api.del(`/api/sessions/${s.id}`));
                showDashboard();
              },
            }),
          ),
        );
      })))),
      more > 0 ? el("button", {
        type: "button", className: "btn btn-small btn-ghost", textContent: `Voir plus (${more} autre${more > 1 ? "s" : ""})`,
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
    el("div", { className: "gs-body" }, el("strong", { textContent: title + (done[i] ? " (fait)" : "") }), i === current ? body : null));

  // Étape 1 : le prénom suffit (l'avatar et les réglages se changent plus tard).
  const nameInput = el("input", { type: "text", maxlength: "40", placeholder: "Prénom", "aria-label": "Prénom de l'enfant", autocomplete: "off" });
  const addChild = el("form", { className: "add-row", onsubmit: async (e) => {
    e.preventDefault();
    if (!nameInput.value.trim()) { nameInput.focus(); return; }
    try { await createChild(nameInput.value, AVATARS[Math.floor(Math.random() * AVATARS.length)]); } catch (_) { return; }
    showDashboard("sessions");
  } }, nameInput, el("button", { type: "submit", className: "btn btn-go", textContent: "Ajouter" }));
  const addChildBox = el("div", { className: "gs-child" }, addChild, childSetup(() => {
    const typed = nameInput.value;
    keepFocus($("getting-started"), renderGettingStarted);
    const again = $("getting-started").querySelector("form input");
    if (again) again.value = typed;
  }));

  // Étape 2 : choisir ses mots, ou essayer tout de suite avec des mots de CP.
  const grade = (child && child.settings && child.settings.grade) || "CP";
  const cpWords = state.words.filter((w) => (w.tags || []).includes(grade));
  const mission = el("div", { className: "form-actions gs-actions" },
    el("button", { type: "button", className: "btn btn-go", textContent: "＋ Choisir les mots", onclick: () => {
      state.draft = { ...newDraft(), child_id: child.id, scroll: true };
      renderSessionForm();
      $("session-search").focus();
    } }),
    cpWords.length >= 6 ? el("button", { type: "button", className: "btn btn-secondary", textContent: `⚡ Essayer avec 6 mots de ${grade}`, onclick: async (e) => {
      e.target.disabled = true;
      const ids = shuffleCopy(cpWords).slice(0, 6).map((w) => w.id);
      let s;
      try { s = await run(() => api.post("/api/sessions", { child_id: child.id, kind: "spell", mode: "immediate", level: "help", word_ids: ids, name: `Premiers mots (${grade})` })); }
      catch (_) { e.target.disabled = false; return; }
      state.next = { id: s.id, child_id: child.id };
      showDashboard("sessions");
    } }) : null);

  // Étape 3 : jouer ici, ou donner un accès à l'enfant sur son appareil.
  const launch = firstSession ? el("div", { className: "form-actions gs-actions" },
    el("button", { type: "button", className: "btn btn-go", textContent: `▶ Jouer ici avec ${child.name}`, onclick: () => (location.hash = "#/play/" + firstSession.id) }),
    el("button", { type: "button", className: "btn btn-secondary", textContent: `🔑 Sur l'appareil de ${child.name}`, onclick: () => openAccess(child.id) })) : null;

  box.replaceChildren(
    el("div", { className: "card-head" },
      el("h2", { id: "gs-title", textContent: "🚀 Pour bien démarrer" }),
      el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "Masquer", onclick: () => {
        try { localStorage.setItem(GS_HIDDEN, "1"); } catch (_) { /* tant pis */ }
        renderSessions();
      } })),
    el("p", { className: "hint", textContent: "En trois étapes, l'enfant peut jouer. Plus de 400 mots sont déjà prêts à l'emploi." }),
    el("ol", { className: "gs-steps" },
      step(0, "Ajouter un enfant", addChildBox),
      step(1, child ? `Préparer une mission pour ${child.name}` : "Préparer une mission", mission),
      step(2, child ? `Lancer la mission avec ${child.name}` : "Lancer la mission", launch)));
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
    el("p", { className: "session-next-title", textContent: `✅ La mission « ${s.name} » est prête pour ${c.name}.` }),
    el("p", { className: "hint", textContent: c.access_code
      ? `${c.name} la verra en ouvrant son espace enfant.`
      : `Pour que ${c.name} la retrouve sur son appareil, crée son accès (un code en images).` }),
    el("div", { className: "form-actions gs-actions" },
      el("button", { type: "button", className: "btn btn-go", textContent: "▶ La jouer maintenant", onclick: () => { state.next = null; location.hash = "#/play/" + s.id; } }),
      c.access_code ? null : el("button", { type: "button", className: "btn btn-secondary", textContent: `🔑 Créer l'accès de ${c.name}`, onclick: () => { state.next = null; openAccess(c.id); } }),
      el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "Fermer", onclick: () => { state.next = null; renderSessionNext(); } })));
}

/** Résumé des réglages repliés du formulaire de mission. */
function renderOptionsSummary() {
  const d = state.draft;
  if (!d) return;
  const parts = [];
  if (["spell", "missing"].includes(d.kind)) parts.push(LEVELS[d.level] || LEVELS.normal);
  if (d.kind === "path") parts.push(`${d.config.steps.length} étapes`);
  parts.push(d.mode === "continuous" ? "⏩ Continu" : "🎯 Correction immédiate");
  if (["spell", "missing", "path"].includes(d.kind) && d.config.show_model) parts.push("👀 mot montré avant");
  if (["spell", "missing", "path"].includes(d.kind) && d.article) parts.push("article à recomposer");
  $("session-options-sum").textContent = parts.join(" · ");
}

function newDraft() {
  return { child_id: state.children[0]?.id, kind: "spell", config: { tables: [2], count: 10, show_model: false, steps: cloneSteps(DEFAULT_STEPS) }, mode: "immediate", level: "normal", article: false, word_ids: [], name: "", q: "", tags: [] };
}
/** Ouvre le formulaire pour modifier une session, ou pour la dupliquer (nouvelle session pré-remplie). */
function openDraft(s, copy, kind = null) {
  state.draft = {
    id: copy ? undefined : s.id, child_id: s.child_id, mode: s.mode, level: s.level || "normal", article: !!s.article,
    kind: s.kind || "spell", config: { tables: [2], count: 10, ...(s.config || {}), steps: cloneSteps(s.config?.steps || DEFAULT_STEPS) },
    word_ids: s.word_ids.slice(), name: copy ? `${s.name} (copie)` : s.name, q: "", tags: [],
  };
  // « Faire un parcours avec ces mots » : mêmes mots, en étapes.
  if (kind) { state.draft.kind = kind; state.draft.name = `${s.name} (parcours)`; }
  renderSessionForm();
  $("session-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderSessionForm() {
  const form = $("session-form");
  form.classList.toggle("hidden", !state.draft);
  if (!state.draft) return;
  const d = state.draft;
  $("session-form-title").textContent = d.id ? "Modifier la mission" : "Nouvelle mission";
  $("session-create").textContent = d.id ? "Enregistrer" : "Créer la mission";
  if (document.activeElement !== $("session-name")) $("session-name").value = d.name || "";
  const sel = $("session-child");
  sel.replaceChildren(...state.children.map((c) => el("option", { value: c.id, textContent: `${c.avatar} ${c.name}` })));
  if (!state.children.some((c) => c.id === d.child_id)) d.child_id = state.children[0]?.id;
  sel.value = d.child_id || "";
  $("session-child-field").classList.toggle("hidden", state.children.length < 2);
  document.querySelectorAll('input[name="session-mode"]').forEach((r) => (r.checked = r.value === d.mode));
  document.querySelectorAll('input[name="session-level"]').forEach((r) => (r.checked = r.value === d.level));
  $("session-article").checked = !!d.article;
  $("session-model").checked = !!d.config.show_model;
  renderKind();
  renderWordPicker();
  renderOptionsSummary();
  if (d.scroll && !$("panel-sessions").classList.contains("hidden")) {
    d.scroll = false;
    setTimeout(() => $("session-form").scrollIntoView({ block: "start" }), 0);
  }
}

/** Le bouton de création attend un enfant, et des mots (ou au moins une table pour les multiplications). */
function updateCreateButton() {
  const d = state.draft;
  if (!d) return;
  $("session-create").disabled = !d.child_id || (d.kind === "mult" ? !d.config.tables.length : !d.word_ids.length);
}

const cloneSteps = (steps) => steps.map((st) => ({ ...st }));
/** « 👀 → 🧩 → 🔤 » : les étapes d'un parcours en un coup d'œil. */
function stepsText(steps = []) {
  return steps.map((st) => (KINDS[st.kind] || KINDS.spell).icon).join(" → ") + ` · ${steps.length} étapes`;
}

/** Étapes d'un parcours : une activité et un niveau chacune, de 2 à 4 étapes. */
function renderSteps() {
  const d = state.draft;
  const steps = d.config.steps;
  $("session-steps").replaceChildren(...steps.map((st, i) => el("li", { className: "path-step" },
    el("span", { className: "path-step-n", textContent: `Étape ${i + 1}` }),
    el("select", {
      "aria-label": `Activité de l'étape ${i + 1}`,
      onchange: (e) => { st.kind = e.target.value; st.level = st.level || "normal"; renderSteps(); renderOptionsSummary(); },
    }, ...STEP_KINDS.map((k) => el("option", { value: k, selected: st.kind === k, textContent: `${KINDS[k].icon} ${KINDS[k].label}` }))),
    el("select", {
      "aria-label": `Niveau de l'étape ${i + 1}`,
      onchange: (e) => { st.level = e.target.value; },
    }, ...Object.entries(st.kind === "choose" ? CHOICE_LEVELS : LEVELS).map(([v, label]) => el("option", { value: v, selected: (st.level || "normal") === v, textContent: label }))),
    el("button", {
      type: "button", className: "btn btn-icon btn-del", textContent: "✕", "aria-label": `Retirer l'étape ${i + 1}`,
      disabled: steps.length <= 2, onclick: () => { steps.splice(i, 1); renderSteps(); renderOptionsSummary(); },
    }))));
  $("session-step-add").disabled = steps.length >= 4;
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
  $("session-mult").classList.toggle("hidden", !mult);
  $("session-words-field").classList.toggle("hidden", mult);
  $("session-level-field").classList.toggle("hidden", mult || d.kind === "choose" || d.kind === "path");
  $("session-article-field").classList.toggle("hidden", mult || d.kind === "choose");
  $("session-path").classList.toggle("hidden", d.kind !== "path");
  if (d.kind === "path") renderSteps();
  $("session-model-field").classList.toggle("hidden", mult || d.kind === "choose");
  $("session-tables").replaceChildren(...Array.from({ length: 10 }, (_, i) => i + 1).map((t) => {
    const on = d.config.tables.includes(t);
    return el("button", {
      type: "button", className: "table-choice" + (on ? " active" : ""), "aria-pressed": String(on), textContent: `× ${t}`,
      onclick: () => { d.config.tables = on ? d.config.tables.filter((x) => x !== t) : [...d.config.tables, t].sort((a, b) => a - b); renderKind(); },
    });
  }));
  $("session-count").value = String(d.config.count || 10);
  const mm = d.config.mult_mode || "choose";
  $("session-mult-mode").replaceChildren(...[
    ["choose", "🎯", "Trouver la réponse", "Le calcul est affiché, l'enfant touche le bon résultat parmi 3."],
    ["type", "⌨️", "Écrire la réponse", "L'enfant tape le résultat sur un pavé de chiffres, sans propositions."],
    ["build", "🧺", "Construire des groupes", "Pour 3 × 4, l'enfant fait 3 groupes de 4 objets (sacs de ballons, paniers de pommes…), un groupe après l'autre. Le calcul s'affiche à la fin."],
  ].map(([v, icon, title, help]) => el("label", { className: "mode" },
    el("input", { type: "radio", name: "session-mult-mode", value: v, checked: mm === v, onchange: () => { d.config.mult_mode = v; } }),
    el("span", { className: "mode-box" }, el("span", { className: "mode-icon", textContent: icon }), el("strong", { textContent: title }), el("small", { textContent: help })))));
  updateCreateButton();
  renderOptionsSummary();
}

/** Choix des mots d'une session : recherche (auto-complétion), tags, création directe. */
function renderWordPicker() {
  const d = state.draft;
  const byId = new Map(state.words.map((w) => [w.id, w]));
  d.word_ids = d.word_ids.filter((id) => byId.has(id));
  const chosen = new Set(d.word_ids);

  // Mots choisis, dans l'ordre.
  $("session-chosen-title").textContent = d.word_ids.length ? `Mots de la mission (${d.word_ids.length})` : "Aucun mot choisi pour l'instant";
  $("session-chosen").replaceChildren(...d.word_ids.map((id, i) => el("span", { className: "picked-word" },
    el("small", { textContent: i + 1 }), " ", displayText(byId.get(id).text).join(""),
    el("button", { type: "button", className: "tag-x", textContent: "×", "aria-label": "Retirer " + byId.get(id).text,
      onclick: () => { d.word_ids = d.word_ids.filter((x) => x !== id); renderWordPicker(); } }))));
  $("session-clear").classList.toggle("hidden", d.word_ids.length < 2);
  // Mots sans voix enregistrée : la voix de l'appareil sera utilisée (moins naturelle).
  const novoice = d.word_ids.map((id) => byId.get(id)).filter((w) => !w.has_audio);
  $("session-novoice").classList.toggle("hidden", !novoice.length || !recorder.supported);
  $("session-novoice-text").textContent = novoice.length === d.word_ids.length
    ? `🔈 ${novoice.length > 1 ? "Aucun de ces mots n'a" : "Ce mot n'a pas"} ta voix : la voix de l'appareil sera utilisée.`
    : `🔈 ${plural(novoice.length, "mot")} sans ta voix : la voix de l'appareil sera utilisée.`;

  if (document.activeElement !== $("session-search")) $("session-search").value = d.q;
  $("session-tags").replaceChildren(tagBar(state.words, d.tags, (tags) => { d.tags = tags; renderWordPicker(); }, "session"));

  const q = d.q.normalize("NFC").replace(/\s+/g, " ").trim();
  const searching = !!(q || d.tags.length);
  const matches = searching ? filterWords(state.words, q, d.tags).filter((w) => !chosen.has(w.id)) : [];
  const exact = q && state.words.find((w) => wordKey(w.text) === wordKey(q));
  const results = [];
  if (q && !exact && Array.from(q).some(isLetter)) {
    results.push(el("button", { type: "button", className: "suggestion create", onclick: () => createAndPick(q) },
      el("span", { textContent: "＋ Créer " }), el("strong", { textContent: `« ${q} »` }),
      d.tags.length ? el("small", { textContent: ` (🏷 ${d.tags.join(", ")})` }) : null));
  }
  results.push(...matches.slice(0, 40).map((w) => el("button", {
    type: "button", className: "suggestion", onclick: () => { d.word_ids.push(w.id); renderWordPicker(); },
  }, el("span", { textContent: "＋" }), " ", displayText(w.text).join(""), w.has_audio ? el("span", { textContent: " 🎙" }) : null)));
  $("session-results").replaceChildren(...results);
  $("session-results-hint").textContent = !searching
    ? "Tape un mot ou touche une famille pour trouver des mots."
    : matches.length > 40 ? `40 mots affichés sur ${matches.length}.` : matches.length || results.length ? "" : "Aucun mot trouvé.";
  const addAll = $("session-add-all");
  addAll.classList.toggle("hidden", matches.length < 2);
  addAll.textContent = `＋ Ajouter les ${matches.length} mots trouvés`;
  updateCreateButton();
}

async function createAndPick(text) {
  const d = state.draft;
  let w;
  try { w = await run(() => api.post("/api/words", { text, tags: d.tags })); } catch (_) { return; }
  const before = state.words.find((x) => x.id !== w.id && wordKey(x.text) === wordKey(w.text));
  if (before) d.word_ids = d.word_ids.filter((id) => id !== before.id); // mot de départ : il vient de changer d'identifiant
  upsertWord(w);
  if (!d.word_ids.includes(w.id)) d.word_ids.push(w.id);
  d.q = "";
  $("session-search").value = "";
  toast(w.created ? `« ${w.text} » ajouté à tes mots 👍` : `« ${w.text} » ajouté à la mission`);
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
        title: silent ? "Lettre muette (toucher pour annuler)" : "Toucher pour marquer comme muette",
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
  if (w.has_audio) chips.append(el("span", { className: "rec-badge", textContent: "ta voix" }));
  if (meta) chips.append(el("span", { className: "word-meta", textContent: meta }));

  const recording = recorder.isRecording(w.id);
  const mic = el("button", {
    type: "button",
    className: "btn btn-icon btn-mic" + (recording ? " recording" : w.has_audio ? " has-rec" : ""),
    textContent: recording ? "⏹" : "🎙",
    title: recording ? "Arrêter l'enregistrement" : w.has_audio ? "Réenregistrer ma voix" : "Enregistrer ma voix",
    disabled: !recorder.supported,
    onclick: () => toggleRecord(w, rerender),
  });
  mic.setAttribute("aria-label", mic.title + " pour " + w.text);

  return el("li", { className: "word-item" },
    el("span", { className: "word-num", textContent: index + 1 }),
    el("div", { className: "word-main" }, chips, extra || null),
    el("div", { className: "word-actions" },
      mic,
      el("button", {
        type: "button", className: "btn btn-icon btn-secondary", textContent: "🔊", "aria-label": "Écouter " + w.text,
        onclick: () => speech.say(w.text, { audioUrl: audioUrl(w) }),
      }),
      el("button", {
        type: "button", className: "btn btn-icon btn-del", textContent: remove.icon, title: remove.label,
        "aria-label": `${remove.label} ${w.text}`, onclick: remove.run,
      }),
    ),
  );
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
        speech.say(w.text, { audioUrl: audioUrl(w) });
      } catch (err) { toast(err.message, "bad"); }
    });
    rerender();
  } catch (err) {
    micError(err);
  }
}

function micError(err) {
  const name = (err && err.name) || "Erreur";
  const msg = (err && err.message) || String(err);
  const help = name === "NotAllowedError"
    ? "Le micro est refusé : autorise-le pour ce site dans les réglages du navigateur, puis recharge la page."
    : name === "NotFoundError" ? "Aucun micro trouvé sur cet appareil." : "Le micro n'a pas pu démarrer.";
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
  $("stats-body").replaceChildren(el("p", { className: "empty", textContent: "Chargement…" }));
  let st;
  try { st = await api.get(`/api/children/${id}/stats`); } catch (err) {
    if (err.status !== 401) { toast(err.message, "bad"); location.hash = "#/children"; }
    return;
  }
  $("stats-avatar").textContent = st.child.avatar;
  $("stats-title").textContent = st.child.name;
  const pct = st.success_rate == null ? "–" : Math.round(st.success_rate * 100) + " %";
  const nEvals = Object.values(st.evals).reduce((a, b) => a + b, 0);
  const feel = st.eval_avg == null ? null : FEELINGS[Math.min(4, Math.max(0, Math.round(st.eval_avg) - 1))];

  const tiles = el("div", { className: "stat-tiles" },
    statTile("Missions", String(st.sessions_count), `${st.sessions_played} jouée${st.sessions_played > 1 ? "s" : ""}`),
    statTile("Réussite moyenne", pct, st.words_played ? `sur ${plural(st.words_played, "mot")} joué${st.words_played > 1 ? "s" : ""}` : "pas encore de mot joué"),
    statTile("Ressenti moyen", feel ? feel.emoji : "–", feel ? `${feel.label} (${plural(nEvals, "avis", "avis")})` : "pas encore d'avis"),
  );

  const maxEval = Math.max(1, ...Object.values(st.evals));
  const evalBars = el("div", { className: "card" },
    el("h2", { textContent: `Comment ${st.child.name} a trouvé les missions` }),
    el("ul", { className: "feel-bars" }, ...FEELINGS.map((f) => el("li", {},
      el("span", { className: "feel-emoji", textContent: f.emoji }),
      el("span", { className: "feel-label", textContent: f.label }),
      el("span", { className: "bar" }, el("span", { className: "bar-fill", style: `width:${(st.evals[f.level] / maxEval) * 100}%` })),
      el("span", { className: "feel-n", textContent: st.evals[f.level] }),
    ))),
  );

  const hard = el("div", { className: "card" },
    el("h2", { textContent: "Mots les plus difficiles" }),
    st.hardest.length
      ? el("ul", { className: "rows" }, ...st.hardest.map((h) => el("li", { className: "row" },
          el("strong", { className: "row-title", textContent: displayText(h.text).join("") }),
          el("span", { className: "row-meta", textContent: `raté ${h.fails} fois sur ${h.tries}` }),
          el("span", { className: "row-meta", textContent: `${h.avg_attempts} essai${h.avg_attempts > 1 ? "s" : ""} en moyenne` }),
        )))
      : el("p", { className: "empty", textContent: "Aucun mot raté pour l'instant. 🎉" }),
  );
  const history = el("div", { className: "card" },
    el("h2", { textContent: "Historique des missions" }),
    el("p", { className: "empty", textContent: "Chargement…" }));
  const reset = el("div", { className: "card reset-card" },
    el("h2", { textContent: "Remettre à zéro" }),
    el("p", { className: "hint", textContent: `Efface les statistiques, l'historique et les ressentis de ${st.child.name}. Les missions, les mots et les réglages sont gardés, et les missions repartent de 0.` }),
    el("button", {
      type: "button", className: "btn btn-small btn-del-text", textContent: "🗑 Remettre les stats à zéro",
      onclick: async () => {
        if (!(await askConfirm(`Effacer toutes les statistiques et l'historique de ${st.child.name} ? C'est définitif.`, { ok: "Tout effacer", danger: true }))) return;
        try { await run(() => api.del(`/api/children/${id}/stats`)); } catch (_) { return; }
        toast("Statistiques remises à zéro");
        showChildStats(id);
      },
    }));
  const learning = learningCards(st, {
    onPlayDaily: () => (location.hash = `#/daily/${id}`),
    onAdvance: async () => {
      try { await run(() => api.post(`/api/children/${id}/advance`, { days: 1 })); } catch (_) { return; }
      toast("Un jour a passé pour les révisions ⏩", "good");
      showChildStats(id);
    },
  });
  // Bilan imprimable (ou en PDF) à apporter chez l'orthophoniste.
  const today = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const printBar = el("div", { className: "print-bar" },
    el("p", { className: "print-only print-head", textContent: `Bilan de ${st.child.name} au ${today}, préparé avec Cartable Malin.` }),
    el("button", {
      type: "button", className: "btn btn-small btn-secondary no-print", textContent: "🖨 Imprimer le bilan (orthophoniste, enseignant)",
      onclick: () => {
        document.querySelectorAll("#stats-body details").forEach((d) => (d.open = true));
        window.print();
      },
    }));
  $("stats-body").replaceChildren(printBar, tiles, learning[0], history, ...learning.slice(1), hard, evalBars, reset);
  try {
    renderHistory(history, await api.get(`/api/children/${id}/history`));
  } catch (err) {
    history.lastChild.textContent = err.message;
  }
}

const LEVEL_LABEL = { help: "Avec aide", normal: "Normal", advanced: "Avancé" };
const fmtDate = (t) => new Date(t).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Historique en lecture seule : chaque partie, ses groupes, et pour chaque mot la réponse, les essais et les aides. */
function renderHistory(box, plays) {
  const title = box.firstChild;
  if (!plays.length) return box.replaceChildren(title, el("p", { className: "empty", textContent: "Aucune mission jouée pour l'instant." }));
  let shown = 10;
  const list = el("div", { className: "history" });
  const more = el("button", { type: "button", className: "btn btn-small btn-ghost history-more", textContent: "Voir plus", onclick: () => { shown += 10; draw(); } });
  const draw = () => {
    list.replaceChildren(...plays.slice(0, shown).map((p, i) => playItem(p, i === 0)));
    more.classList.toggle("hidden", shown >= plays.length);
  };
  draw();
  box.replaceChildren(title, el("p", { className: "hint", textContent: "Touche une mission pour revoir les mots. La réponse montrée est le premier essai, les erreurs sont soulignées." }), list, more);
}

function playItem(p, open) {
  const words = p.groups.flatMap((g) => g.words);
  const good = words.filter((w) => w.success).length;
  const feel = p.feeling ? FEELINGS[p.feeling - 1] : null;
  const det = el("details", { className: "history-play" },
    el("summary", {},
      el("span", { textContent: p.session_name }),
      el("span", { className: "history-date", textContent: fmtDate(p.started_at) }),
      el("span", { className: "badges" },
        el("span", { className: "badge", textContent: p.mode === "continuous" ? "Continu" : "Correction immédiate" }),
        p.level ? el("span", { className: "badge", textContent: LEVEL_LABEL[p.level] || p.level }) : null),
      el("span", { className: "history-score", textContent: `${good}/${words.length} du premier coup${feel ? " · " + feel.emoji : ""}` })),
    ...p.groups.map((g) => el("div", { className: "history-group" },
      el("h3", { textContent: g.name }),
      el("table", { className: "history-words" },
        el("thead", {}, el("tr", {},
          el("th", {}, el("span", { className: "sr-only", textContent: "Résultat" })), el("th", { textContent: "Mot" }), el("th", { textContent: "1re réponse" }),
          el("th", { textContent: "Essais" }), el("th", { textContent: "Aides 💡" }))),
        el("tbody", {}, ...g.words.map((w) => el("tr", {},
          el("td", { textContent: w.success ? "✅" : w.skipped ? "⏭" : "🔁", title: w.skipped ? "Mot passé" : "" }),
          el("td", { className: "hw-word" }, ...displayText(w.text).map((ch, ci) => el("span", { className: w.silent.includes(ci) ? "silent" : "", textContent: ch }))),
          el("td", { className: "hw-answer" }, ...answerSpans(w)),
          el("td", { textContent: String(w.attempts) }),
          el("td", { textContent: w.hints ? String(w.hints) : "–" }),
        )))))));
  det.open = open;
  return det;
}

function answerSpans(w) {
  if (!w.answer) return [el("span", { textContent: w.skipped ? "passé sans répondre" : w.success ? "juste" : "–" })];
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
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => (location.hash = "#/" + t.dataset.tab)));

  $("child-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("child-name");
    if (!input.value.trim()) return;
    await createChild(input.value, newAvatar);
    input.value = "";
    showDashboard();
  });

  // Banque de mots
  $("bank-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("bank-input");
    const text = input.value.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!text || !Array.from(text).some(isLetter)) return;
    const w = await run(() => api.post("/api/words", { text, tags: state.bank.tags }));
    if (!upsertWord(w)) toast(`Le mot « ${w.text} » existe déjà`);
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
    const list = filterWords(state.words, state.bank.q, state.bank.tags);
    try { await run(() => api.post("/api/words/tags", { ids: list.map((w) => w.id), add: tag })); } catch (_) { return; }
    list.forEach((w) => { if (!(w.tags || []).some((t) => tagKey(t) === tagKey(tag))) w.tags = [...(w.tags || []), tag]; });
    $("bank-bulk-tag").value = "";
    toast(`${plural(list.length, "mot")} rangé${list.length > 1 ? "s" : ""} dans la famille « ${tag} »`, "good");
    renderWordBank();
  });

  // Sessions
  $("new-session-btn").addEventListener("click", () => {
    state.draft = state.draft && !state.draft.id ? null : newDraft();
    state.next = null;
    renderSessionNext();
    renderSessionForm();
  });
  $("session-child").addEventListener("change", (e) => { state.draft.child_id = e.target.value; });
  $("session-name").addEventListener("input", (e) => { state.draft.name = e.target.value; });
  document.querySelectorAll('input[name="session-mode"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.mode = r.value; renderOptionsSummary(); }));
  document.querySelectorAll('input[name="session-level"]').forEach((r) =>
    r.addEventListener("change", () => { state.draft.level = r.value; renderOptionsSummary(); }));
  $("session-article").addEventListener("change", (e) => { state.draft.article = e.target.checked; renderOptionsSummary(); });
  $("session-model").addEventListener("change", (e) => { state.draft.config.show_model = e.target.checked; renderOptionsSummary(); });
  $("session-count").addEventListener("change", (e) => { state.draft.config.count = Number(e.target.value); });
  $("session-cancel").addEventListener("click", () => { state.draft = null; renderSessionForm(); });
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
    filterWords(state.words, d.q, d.tags).forEach((w) => { if (!chosen.has(w.id)) d.word_ids.push(w.id); });
    renderWordPicker();
  });
  $("sessions-q").addEventListener("input", (e) => { state.sessView.q = e.target.value; state.sessView.shown = {}; renderSessions(); });
  $("session-clear").addEventListener("click", () => { state.draft.word_ids = []; renderWordPicker(); });
  $("session-novoice-btn").addEventListener("click", () => {
    const byId = new Map(state.words.map((w) => [w.id, w]));
    recordWords(state.draft.word_ids.map((id) => byId.get(id)).filter((w) => w && !w.has_audio), () => { renderWordPicker(); renderWordBank(); });
  });
  $("bank-record").addEventListener("click", () => {
    const list = filterWords(state.words, state.bank.q, state.bank.tags).filter((w) => !w.has_audio);
    recordWords(list, (n) => { renderWordBank(); if (n) toast(`${plural(n, "mot")} enregistré${n > 1 ? "s" : ""} 🎙`, "good"); });
  });
  $("session-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = state.draft;
    const payload = { child_id: d.child_id, mode: d.mode, level: d.level, article: d.article, word_ids: d.word_ids, name: d.name, kind: d.kind, config: d.config };
    if (d.id) {
      await run(() => api.patch(`/api/sessions/${d.id}`, payload));
      toast("Mission modifiée", "good");
    } else {
      const s = await run(() => api.post("/api/sessions", payload));
      toast("Mission créée 🎉", "good");
      state.next = { id: s.id, child_id: d.child_id };
    }
    state.draft = null;
    showDashboard("sessions");
  });

  $("stats-back").addEventListener("click", () => (location.hash = "#/children"));
}
