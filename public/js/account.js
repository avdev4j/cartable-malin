/* Mon compte : code de secours, mot de passe, export des données, suppression du compte. */
import { api } from "./api.js";
import { $, el, toast, trapFocus, askConfirm } from "./util.js";
import { passkeySupported, addPasskey } from "./passkey.js";
import { PHRASES, phraseUrl } from "./say.js";
import { recordWords } from "./recordall.js";

/** Ma voix pour les consignes : les phrases fixes lues à l'enfant, enregistrées par le guide. */
function phrasesCard() {
  const card = el("div", { className: "card", id: "phrases-card" }, el("h2", { textContent: "🎙 Ma voix pour les consignes" }), el("p", { className: "empty", textContent: "Chargement…" }));
  const render = (versions) => {
    const n = PHRASES.filter((p) => versions[p.key]).length;
    card.replaceChildren(
      el("h2", { textContent: "🎙 Ma voix pour les consignes" }),
      el("p", { className: "hint", textContent: "Les consignes et les encouragements sont lus à l'enfant si « Lire les consignes » est activé. Sur iPhone en mode silencieux, la voix de l'appareil est coupée : enregistre ces phrases avec ta voix, elles seront entendues même en silencieux, et ton enfant reconnaîtra ta voix." }),
      el("p", { className: "row-meta", id: "phrases-count", textContent: `${n} phrase${n > 1 ? "s" : ""} enregistrée${n > 1 ? "s" : ""} sur ${PHRASES.length}` }),
      el("button", {
        type: "button", className: "btn btn-secondary", textContent: n ? "🎙 Réécouter ou refaire" : "🎙 Enregistrer les consignes",
        onclick: () => {
          const items = PHRASES.map((p) => ({ id: p.key, text: p.text, has_audio: !!versions[p.key], audio_v: versions[p.key] || 0 }));
          recordWords(items, async () => render(await api.get("/api/phrases").catch(() => versions)), {
            unit: "Phrase", show: (w) => w.text,
            audioUrl: (w) => (w.has_audio ? phraseUrl(w.id, w.audio_v, "/api/phrases") : null),
            putUrl: (w) => `/api/phrases/${w.id}/audio`,
          });
        },
      }));
  };
  api.get("/api/phrases").then(render).catch(() => render({}));
  return card;
}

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
      el("button", { type: "button", className: "btn btn-go", textContent: "J'ai noté mon code", onclick: () => { release(); overlay.remove(); onDone && onDone(); } }))));
  document.body.append(overlay);
  const release = trapFocus(overlay, copy);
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
      if (!(await askConfirm("Supprimer définitivement ton compte, tes enfants, tes mots, tes enregistrements et tous les résultats ?", { ok: "Supprimer mon compte", danger: true }))) return;
      await api.del("/api/account", { password: pw });
      location.hash = "";
      location.reload();
    },
  });
  $("account-body").replaceChildren(
    el("div", { className: "card" },
      el("h2", { textContent: "Mon compte" }),
      el("p", {}, "Connecté avec ", el("strong", { textContent: me.email }), "."),
      el("p", { className: "hint", textContent: {
        absent: "Superadmin : la variable SUPERADMIN_EMAIL n'est pas lue par l'app (absente ou vide dans Cloudflare).",
        autre: "Superadmin : SUPERADMIN_EMAIL est bien lue, mais elle contient un autre e-mail que celui de ce compte.",
        toi: "🛡 Superadmin : c'est toi. L'onglet Admin est dans le QG.",
      }[me.admin_check] || "" })),
    el("div", { className: "card" },
      el("h2", { textContent: "🔑 Code de secours" }),
      el("p", { className: "hint", textContent: me.has_recovery
        ? "Tu as un code de secours. Si tu l'as perdu, crée-en un nouveau : l'ancien ne marchera plus."
        : "Tu n'as pas encore de code de secours. Sans lui, un mot de passe oublié ne peut pas être retrouvé." }),
      recovery),
    phrasesCard(),
    passkeyCard(),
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

/** Passkeys : se connecter avec l'empreinte, le visage ou le code de l'appareil, sans mot de passe. */
function passkeyCard() {
  const card = el("div", { className: "card" }, el("h2", { textContent: "🔑 Passkeys" }), el("p", { className: "empty", textContent: "Chargement…" }));
  const draw = async () => {
    let keys = [];
    try { keys = await api.get("/api/account/passkeys"); } catch (_) { /* liste vide */ }
    const fmt = (t) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
    const name = el("input", { type: "text", maxlength: "40", placeholder: "Nom (ex. iPhone, ordinateur du cabinet)", "aria-label": "Nom de la passkey" });
    const add = el("form", { className: "add-row", autocomplete: "off" }, name,
      el("button", { type: "submit", className: "btn btn-small btn-go", textContent: "Ajouter sur cet appareil" }));
    add.addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await addPasskey(name.value); toast("Passkey ajoutée 🔑", "good"); draw(); } catch (err) { toast(err.message, "bad"); }
    });
    card.replaceChildren(
      el("h2", { textContent: "🔑 Passkeys" }),
      el("p", { className: "hint", textContent: "Une passkey permet de te connecter avec l'empreinte, le visage ou le code de ton appareil, sans taper de mot de passe. Personne ne peut la deviner ni te la voler par un faux site." }),
      keys.length ? el("ul", { className: "rows" }, ...keys.map((k) => el("li", { className: "row" },
        el("strong", { className: "row-title", textContent: k.name }),
        el("span", { className: "row-meta", textContent: `ajoutée le ${fmt(k.created_at)}` + (k.last_used_at ? ` · utilisée le ${fmt(k.last_used_at)}` : "") }),
        el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: "Retirer", onclick: async () => {
          if (!(await askConfirm(`Retirer la passkey « ${k.name} » ? Elle ne permettra plus de se connecter.`, { ok: "Retirer", danger: true }))) return;
          try { await api.del(`/api/account/passkeys/${encodeURIComponent(k.id)}`); draw(); } catch (err) { toast(err.message, "bad"); }
        } })))) : null,
      passkeySupported() ? add : el("p", { className: "hint", textContent: "Ce navigateur ne gère pas les passkeys." }),
    );
  };
  draw();
  return card;
}
