/* Mon compte : code de secours, mot de passe, export des données, suppression du compte. */
import { api } from "./api.js";
import { $, el, megas, show, spaceBar, toast, trapFocus, askConfirm } from "./util.js";
import { passkeySupported, addPasskey } from "./passkey.js";
import { PHRASES, phraseUrl, phraseKey } from "./say.js";
import { t, tn, locale, getLang, setLang, saveDeviceLang, LANGS } from "./i18n.js";
import { recordWords } from "./recordall.js";
import { clearDrafts } from "./dashboard/draft-store.js";
import { zip } from "./zip.js";

/** La place que prennent les enregistrements du guide, avec un avertissement avant que ce soit plein. */
function spaceCard() {
  const card = el("div", { className: "card", id: "space-card" }, el("h2", { textContent: t("📦 Place de mes enregistrements") }), el("p", { className: "empty", textContent: t("Chargement…") }));
  api.get("/api/account/space").then(({ recordings, used, max }) => {
    const text = t("{used} utilisés sur {max}", { used: megas(used), max: megas(max) });
    card.replaceChildren(card.firstChild,
      el("p", { className: "row-meta", textContent: text + " · " + tn(recordings, "{n} enregistrement", "{n} enregistrements") }),
      spaceBar(used, max, text),
      ...(used > max * 0.8 ? [el("p", { className: "row-meta warn", textContent: t("⚠️ Il reste peu de place. Dans l'onglet Mots, supprime les mots enregistrés qui ne servent plus.") })] : []));
  }).catch((err) => { card.lastChild.textContent = err.message; });
  return card;
}

/** Ma voix pour les consignes : les phrases fixes lues à l'enfant, enregistrées par le guide. */
function phrasesCard() {
  const card = el("div", { className: "card", id: "phrases-card" }, el("h2", { textContent: t("🎙 Ma voix pour les consignes") }), el("p", { className: "empty", textContent: t("Chargement…") }));
  const render = (versions) => {
    const n = PHRASES.filter((p) => versions[phraseKey(p.key)]).length;
    card.replaceChildren(
      el("h2", { textContent: t("🎙 Ma voix pour les consignes") }),
      el("p", { className: "hint", textContent: t("Les consignes et les encouragements sont lus à l'enfant si « Lire les consignes » est activé. Sur iPhone en mode silencieux, la voix de l'appareil est coupée : enregistre ces phrases avec ta voix, elles seront entendues même en silencieux, et l'enfant reconnaîtra ta voix.") }),
      el("p", { className: "row-meta", id: "phrases-count", textContent: tn(n, "{n} phrase enregistrée sur {total}", "{n} phrases enregistrées sur {total}", { total: PHRASES.length }) }),
      el("button", {
        type: "button", className: "btn btn-secondary", textContent: n ? t("🎙 Réécouter ou refaire") : t("🎙 Enregistrer les consignes"),
        onclick: () => {
          // Les consignes s'enregistrent dans la langue de l'interface (une voix par langue).
          const items = PHRASES.map((p) => ({ id: phraseKey(p.key), text: t(p.text), has_audio: !!versions[phraseKey(p.key)], audio_v: versions[phraseKey(p.key)] || 0 }));
          recordWords(items, async () => { $("space-card")?.replaceWith(spaceCard()); render(await api.get("/api/phrases").catch(() => versions)); }, {
            unit: t("Phrase"), show: (w) => w.text, lang: getLang(),
            audioUrl: (w) => (w.has_audio ? phraseUrl(w.id, w.audio_v, "/api/phrases") : null),
            voiceUrl: (w) => `/api/phrases/${w.id}/audio`,
          });
        },
      }));
  };
  api.get("/api/phrases").then(render).catch(() => render({}));
  return card;
}

