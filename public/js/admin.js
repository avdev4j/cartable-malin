/* Superadmin : la liste des guides, un nouveau code de secours pour un guide bloqué, suppression. */
import { api } from "./api.js";
import { $, el, toast } from "./util.js";
import { showRecoveryCode } from "./account.js";

const fmt = (t) => (t ? new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "jamais");

export async function renderAdmin() {
  const box = $("admin-body");
  box.replaceChildren(el("p", { className: "empty", textContent: "Chargement…" }));
  let guides;
  try { guides = await api.get("/api/admin/guides"); } catch (err) { box.replaceChildren(el("p", { className: "empty", textContent: err.message })); return; }
  const sum = (k) => guides.reduce((a, g) => a + (g[k] || 0), 0);
  box.replaceChildren(
    el("div", { className: "card" },
      el("h2", { textContent: "🛡 Guides" }),
      el("div", { className: "stat-tiles" },
        tile("Guides", guides.length), tile("Enfants", sum("children")), tile("Missions", sum("missions")), tile("Mots joués", sum("words_played"))),
      el("ul", { className: "rows admin-guides" }, ...guides.map((g) => el("li", { className: "row" },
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
            try { await api.del(`/api/admin/guides/${g.id}`); toast("Guide supprimé"); renderAdmin(); } catch (err) { toast(err.message, "bad"); }
          } })),
      ))),
    ),
  );
}

const tile = (label, value) => el("div", { className: "stat-tile" },
  el("span", { className: "stat-label", textContent: label }), el("span", { className: "stat-value", textContent: String(value) }));
