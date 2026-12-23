/* Superadmin : vue d'ensemble, création de compte, liste et fiche des guides (enfants, stats),
   désactivation, nouveau code de secours, suppression. */
import { api } from "./api.js";
import { $, el, toast, askConfirm, KINDS, FEELINGS, megas, spaceBar } from "./util.js";
import { showRecoveryCode } from "./account.js";

const fmt = (t) => (t ? new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "jamais");
const pct = (r) => (r == null ? null : Math.round(r * 100) + " %");
const plural = (n, s, p = s + "s") => `${n} ${n > 1 ? p : s}`;

const view = { q: "", page: 1 };
let searchTimer = null;

/** Accueil de l'admin : vue d'ensemble, création de compte, liste des guides (recherche par e-mail, pages de 50). */
export async function renderAdmin() {
  const box = $("admin-body");
  if (!$("admin-q")) {
    const input = el("input", {
      id: "admin-q", className: "filter", type: "search", placeholder: "🔍 Chercher un e-mail", "aria-label": "Chercher un guide par e-mail",
      autocapitalize: "off", spellcheck: false, value: view.q,
      oninput: (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { view.q = e.target.value; view.page = 1; loadGuides(); }, 250); },
    });
    box.replaceChildren(
      el("div", { id: "admin-overview" }, el("div", { className: "card" }, el("h2", { textContent: "📊 Vue d'ensemble" }), el("p", { className: "empty", textContent: "Chargement…" }))),
      el("div", { id: "admin-space" }),
      createCard(),
      el("div", { className: "card" },
        el("h2", { textContent: "🛡 Guides" }),
        input,
        el("p", { id: "admin-count", className: "row-meta" }),
        el("ul", { id: "admin-list", className: "rows admin-guides" }),
        el("div", { id: "admin-pages", className: "admin-pages" })));
    loadOverview();
    loadSpace();
  }
  return loadGuides();
}

/** Place prise dans la base gratuite (500 Mo pour toute l'app) : surtout des voix. */
async function loadSpace() {
  let s;
  try { s = await api.get("/api/admin/space"); } catch (_) { return; } // le reste de la page suffit
  const box = $("admin-space");
  if (!box) return;
  const text = `${megas(s.used)} utilisés sur ${megas(s.max)}, dont ${megas(s.voices)} de voix`;
  box.replaceChildren(el("div", { className: "card" },
    el("h2", { textContent: "📦 Place dans la base" }),
    el("p", { className: "row-meta", id: "admin-space-text", textContent: text }),
    spaceBar(s.used, s.max, text),
    s.used > s.stop ? el("p", { className: "row-meta warn", textContent: `⚠️ Plus de ${megas(s.stop)} : les nouveaux enregistrements sont refusés, le reste de l'app marche.` })
      : s.used > s.max * 0.7 ? el("p", { className: "row-meta warn", textContent: `⚠️ La base se remplit. À ${megas(s.stop)}, les nouveaux enregistrements seront refusés.` }) : null,
    s.guides.length ? el("details", {}, el("summary", { textContent: "Comptes qui en prennent le plus" }),
      el("ul", { className: "rows" }, ...s.guides.map((g) => el("li", { className: "row" },
        el("a", { className: "row-title", href: "#/admin/guide/" + g.id, textContent: g.email }),
        el("span", { className: "row-meta", textContent: `${megas(g.used)} · ${plural(g.recordings, "enregistrement")}` }))))) : null));
}

async function loadOverview() {
  try {
    const st = await api.get("/api/admin/stats");
    const g = st.guides;
    $("admin-overview").replaceChildren(
      el("div", { className: "card" },
        el("h2", { textContent: "📊 Vue d'ensemble" }),
        el("div", { className: "stat-tiles", id: "admin-totals" },
          tile("Guides", g.total, [g.disabled ? `${g.disabled} désactivé${g.disabled > 1 ? "s" : ""}` : null, g.waiting ? `${g.waiting} sans mot de passe choisi` : null].filter(Boolean).join(" · ")),
          tile("Guides actifs", `${g.login_7} / ${g.login_30}`, "venus dans l'app en 7 jours / en 30 jours"),
          tile("Nouveaux guides", g.new_30, "30 derniers jours"),
          tile("Enfants", st.children, `${st.children_active_7} actifs en 7 jours, ${st.children_active_30} en 30 jours`))),
      ...statsCards(st));
  } catch (err) {
    $("admin-overview").replaceChildren(el("div", { className: "card" }, el("p", { className: "empty", textContent: err.message })));
  }
}