/** Sous les onglets : créer un code de secours, ou confirmer qu'il est noté (la page a pu se fermer avant). */
export function renderRecoveryNudge(me) {
  const box = $("recovery-nudge");
  const visible = !me.has_recovery || !me.recovery_noted;
  box.classList.toggle("hidden", !visible);
  if (!visible) return box.replaceChildren();
  if (!me.has_recovery) {
    return box.replaceChildren(el("span", { textContent: t("🔑 Pense à créer ton code de secours, pour ne pas perdre ton compte si tu oublies ton mot de passe.") }),
      el("a", { href: "#/account", textContent: t("Le créer") }));
  }
  box.replaceChildren(
    el("span", { textContent: t("🔑 As-tu noté ton code de secours ? Sans lui, un mot de passe oublié ne peut pas être retrouvé.") }),
    el("button", { type: "button", className: "btn btn-small btn-go", textContent: t("Oui, c'est noté"), onclick: () => { noteRecovery(me); document.querySelector(".tab.active, .tab")?.focus(); } }),
    el("a", { href: "#/account", textContent: t("Non, en créer un autre") }));
}
async function noteRecovery(me) {
  me.recovery_noted = true;
  renderRecoveryNudge(me);
  // Sans réseau, le rappel revient à la prochaine ouverture.
  await api.post("/api/account/recovery/noted").catch(() => {});
}

/** Affiche un code de secours une seule fois, avec un bouton pour le copier. me : le compte à qui il sert (absent pour l'admin). */
export function showRecoveryCode(code, me, onDone) {
  if (me) {
    Object.assign(me, { has_recovery: true, recovery_noted: false });
    renderRecoveryNudge(me);
  }
  const overlay = el("div", { className: "overlay", role: "dialog", "aria-modal": "true", "aria-label": t("Code de secours") });
  const copy = el("button", {
    type: "button", className: "btn btn-secondary", textContent: t("📋 Copier"),
    onclick: async () => {
      try { await navigator.clipboard.writeText(code); copy.textContent = t("✅ Copié"); } catch (_) { toast(t("Copie impossible : recopie-le à la main."), "bad"); }
    },
  });
  overlay.append(el("div", { className: "card record-box" },
    el("h2", { textContent: t("🔑 Ton code de secours") }),
    el("p", { textContent: t("Il te permettra de choisir un nouveau mot de passe si tu l'oublies. Note-le ou range-le dans ton gestionnaire de mots de passe : il ne sera plus affiché.") }),
    el("p", { className: "recovery-code", textContent: code }),
    el("div", { className: "record-nav" },
      copy,
      el("button", { type: "button", className: "btn btn-go", textContent: t("J'ai noté mon code"), onclick: () => { release(); overlay.remove(); if (me) noteRecovery(me); onDone && onDone(); } }))));
  document.body.append(overlay);
  const release = trapFocus(overlay, copy);
}

