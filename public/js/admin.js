/* Superadmin : la liste des guides, un nouveau code de secours pour un guide bloqué, suppression. */
import { api } from "./api.js";
import { $, el, toast } from "./util.js";
import { showRecoveryCode } from "./account.js";

const fmt = (t) => (t ? new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "jamais");

const view = { q: "", page: 1 };
let searchTimer = null;

/** Liste des guides : recherche par e-mail et pages de 50 (côté serveur). */
export async function renderAdmin() {
  const box = $("admin-body");
  if (!$("admin-q")) {
    const input = el("input", {
      id: "admin-q", className: "filter", type: "search", placeholder: "🔍 Chercher un e-mail", "aria-label": "Chercher un guide par e-mail",
      autocapitalize: "off", spellcheck: false, value: view.q,
      oninput: (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { view.q = e.target.value; view.page = 1; loadGuides(); }, 250); },
    });
    box.replaceChildren(el("div", { className: "card" },
      el("h2", { textContent: "🛡 Guides" }),
      el("div", { id: "admin-totals", className: "stat-tiles" }),
      input,
      el("p", { id: "admin-count", className: "row-meta" }),
      el("ul", { id: "admin-list", className: "rows admin-guides" }),
      el("div", { id: "admin-pages", className: "admin-pages" })));
  }
  return loadGuides();
}

async function loadGuides() {
  const list = $("admin-list");
  list.replaceChildren(el("li", { className: "empty", textContent: "Chargement…" }));
  let r;
  try { r = await api.get(`/api/admin/guides?q=${encodeURIComponent(view.q)}&page=${view.page}`); } catch (err) { list.replaceChildren(el("li", { className: "empty", textContent: err.message })); return; }
  view.page = r.page;
  $("admin-totals").replaceChildren(tile("Guides", r.totals.guides), tile("Enfants", r.totals.children), tile("Missions", r.totals.missions), tile("Mots joués", r.totals.words_played));
  $("admin-count").textContent = view.q ? `${r.total} guide${r.total > 1 ? "s" : ""} trouvé${r.total > 1 ? "s" : ""}` : "";
  list.replaceChildren(...(r.guides.length ? r.guides.map(guideRow) : [el("li", { className: "empty", textContent: "Aucun guide trouvé." })]));
  $("admin-pages").replaceChildren(...(r.pages > 1 ? [
    el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "⬅ Précédents", disabled: r.page <= 1, onclick: () => { view.page--; loadGuides(); } }),
    el("span", { className: "row-meta", textContent: `Page ${r.page} sur ${r.pages}` }),
    el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "Suivants ➡", disabled: r.page >= r.pages, onclick: () => { view.page++; loadGuides(); } }),
  ] : []));
}

function guideRow(g) {
  return el("li", { className: "row" },
    el("strong", { className: "row-title", textContent: g.email + (g.is_admin ? " (toi)" : "") }),
    el("span", { className: "row-meta", textContent: `inscrit le ${fmt(g.created_at)} · ${g.children} enfant${g.children > 1 ? "s" : ""} · ${g.missions} mission${g.missions > 1 ? "s" : ""} · dernier jeu : ${fmt(g.last_played)}` }),
    el("span", { className: "row-meta", textContent: [g.has_recovery ? "code de secours ✓" : "pas de code de secours", g.passkeys ? `${g.passkeys} passkey${g.passkeys > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ") }),
    el("div", { className: "admin-actions" },
      el("button", { type: "button", className: "btn btn-small btn-secondary", textContent: "🔑 Nouveau code de secours", onclick: async () => {
        if (!confirm(`Créer un nouveau code de secours pour ${g.email} ? Ses appareils seront déconnectés et l'ancien code ne marchera plus.`)) return;
        try { const r = await api.post(`/api/admin/guides/${g.id}/recovery`, {}); showRecoveryCode(r.recovery_code); } catch (err) { toast(err.message, "bad"); }
      } }),
      g.is_admin ? null : el("button", { type: "button", className: "btn btn-small btn-del-text", textContent: "🗑 Supprimer", onclick: async () => {
        if (!confirm(`Supprimer définitivement ${g.email}, ses enfants, ses mots, ses missions et tous les résultats ?`)) return;
        try { await api.del(`/api/admin/guides/${g.id}`); toast("Guide supprimé"); loadGuides(); } catch (err) { toast(err.message, "bad"); }
      } })));
}

const tile = (label, value) => el("div", { className: "stat-tile" },
  el("span", { className: "stat-label", textContent: label }), el("span", { className: "stat-value", textContent: String(value) }));