/** Les stats communes (toute l'app ou un guide) : activité, réussite, types de mission, semaines, ressenti. */
function statsCards(st) {
  const cards = [el("div", { className: "card" },
    el("h2", { textContent: "🎯 Activité" }),
    el("div", { className: "stat-tiles" },
      tile("Missions créées", st.missions),
      tile("Mots et calculs joués", st.words_played, plural(st.plays, "séance")),
      tile("Réussis", pct(st.success_rate)),
      tile("Du premier coup", pct(st.first_try_rate), "sans ampoule"),
      tile("Avec l'ampoule", pct(st.hints_rate)),
      tile("Passés", st.skipped)))];
  const kinds = Object.entries(st.kinds).sort((a, b) => b[1] - a[1]);
  if (kinds.length) {
    const max = Math.max(...kinds.map(([, n]) => n));
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: "🧩 Types de mission" }),
      el("ul", { className: "kind-bars" }, ...kinds.map(([k, n]) => el("li", {},
        el("span", { className: "kb-icon", "aria-hidden": "true", textContent: (KINDS[k] || { icon: "•" }).icon }),
        el("span", { className: "kb-label", textContent: (KINDS[k] || { label: k }).label }),
        el("span", { className: "kb-n", textContent: plural(n, "mission") }),
        el("span", { className: "bar kb-bar" }, el("span", { className: "bar-fill", style: `width:${Math.round((n / max) * 100)}%` })))))));
  }
  if (st.weeks.some((w) => w.words)) {
    const maxN = Math.max(1, ...st.weeks.map((w) => w.words));
    const day = (t) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: "📈 Les 8 dernières semaines" }),
      el("p", { className: "hint", textContent: "Hauteur : mots et calculs joués. Chiffre : part réussie. Sous la date : enfants qui ont joué." }),
      el("div", { className: "timeline", role: "img", "aria-label": st.weeks.map((w) => `semaine du ${day(w.start)} : ${w.words} joués` + (w.words ? `, ${pct(w.success_rate)} réussis, ${plural(w.children, "enfant")}` : "")).join(" ; ") },
        ...st.weeks.map((w) => el("div", { className: "tl-col" },
          el("span", { className: "tl-pct", textContent: w.words ? pct(w.success_rate) : "" }),
          el("span", { className: "tl-bar" + (w.words ? "" : " empty"), style: `height:${Math.max(4, (w.words / maxN) * 100)}px` }),
          el("span", { className: "tl-label", textContent: day(w.start) }),
          el("span", { className: "tl-label", textContent: w.children ? "🧒 " + w.children : "" }))))));
  }
  const nFeel = Object.values(st.feelings).reduce((a, b) => a + b, 0);
  if (nFeel) {
    cards.push(el("div", { className: "card" },
      el("h2", { textContent: "💬 Ressenti des enfants" }),
      el("ul", { className: "feel-bars" }, ...FEELINGS.map((f) => el("li", {},
        el("span", { "aria-hidden": "true", textContent: f.emoji }),
        el("span", { textContent: f.label }),
        el("span", { className: "bar" }, el("span", { className: "bar-fill", style: `width:${Math.round((st.feelings[f.level] / nFeel) * 100)}%` })),
        el("span", { textContent: String(st.feelings[f.level]) }))))));
  }
  return cards;
}

/** Mot de passe provisoire facile à dicter : pas de 0/O ni de 1/l/I. */
function tempPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => abc[x % abc.length]).join("").match(/.{4}/g).join("-");
}

function createCard() {
  const email = el("input", { id: "admin-new-email", type: "email", required: true, autocomplete: "off", autocapitalize: "off", spellcheck: false });
  const pwd = el("input", { id: "admin-new-pwd", type: "text", required: true, minLength: 8, autocomplete: "off", spellcheck: false, value: tempPassword() });
  const err = el("p", { className: "form-error", "aria-live": "polite" });
  const done = el("div", { id: "admin-new-done", role: "status" });
  const btn = el("button", { type: "submit", className: "btn btn-go", textContent: "Créer le compte" });
  const form = el("form", { id: "admin-create", className: "account-form", autocomplete: "off" },
    el("label", { className: "field" }, "E-mail du guide", email),
    el("label", { className: "field" }, "Mot de passe provisoire (8 caractères minimum)", pwd),
    el("p", { className: "hint", textContent: "Le guide devra choisir son propre mot de passe à sa première connexion. Il recevra alors son code de secours." }),
    err, btn, done);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    done.replaceChildren();
    btn.disabled = true;
    try {
      const r = await api.post("/api/admin/guides", { email: email.value, password: pwd.value });
      const text = `Ton compte Cartable Malin est prêt.\nAdresse : ${location.origin}\nE-mail : ${r.email}\nMot de passe provisoire : ${pwd.value}\nÀ ta première connexion, tu choisiras ton propre mot de passe.`;
      const copy = el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: "📋 Copier le message", onclick: async () => {
        try { await navigator.clipboard.writeText(text); copy.textContent = "✅ Copié"; } catch (_) { toast("Copie impossible : recopie-le à la main.", "bad"); }
      } });
      done.replaceChildren(el("div", { className: "profile-summary" },
        el("p", {}, "✅ Compte créé. À transmettre au guide :"),
        el("pre", { className: "admin-message", textContent: text }), copy));
      email.value = "";
      pwd.value = tempPassword();
      loadGuides();
      loadOverview();
    } catch (x) { err.textContent = x.message; } finally { btn.disabled = false; }
  });
  return el("details", { className: "card tags-card" }, el("summary", {}, el("h2", { className: "tags-card-title", textContent: "➕ Créer un compte de guide" })), form);
}