function passwordForm({ id, button, danger, extra = [], onSubmit }) {
  const pwd = el("input", { id: id + "-pwd", type: "password", required: true, autocomplete: "current-password" });
  const err = el("p", { className: "form-error", "aria-live": "polite" });
  const btn = el("button", { type: "submit", className: "btn " + (danger ? "btn-del" : "btn-secondary"), textContent: button });
  const form = el("form", { className: "account-form", autocomplete: "off" },
    el("label", { className: "field" }, t("Mot de passe actuel"), pwd), ...extra, err, btn);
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
    id: "acc-rec", button: me.has_recovery ? t("Créer un nouveau code") : t("Créer mon code de secours"),
    onSubmit: async (password) => {
      const r = await api.post("/api/account/recovery", { password });
      showRecoveryCode(r.recovery_code, me, () => renderAccount(me));
    },
  });
  const newPwd = el("input", { type: "password", required: true, minLength: 8, autocomplete: "new-password" });
  const password = passwordForm({
    id: "acc-pwd", button: t("Changer le mot de passe"),
    extra: [el("label", { className: "field" }, t("Nouveau mot de passe (8 caractères minimum)"), newPwd)],
    onSubmit: async (pw) => {
      const r = await api.post("/api/account/password", { password: pw, new_password: newPwd.value });
      newPwd.value = "";
      toast(t("Mot de passe changé"), "good");
      me.has_recovery = true;
      renderAccount(me); // les passkeys et les assistants IA viennent d'être retirés : les listes se remettent à jour
      showRecoveryCode(r.recovery_code, me);
    },
  });
  const del = passwordForm({
    id: "acc-del", button: t("🗑 Supprimer mon compte"), danger: true,
    onSubmit: async (pw) => {
      if (!(await askConfirm(t("Supprimer définitivement ton compte, tes enfants, tes mots, tes enregistrements et tous les résultats ?"), { ok: t("Supprimer mon compte"), danger: true }))) return;
      await api.del("/api/account", { password: pw });
      clearDrafts();
      location.hash = "";
      location.reload();
    },
  });
  $("account-body").replaceChildren(
    el("div", { className: "card" },
      el("h2", { textContent: t("Mon compte") }),
      el("p", {}, t("Connecté avec "), el("strong", { textContent: me.email }), "."),
      el("p", { className: "hint", textContent: {
        absent: "Superadmin : la variable SUPERADMIN_EMAIL n'est pas lue par l'app (absente ou vide dans Cloudflare).",
        autre: "Superadmin : SUPERADMIN_EMAIL est bien lue, mais elle contient un autre e-mail que celui de ce compte.",
        toi: "🛡 Superadmin : c'est toi. L'onglet Admin est dans le QG.",
      }[me.admin_check] || "" })),
    el("div", { className: "card" },
      el("h2", { textContent: t("🔑 Code de secours") }),
      el("p", { className: "hint", textContent: me.has_recovery
        ? t("Tu as un code de secours. Si tu l'as perdu, crée-en un nouveau : l'ancien ne marchera plus.")
        : t("Tu n'as pas encore de code de secours. Sans lui, un mot de passe oublié ne peut pas être retrouvé.") }),
      recovery),
    langCard(),
    phrasesCard(),
    spaceCard(),
    passkeyCard(),
    assistantCard(),
    el("div", { className: "card" }, el("h2", { textContent: t("Mot de passe") }),
      el("p", { className: "hint", textContent: t("Changer le mot de passe déconnecte tes autres appareils. Tes passkeys et les accès des assistants IA sont retirés, et tu reçois un nouveau code de secours.") }), password),
    el("div", { className: "card" },
      el("h2", { textContent: t("Mes données") }),
      el("p", { className: "hint", textContent: t("Télécharge tout ce que Cartable Malin garde pour toi : enfants, mots, missions, résultats, révisions et Récré (fichier JSON). Tes enregistrements de voix sont dans un deuxième fichier (ZIP).") }),
      el("div", { className: "record-nav" },
        el("a", { className: "btn btn-secondary", href: "/api/account/export", download: "", textContent: t("⬇ Télécharger mes données") }),
        el("button", { type: "button", className: "btn btn-secondary", id: "voices-zip", textContent: t("🎙 Télécharger mes voix"), onclick: downloadVoices }),
        el("a", { className: "btn btn-ghost", href: "/docs/", target: "_blank", rel: "noopener", textContent: t("📘 Documentation") }),
        el("a", { className: "btn btn-ghost", href: "/confidentialite.html", target: "_blank", rel: "noopener", textContent: t("🔒 Confidentialité") }))),
    el("div", { className: "card danger-zone" },
      el("h2", { textContent: t("Supprimer mon compte") }),
      el("p", { className: "hint", textContent: t("Tout est effacé tout de suite, sans retour possible. Les codes des enfants ne marcheront plus.") }),
      del),
  );
}

