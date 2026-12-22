/* Onglet Enfants : fiches, assistant d'ajout, accès enfant, confort de lecture. */
import { api } from "../api.js";
import { showDashboard } from "../dashboard.js";
import { getLang, LANGS, t } from "../i18n.js";
import { $, askConfirm, el, keepFocus, pictureCode, toast } from "../util.js";
import { newDraft } from "./mission-form.js";
import { FONTS, NEW_CODE_MSG, plural, run, SIZES, state, THEMES, withFocus } from "./state.js";

export const AVATARS = ["🦊", "🐼", "🦁", "🐸", "🐯", "🐨", "🦄", "🐙", "🐧", "🐶", "🐱", "🦖"];

function avatarPicker(current, onPick) {
  return el("div", { className: "avatar-picker", role: "group", "aria-label": t("Choisir un avatar") },
    ...AVATARS.map((a) => el("button", {
      type: "button", className: "avatar-choice" + (a === current ? " active" : ""), textContent: a,
      "aria-label": t("Avatar {a}", { a }), "aria-pressed": String(a === current), onclick: () => onPick(a),
    })));
}

// --- Enfants ---------------------------------------------------------------
export async function createChild(name, avatar) {
  // L'enfant reçoit la langue de l'adulte qui le crée ; elle se change sur sa fiche.
  return run(() => api.post("/api/children", { name, avatar, settings: { lang: getLang() } }));
}

export function renderChildren() {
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
renderChildren = withFocus(renderChildren);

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

export function openChildWizard() {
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
  import("../vendor/qrcode.js").then(({ default: qrcode }) => {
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

/** Ouvre l'onglet Enfants sur l'accès de l'enfant. */
export function openAccess(childId) {
  state.accessChild = childId;
  location.hash = "#/children";
}