async function loadGuides() {
  const list = $("admin-list");
  if (!list) return;
  list.replaceChildren(el("li", { className: "empty", textContent: "Chargement…" }));
  let r;
  try { r = await api.get(`/api/admin/guides?q=${encodeURIComponent(view.q)}&page=${view.page}`); } catch (err) { list.replaceChildren(el("li", { className: "empty", textContent: err.message })); return; }
  view.page = r.page;
  $("admin-count").textContent = view.q ? `${r.total} guide${r.total > 1 ? "s" : ""} trouvé${r.total > 1 ? "s" : ""}` : "";
  list.replaceChildren(...(r.guides.length ? r.guides.map(guideRow) : [el("li", { className: "empty", textContent: "Aucun guide trouvé." })]));
  $("admin-pages").replaceChildren(...(r.pages > 1 ? [
    el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "⬅ Précédents", disabled: r.page <= 1, onclick: () => { view.page--; loadGuides(); } }),
    el("span", { className: "row-meta", textContent: `Page ${r.page} sur ${r.pages}` }),
    el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "Suivants ➡", disabled: r.page >= r.pages, onclick: () => { view.page++; loadGuides(); } }),
  ] : []));
}

function statusBadges(g) {
  return el("span", { className: "badges" },
    g.disabled ? el("span", { className: "badge badge-off", textContent: "⏸ Désactivé" }) : null,
    g.must_reset ? el("span", { className: "badge", textContent: "🔑 Mot de passe pas encore choisi" }) : null);
}

function guideRow(g) {
  return el("li", { className: "row" + (g.disabled ? " row-off" : "") },
    el("strong", { className: "row-title", textContent: g.email + (g.is_admin ? " (toi)" : "") }),
    statusBadges(g),
    el("span", { className: "row-meta", textContent: `inscrit le ${fmt(g.created_at)} · ${plural(g.children, "enfant")} · ${plural(g.missions, "mission")} · dernier jeu : ${fmt(g.last_played)} · dernière visite : ${fmt(g.last_login_at)}` }),
    el("span", { className: "row-meta", textContent: [g.has_recovery ? "code de secours ✓" : "pas de code de secours", g.passkeys ? plural(g.passkeys, "passkey") : null].filter(Boolean).join(" · ") }),
    el("div", { className: "admin-actions" },
      el("a", { className: "btn btn-small btn-go", href: "#/admin/guide/" + g.id, textContent: "👁 Voir", "aria-label": "Voir la fiche de " + g.email }),
      ...guideActions(g, () => loadGuides())));
}

/** Boutons d'action sur un guide, dans la liste et sur sa fiche. */
function guideActions(g, refresh) {
  return [
    g.is_admin ? null : el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: g.disabled ? "▶ Réactiver" : "⏸ Désactiver", onclick: async () => {
      if (!g.disabled && !(await askConfirm(`Le guide et ses enfants ne pourront plus se connecter. Rien n'est effacé : tu pourras réactiver le compte.`, { title: `Désactiver ${g.email} ?`, ok: "Désactiver", danger: true }))) return;
      try {
        await api.post(`/api/admin/guides/${g.id}/${g.disabled ? "enable" : "disable"}`, {});
        toast(g.disabled ? "Compte réactivé" : "Compte désactivé", "good");
        refresh();
      } catch (err) { toast(err.message, "bad"); }
    } }),
    el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: "🔑 Nouveau code de secours", onclick: async () => {
      if (!(await askConfirm(`Ses appareils seront déconnectés et l'ancien code ne marchera plus.`, { title: `Nouveau code de secours pour ${g.email} ?`, ok: "Créer le code" }))) return;
      try { const r = await api.post(`/api/admin/guides/${g.id}/recovery`, {}); showRecoveryCode(r.recovery_code); } catch (err) { toast(err.message, "bad"); }
    } }),
    g.is_admin ? null : el("button", { type: "button", className: "btn btn-small btn-del-text", textContent: "🗑 Supprimer", onclick: async () => {
      if (!(await askConfirm(`Ses enfants, ses mots, ses missions et tous les résultats seront effacés. On ne peut pas revenir en arrière.`, { title: `Supprimer ${g.email} ?`, ok: "Supprimer définitivement", danger: true }))) return;
      try { await api.del(`/api/admin/guides/${g.id}`); toast("Guide supprimé"); location.hash = "#/admin"; loadGuides(); } catch (err) { toast(err.message, "bad"); }
    } }),
  ];
}