/** Tous les enregistrements du guide dans un fichier ZIP, préparé dans le navigateur (un par un, pour ménager le serveur). */
async function downloadVoices(e) {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const voices = await api.get("/api/account/voices");
    if (!voices.length) { toast(t("Tu n'as pas encore enregistré de voix.")); return; }
    const files = [];
    for (const v of voices) {
      btn.textContent = t("Préparation… {n}/{total}", { n: files.length + 1, total: voices.length });
      const res = await fetch(v.url);
      if (!res.ok) throw new Error(t("Le téléchargement s'est arrêté. Réessaie."));
      files.push({ name: v.file, data: new Uint8Array(await res.arrayBuffer()) });
    }
    const url = URL.createObjectURL(zip(files));
    const a = el("a", { href: url, download: `cartable-malin-voix-${new Date().toISOString().slice(0, 10)}.zip` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    if (err.status !== 401) toast(err instanceof TypeError ? t("Pas de connexion internet") : err.message, "bad");
  } finally {
    btn.disabled = false;
    btn.textContent = t("🎙 Télécharger mes voix");
  }
}

/** Langue de l'interface sur cet appareil (celle des enfants se règle sur leur fiche). */
function langCard() {
  const select = el("select", { id: "lang-select", "aria-label": t("Langue de l'interface") },
    ...Object.entries(LANGS).map(([v, label]) => el("option", { value: v, textContent: label, selected: v === getLang() })));
  select.addEventListener("change", () => {
    saveDeviceLang(select.value);
    setLang(select.value);
    location.reload(); // tous les écrans sont redessinés dans la nouvelle langue
  });
  return el("div", { className: "card" },
    el("h2", { textContent: t("🌍 Langue") }),
    el("p", { className: "hint", textContent: t("La langue de l'app sur cet appareil. Chaque enfant a aussi sa langue, à choisir sur sa fiche.") }),
    el("label", { className: "field" }, t("Langue de l'interface"), select));
}

/** Passkeys : se connecter avec l'empreinte, le visage ou le code de l'appareil, sans mot de passe. */
function passkeyCard() {
  const card = el("div", { className: "card" }, el("h2", { textContent: t("🔑 Passkeys") }), el("p", { className: "empty", textContent: t("Chargement…") }));
  const draw = async () => {
    let keys = [];
    try { keys = await api.get("/api/account/passkeys"); } catch (_) { /* liste vide */ }
    const fmt = (d) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
    const name = el("input", { type: "text", maxlength: "40", placeholder: t("Nom (ex. iPhone, ordinateur du cabinet)"), "aria-label": t("Nom de la passkey") });
    const pwd = el("input", { type: "password", required: true, autocomplete: "current-password", placeholder: t("Mot de passe actuel"), "aria-label": t("Mot de passe actuel") });
    const add = el("form", { className: "add-row", autocomplete: "off" }, name, pwd,
      el("button", { type: "submit", className: "btn btn-small btn-go", textContent: t("Ajouter sur cet appareil") }));
    add.addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await addPasskey(name.value, pwd.value); toast(t("Passkey ajoutée 🔑"), "good"); draw(); } catch (err) { toast(err.message, "bad"); }
    });
    card.replaceChildren(
      el("h2", { textContent: t("🔑 Passkeys") }),
      el("p", { className: "hint", textContent: t("Une passkey permet de te connecter avec l'empreinte, le visage ou le code de ton appareil, sans taper de mot de passe. Personne ne peut la deviner ni te la voler par un faux site.") }),
      keys.length ? el("ul", { className: "rows" }, ...keys.map((k) => el("li", { className: "row" },
        el("strong", { className: "row-title", textContent: k.name }),
        el("span", { className: "row-meta", textContent: t("ajoutée le {date}", { date: fmt(k.created_at) }) + (k.last_used_at ? " · " + t("utilisée le {date}", { date: fmt(k.last_used_at) }) : "") }),
        el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Retirer"), onclick: async () => {
          if (!(await askConfirm(t("Retirer la passkey « {name} » ? Elle ne permettra plus de se connecter.", { name: k.name }), { ok: t("Retirer"), danger: true }))) return;
          try { await api.del(`/api/account/passkeys/${encodeURIComponent(k.id)}`); draw(); } catch (err) { toast(err.message, "bad"); }
        } })))) : "",
      passkeySupported() ? add : el("p", { className: "hint", textContent: t("Ce navigateur ne gère pas les passkeys.") }),
    );
  };
  draw();
  return card;
}

