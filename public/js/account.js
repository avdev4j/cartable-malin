/* Mon compte : code de secours, mot de passe, export des données, suppression du compte. */
import { api } from "./api.js";
import { $, el, toast } from "./util.js";

/** Affiche le code de secours une seule fois, avec un bouton pour le copier. */
export function showRecoveryCode(code, onDone) {
  const overlay = el("div", { className: "overlay", role: "dialog", "aria-modal": "true", "aria-label": "Code de secours" });
  const copy = el("button", {
    type: "button", className: "btn btn-secondary", textContent: "📋 Copier",
    onclick: async () => {
      try { await navigator.clipboard.writeText(code); copy.textContent = "✅ Copié"; } catch (_) { toast("Copie impossible : recopie-le à la main.", "bad"); }
    },
  });
  overlay.append(el("div", { className: "card record-box" },
    el("h2", { textContent: "🔑 Ton code de secours" }),
    el("p", { textContent: "Il te permettra de choisir un nouveau mot de passe si tu l'oublies. Note-le ou range-le dans ton gestionnaire de mots de passe : il ne sera plus affiché." }),
    el("p", { className: "recovery-code", textContent: code }),
    el("div", { className: "record-nav" },
      copy,
      el("button", { type: "button", className: "btn btn-go", textContent: "J'ai noté mon code", onclick: () => { overlay.remove(); onDone && onDone(); } }))));
  document.body.append(overlay);
}

function passwordForm({ id, button, danger, extra = [], onSubmit }) {
  const pwd = el("input", { id: id + "-pwd", type: "password", required: true, autocomplete: "current-password" });
  const err = el("p", { className: "form-error", "aria-live": "polite" });
  const btn = el("button", { type: "submit", className: "btn " + (danger ? "btn-del" : "btn-secondary"), textContent: button });
  const form = el("form", { className: "account-form", autocomplete: "off" },
    el("label", { className: "field" }, "Mot de passe actuel", pwd), ...extra, err, btn);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    btn.disabled = true;
    try { await onSubmit(pwd.value); pwd.value = ""; } catch (x) { err.textContent = x.message; } finally { btn.disabled = false; }
  });
  return form;
}

export function renderAccount(me) {
  const recovery = passwordForm({
    id: "acc-rec", button: me.has_recovery ? "Créer un nouveau code" : "Créer mon code de secours",
    onSubmit: async (password) => {
      const r = await api.post("/api/account/recovery", { password });
      me.has_recovery = true;
      $("recovery-nudge")?.classList.add("hidden");
      showRecoveryCode(r.recovery_code, () => renderAccount(me));
    },
  });
  const newPwd = el("input", { type: "password", required: true, minLength: 8, autocomplete: "new-password" });
  const password = passwordForm({
    id: "acc-pwd", button: "Changer le mot de passe",
    extra: [el("label", { className: "field" }, "Nouveau mot de passe (8 caractères minimum)", newPwd)],
    onSubmit: async (pw) => {
      await api.post("/api/account/password", { password: pw, new_password: newPwd.value });
      newPwd.value = "";
      toast("Mot de passe changé", "good");
    },
  });
  const del = passwordForm({
    id: "acc-del", button: "🗑 Supprimer mon compte", danger: true,
    onSubmit: async (pw) => {
      if (!confirm("Supprimer définitivement ton compte, tes enfants, tes mots, tes enregistrements et tous les résultats ?")) return;
      await api.del("/api/account", { password: pw });
      location.hash = "";
      location.reload();
    },
  });
  $("account-body").replaceChildren(
    el("div", { className: "card" },
      el("h2", { textContent: "Mon compte" }),
      el("p", {}, "Connecté avec ", el("strong", { textContent: me.email }), ".")),
    el("div", { className: "card" },
      el("h2", { textContent: "🔑 Code de secours" }),
      el("p", { className: "hint", textContent: me.has_recovery
        ? "Tu as un code de secours. Si tu l'as perdu, crée-en un nouveau : l'ancien ne marchera plus."
        : "Tu n'as pas encore de code de secours. Sans lui, un mot de passe oublié ne peut pas être retrouvé." }),
      recovery),
    el("div", { className: "card" }, el("h2", { textContent: "Mot de passe" }), password),
    el("div", { className: "card" },
      el("h2", { textContent: "Mes données" }),
      el("p", { className: "hint", textContent: "Télécharge tout ce que Cartable Malin garde pour toi : enfants, mots, missions et résultats (fichier JSON)." }),
      el("div", { className: "record-nav" },
        el("a", { className: "btn btn-secondary", href: "/api/account/export", download: "", textContent: "⬇ Télécharger mes données" }),
        el("a", { className: "btn btn-ghost", href: "/confidentialite.html", target: "_blank", rel: "noopener", textContent: "🔒 Confidentialité" }))),
    el("div", { className: "card danger-zone" },
      el("h2", { textContent: "Supprimer mon compte" }),
      el("p", { className: "hint", textContent: "Tout est effacé tout de suite, sans retour possible. Les codes des enfants ne marcheront plus." }),
      del),
  );
}