/** Fiche d'un guide : son compte, ses enfants et ses stats. */
export async function renderAdminGuide(id) {
  const box = $("admin-body");
  const back = el("a", { className: "btn btn-small btn-ghost", href: "#/admin", textContent: "← Tous les guides" });
  box.replaceChildren(back, el("div", { className: "card" }, el("p", { className: "empty", textContent: "Chargement…" })));
  let r;
  try { r = await api.get(`/api/admin/guides/${encodeURIComponent(id)}`); } catch (err) {
    box.replaceChildren(back, el("div", { className: "card" }, el("p", { className: "empty", textContent: err.message })));
    return;
  }
  const g = r.guide;
  box.replaceChildren(
    back,
    el("div", { className: "card" + (g.disabled ? " row-off" : "") },
      el("h2", { id: "admin-guide-title", tabindex: "-1", textContent: "🧑‍🏫 " + g.email }),
      statusBadges(g),
      el("ul", { className: "admin-facts" },
        el("li", { textContent: `Inscrit le ${fmt(g.created_at)}` }),
        el("li", { textContent: `Dernière visite : ${fmt(g.last_login_at)}` }),
        g.disabled ? el("li", { textContent: `Désactivé le ${fmt(g.disabled_at)}` }) : null,
        el("li", { textContent: g.has_recovery ? "Code de secours créé" : "Pas de code de secours" }),
        el("li", { textContent: g.passkeys ? plural(g.passkeys, "passkey") : "Pas de passkey" }),
        el("li", { textContent: `${plural(g.words, "mot personnel", "mots personnels")}, ${plural(g.recordings, "enregistré")} avec sa voix` }),
        el("li", { textContent: `${plural(g.phrases, "consigne enregistrée", "consignes enregistrées")}` }),
        el("li", { textContent: `Voix : ${megas(g.voices.used)} sur ${megas(g.voices.max)}` })),
      el("div", { className: "admin-actions" }, ...guideActions(g, () => renderAdminGuide(id)))),
    el("div", { className: "card" },
      el("h2", { textContent: `🧒 Enfants (${r.children.length})` }),
      r.children.length ? el("ul", { className: "rows admin-children" }, ...r.children.map((c) => el("li", { className: "row" },
        el("span", { className: "row-avatar", "aria-hidden": "true", textContent: c.avatar }),
        el("strong", { className: "row-title", textContent: c.name }),
        el("span", { className: "row-meta", textContent: [
          `ajouté le ${fmt(c.created_at)}`, c.has_access ? "accès enfant ✓" : "sans accès enfant", plural(c.missions, "mission"),
          `${c.words_played} joués`, c.words_played ? `réussis : ${pct(c.success_rate)}` : null, `dernier jeu : ${fmt(c.last_played)}`,
          c.feelings ? `ressenti moyen : ${feelingLabel(c.feeling_avg)}` : null,
        ].filter(Boolean).join(" · ") }))))
        : el("p", { className: "empty", textContent: "Aucun enfant." })),
    ...statsCards(r.stats));
  $("admin-guide-title").focus();
}

function feelingLabel(avg) {
  const f = FEELINGS[Math.max(0, Math.min(4, Math.round(avg) - 1))];
  return `${f.emoji} ${f.label.toLowerCase()}`;
}

/** Une tuile de chiffre ; sans valeur (rien de joué), « pas encore » en petit à la place. */
const tile = (label, value, sub) => el("div", { className: "stat-tile" },
  el("span", { className: "stat-label", textContent: label }),
  el("span", { className: "stat-value" + (value == null ? " none" : ""), textContent: value == null ? "pas encore" : String(value) }),
  sub ? el("span", { className: "row-meta", textContent: sub }) : null);