/** Accès pour un assistant IA (serveur MCP) : un jeton par assistant, montré une seule fois, retiré d'un clic. */
function assistantCard() {
  const card = el("div", { className: "card", id: "assistant-card" }, el("h2", { textContent: t("🤖 Assistant IA") }), el("p", { className: "empty", textContent: t("Chargement…") }));
  const url = location.origin + "/api/mcp";
  const draw = async () => {
    let tokens = [];
    try { tokens = await api.get("/api/account/tokens"); } catch (_) { /* liste vide */ }
    const fmt = (d) => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
    const name = el("input", { type: "text", maxlength: "40", placeholder: t("Nom (ex. Claude sur l'ordinateur)"), "aria-label": t("Nom de l'accès") });
    const pwd = el("input", { type: "password", required: true, autocomplete: "current-password", placeholder: t("Mot de passe actuel"), "aria-label": t("Mot de passe actuel") });
    const add = el("form", { className: "add-row", autocomplete: "off" }, name, pwd,
      el("button", { type: "submit", className: "btn btn-small btn-go", textContent: t("Créer un accès") }));
    add.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const r = await api.post("/api/account/tokens", { name: name.value, password: pwd.value });
        showToken(r.token, url, draw);
      } catch (err) { toast(err.message, "bad"); }
    });
    card.replaceChildren(
      el("h2", { textContent: t("🤖 Assistant IA") }),
      el("p", { className: "hint", textContent: t("Un assistant IA (Claude ou un autre client MCP) peut préparer les missions, gérer les mots et les enfants, et te résumer les progrès. Il n'a pas accès à ton mot de passe, à tes passkeys ni aux voix enregistrées.") }),
      el("p", { className: "hint" }, t("Adresse du serveur MCP : "), el("code", { textContent: url })),
      el("p", { className: "hint", textContent: t("Dans claude.ai, ajoute un connecteur personnalisé avec cette adresse, puis connecte-toi : l'app te demandera d'autoriser l'accès. Pour Claude Code ou un autre client, crée un accès ci-dessous.") }),
      tokens.length ? el("ul", { className: "rows" }, ...tokens.map((k) => el("li", { className: "row" },
        el("strong", { className: "row-title", textContent: k.name }),
        el("span", { className: "row-meta", textContent: (k.kind === "oauth" ? t("autorisé le {date}", { date: fmt(k.created_at) }) : t("créé le {date}", { date: fmt(k.created_at) })) + (k.last_used_at ? " · " + t("utilisé le {date}", { date: fmt(k.last_used_at) }) : "") }),
        el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Retirer"), onclick: async () => {
          if (!(await askConfirm(t("Retirer l'accès « {name} » ? L'assistant ne pourra plus rien faire sur ton compte.", { name: k.name }), { ok: t("Retirer"), danger: true }))) return;
          try { await api.del(`/api/account/tokens/${encodeURIComponent(k.id)}`); draw(); } catch (err) { toast(err.message, "bad"); }
        } })))) : "",
      add,
    );
  };
  draw();
  return card;
}

/** Le jeton d'un nouvel accès, montré une seule fois, avec de quoi le brancher dans Claude Code. */
function showToken(token, url, onDone) {
  const overlay = el("div", { className: "overlay", role: "dialog", "aria-modal": "true", "aria-label": t("Nouvel accès pour un assistant IA") });
  const command = `claude mcp add --transport http cartable-malin ${url} --header "Authorization: Bearer ${token}"`;
  const copyBtn = (text, label) => {
    const b = el("button", { type: "button", className: "btn btn-secondary", textContent: label, onclick: async () => {
      try { await navigator.clipboard.writeText(text); b.textContent = t("✅ Copié"); } catch (_) { toast(t("Copie impossible : recopie-le à la main."), "bad"); }
    } });
    return b;
  };
  const first = copyBtn(token, t("📋 Copier le jeton"));
  overlay.append(el("div", { className: "card record-box" },
    el("h2", { textContent: t("🤖 Ton jeton d'accès") }),
    el("p", { textContent: t("Colle-le dans ton assistant. Il ne sera plus affiché : garde-le comme un mot de passe.") }),
    el("p", { className: "recovery-code token-code", textContent: token }),
    el("p", { className: "hint", textContent: t("Avec Claude Code, cette commande branche le serveur :") }),
    el("pre", { className: "token-command" }, el("code", { textContent: command })),
    el("div", { className: "record-nav" },
      first,
      copyBtn(command, t("📋 Copier la commande")),
      el("button", { type: "button", className: "btn btn-go", textContent: t("C'est noté"), onclick: () => { release(); overlay.remove(); onDone && onDone(); } }))));
  document.body.append(overlay);
  const release = trapFocus(overlay, first);
}

/** Page /oauth/authorize : un assistant IA demande à gérer le compte. Le guide accepte ou refuse, puis repart vers l'assistant. */
export async function showAuthorize(me) {
  const box = $("oauth-body");
  show("screen-oauth");
  box.replaceChildren(el("p", { className: "empty", textContent: t("Chargement…") }));
  const params = Object.fromEntries(new URLSearchParams(location.search));
  let info;
  try {
    info = await api.get("/api/oauth/authorize" + location.search);
  } catch (err) {
    if (err.status === 401) return;
    box.replaceChildren(el("p", { className: "form-error", textContent: err.message }),
      el("a", { className: "btn btn-secondary", href: "/", textContent: t("Retour à l'app") }));
    return;
  }
  const pwd = el("input", { type: "password", required: true, autocomplete: "current-password" });
  const ok = el("button", { type: "submit", className: "btn btn-big btn-go", textContent: t("Autoriser") });
  const no = el("button", { type: "button", className: "btn btn-ghost", textContent: t("Refuser") });
  // Accepter demande le mot de passe (une session restée ouverte ne suffit pas) ; refuser, non.
  const answer = async (approve) => {
    ok.disabled = no.disabled = true;
    try {
      const r = await api.post("/api/oauth/authorize", { ...params, approve, ...(approve ? { password: pwd.value } : {}) });
      location.href = r.redirect;
    } catch (err) {
      toast(err.message, "bad");
      ok.disabled = no.disabled = false;
    }
  };
  no.onclick = () => answer(false);
  const form = el("form", { autocomplete: "off" },
    el("label", { className: "field" }, t("Mot de passe actuel"), pwd), ok, no);
  form.addEventListener("submit", (e) => { e.preventDefault(); answer(true); });
  // Le nom est choisi par celui qui demande, il ne prouve rien. L'adresse de retour, elle, est vérifiée : elle est mise en avant.
  box.replaceChildren(
    el("p", {}, t("Un assistant IA demande à gérer ton compte "), el("strong", { textContent: info.email }), "."),
    el("p", {}, t("Après ta réponse, tu repars vers "), el("strong", { className: "oauth-host", textContent: info.redirect_host }),
      info.redirect_local ? t(", une application sur cet appareil.") : "."),
    el("p", {}, t("Il dit s'appeler « {name} ». Ce nom n'est pas vérifié.", { name: info.client_name })),
    el("p", { className: "form-error", textContent: t("Si tu n'as pas lancé cette connexion toi-même depuis ton assistant, refuse.") }),
    el("p", { className: "hint", textContent: t("Il pourra préparer les missions, gérer les mots et les enfants, et lire leurs stats. Il n'aura pas accès à ton mot de passe, à tes passkeys ni aux voix enregistrées. Tu pourras retirer cet accès dans Mon compte.") }),
    form);
  pwd.focus();
}
