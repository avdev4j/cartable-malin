/* Point d'entrée : connexion et navigation.
   Guide (QG) : #/sessions, #/words, #/tags, #/children, #/child/:id, #/play/:id
   Enfant : #/enfant (code), #/enfant/CODE (lien direct), #/kid (ses sessions), #/kid/play/:id,
            #/kid/recre (La Récré, jeux en accès libre), #/kid/recre/:app (une appli) */
import { api } from "./api.js";
import { speech } from "./audio.js";
import { $, el, show, keepFocus, askConfirm, labelEmojiButtons, toast, applyChildSettings, stickerFor, KINDS, displayText, PICTURES, PICTURE_LETTERS, PICTURE_COUNT } from "./util.js";
import { initDashboard, showDashboard } from "./dashboard.js";
import { showChildStats } from "./dashboard/stats.js";
import { initGame, startPlay } from "./game.js";
import { renderAccount, renderRecoveryNudge, showRecoveryCode, showAuthorize } from "./account.js";
import { clearDrafts, setDraftOwner } from "./dashboard/draft-store.js";
import { passkeySupported, loginWithPasskey } from "./passkey.js";
import { renderAdmin, renderAdminGuide } from "./admin.js";
import { byUrgency, kidDueText } from "./due.js";
import { renderNews, markNewsLink } from "./changelog.js";
import { initSayButtons, sayButton, setPhrases } from "./say.js";
import { t, tn, setLang, deviceLang, saveDeviceLang, getLang } from "./i18n.js";
import { showRecre, openApp, closeApp } from "./recre.js";
import { kidGet, kidSend, setChild, refresh as refreshOffline, noteProgress, pending, flush, clearOffline, dropCopy, copyOwner, isOffline, onOfflineChange } from "./offline.js";

let me = null;
let kid = null;

let routes = 0;
async function route() {
  // Adresse changée pendant un chargement : la réponse en retard ne remplace pas l'écran suivant.
  const n = ++routes;
  const late = () => n !== routes;
  const hash = location.hash.replace(/^#\/?/, "");
  const [page, id, sub] = hash.split("/");
  if (page === "enfant" || page === "kid") return kidRoute(page, id, sub, late);
  applyChildSettings(null); // après l'espace d'un enfant, le QG reprend sa police
  if (!me) {
    try {
      me = await api.get("/api/me");
      await keepVoicesOf(me.owner);
      showMe();
      setDraftOwner(me.owner);
      renderRecoveryNudge(me);
      speech.probeServer();
    } catch (_) {
      if (!late()) show("screen-login");
      return;
    }
    if (late()) return;
  }
  // Compte créé par l'administrateur : le guide choisit son mot de passe avant tout le reste.
  if (me.must_reset) return showFirstPassword();
  // Un assistant IA demande l'accès (OAuth) : le guide, connecté, accepte ou refuse.
  if (location.pathname === "/oauth/authorize") return showAuthorize(me);
  if (page === "child" && id) return showChildStats(id);
  if ((page === "daily" || page === "daily-mult") && id) {
    // Mission du jour d'un enfant (mots ou calculs), jouée depuis l'espace du guide.
    try {
      const data = await api.get(`/api/children/${id}/${page}`);
      if (late()) return;
      if (!data.lists.length) { toast(t("Rien à revoir aujourd'hui 🎉"), "good"); location.hash = "#/child/" + id; return; }
      return startPlay(data, {
        apiBase: `/api/children/${id}`,
        loadStep: (n) => api.get(`/api/children/${id}/${page}?step=${n}`),
        saveSettings: (settings) => api.patch(`/api/children/${id}`, { settings }),
        onExit: () => (location.hash = "#/child/" + id),
      });
    } catch (err) {
      if (late()) return;
      if (err.status !== 401) toast(err.message, "bad");
      location.hash = "#/child/" + id;
      return;
    }
  }
  if (page === "admin" && me.is_admin) {
    await showDashboard("admin");
    return id === "guide" && sub ? renderAdminGuide(sub) : renderAdmin();
  }
  if (page === "news") { await showDashboard("news"); return renderNews(); }
  if (page === "account") {
    // Toujours à jour ici (statut superadmin, code de secours), même si l'app est restée ouverte.
    try { me = await api.get("/api/me"); showMe(); } catch (_) { /* garde l'ancien */ }
    if (late()) return;
    await showDashboard("account");
    return renderAccount(me);
  }
  if (page === "play" && id) {
    try {
      const data = await api.get(`/api/sessions/${id}`);
      if (late()) return;
      return startPlay(data, {
        loadStep: (n) => api.get(`/api/sessions/${id}?step=${n}`),
        saveSettings: (settings) => (data.child ? api.patch(`/api/children/${data.child.id}`, { settings }) : Promise.resolve()),
        onExit: () => (location.hash = "#/sessions"),
      });
    } catch (err) {
      if (late()) return;
      if (err.status !== 401) toast(err.message, "bad");
      location.hash = "#/sessions";
      return;
    }
  }
  return showDashboard(["sessions", "words", "tags", "children"].includes(page) ? page : "sessions");
}

api.onUnauthorized = () => {
  if (/^#\/?(kid|enfant)/.test(location.hash)) {
    kid = null;
    dropCopy().then(clearSavedVoices); // accès retiré ou expiré : ses missions et les voix ne restent pas sur l'appareil
    return showKidLogin();
  }
  me = null;
  copyOwner().then((owner) => { if (!owner || owner !== voicesOwner()) clearSavedVoices(); }); // sauf si un enfant du même compte joue sur cet appareil
  show("screen-login");
};

/** En haut du QG : « Mon compte » sur téléphone, l'e-mail sur un grand écran. */
function showMe() {
  $("tab-admin").classList.toggle("hidden", !me.is_admin);
  markNewsLink();
  $("me-email").replaceChildren("⚙️ ", el("span", { className: "me-label", textContent: t("Mon compte") }), el("span", { className: "me-mail", textContent: me.email }));
  $("me-email").title = t("Mon compte ({email})", { email: me.email });
}

// --- Accès enfant ------------------------------------------------------------
async function kidRoute(page, id, sub, late) {
  if (page === "enfant") {
    if (id && sub) {
      // Lien direct donné par le guide (code de famille, puis code de l'enfant) : connexion automatique.
      // L'appareil garde le code de famille : pour revenir, l'enfant n'a plus que son code à donner.
      saveFamily(id);
      try {
        kid = await api.post("/api/kid/login", { family: id, code: sub });
        if (late()) {
          // Resté dans l'espace enfant : l'écran affiché entre-temps (souvent celui du code) ne savait pas encore qui joue.
          if (/^#\/?(kid|enfant\/?$)/.test(location.hash)) route();
          return;
        }
        location.replace("#/kid");
      } catch (err) {
        if (err.status === 404) saveFamily("");
        if (!late()) showKidLogin(err.message);
      }
      return;
    }
    // Ancien lien, sans code de famille : il ne suffit plus pour entrer.
    if (id) return showKidLogin(t("Ce lien ne marche plus. Demande le nouveau lien à ton guide."));
    if (!kid) kid = await kidGet("/api/kid/me").catch(() => null);
    if (late()) return;
    if (kid) { location.replace("#/kid"); return; }
    return showKidLogin();
  }
  if (!kid) {
    try { kid = await kidGet("/api/kid/me"); } catch (err) {
      // Sans internet et sans missions gardées sur l'appareil : il faut une première connexion en ligne.
      if (err.status === 0 && !late()) showKidLogin(t("Pas d'internet. La première fois sur cet appareil, il faut internet."));
      return; // 401 -> écran du code
    }
  }
  await setChild(kid.id);
  await keepVoicesOf(kid.owner);
  if (late()) return;
  if (id === "recre") return sub ? openApp(kid, sub) : showRecre(kid);
  closeApp();
  if (id === "play" && sub) {
    try {
      const data = await kidGet(`/api/kid/sessions/${sub}`);
      if (late()) return;
      return startPlay(data, {
        apiBase: "/api/kid/sessions",
        loadStep: (n) => kidGet(`/api/kid/sessions/${sub}?step=${n}`),
        saveSettings: async (patch) => { kid.settings = await kidSend("PATCH", "/api/kid/settings", patch, { ...kid.settings, ...patch }); },
        // Résultats et ressenti : envoyés tout de suite, ou gardés sur l'appareil jusqu'au retour d'internet.
        send: (url, body) => kidSend("POST", url, body),
        onProgress: (p) => noteProgress(sub, p),
        onExit: () => (location.hash = "#/kid"),
      });
    } catch (err) {
      if (late()) return;
      if (err.status !== 401) toast(err.message, "bad");
      location.hash = "#/kid";
      return;
    }
  }
  return showKidHome();
}

/** Code de famille gardé par l'appareil (donné une fois, par le lien du guide ou à la main). */
const FAMILY_KEY = "cm-family";
const cleanFamily = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
function savedFamily() {
  try { return cleanFamily(localStorage.getItem(FAMILY_KEY)); } catch (_) { return kidFamily; }
}
let kidFamily = "";
function saveFamily(v) {
  kidFamily = cleanFamily(v);
  try { if (kidFamily) localStorage.setItem(FAMILY_KEY, kidFamily); else localStorage.removeItem(FAMILY_KEY); } catch (_) { /* gardé le temps de la visite */ }
}

/** Connexion avec le code de l'enfant, dans la famille gardée par l'appareil. Famille inconnue : on la redemande. */
async function kidLogin(code) {
  try {
    return await api.post("/api/kid/login", { family: savedFamily() || kidFamily, code });
  } catch (err) {
    if (err.status === 404) { saveFamily(""); showKidLogin(err.message); }
    throw err;
  }
}

function showKidLogin(error = "") {
  const family = savedFamily() || kidFamily;
  $("kid-family-form").classList.toggle("hidden", !!family);
  $("kid-code-step").classList.toggle("hidden", !family);
  $("kid-login-sub").textContent = family ? t("Touche tes 5 images, dans l'ordre.") : t("Demande à ton guide le code de la famille.");
  $("kid-family-error").textContent = family ? "" : error;
  $("kid-error").textContent = error;
  $("kid-pics-error").textContent = error;
  kidPics = [];
  renderKidPics();
  show("screen-kid-login");
}
$("kid-family-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const family = cleanFamily($("kid-family").value);
  if (family.length !== 10) { $("kid-family-error").textContent = t("Le code de la famille fait 10 lettres ou chiffres."); return; }
  saveFamily(family);
  $("kid-family").value = "";
  showKidLogin();
});
$("kid-family-change").addEventListener("click", () => { saveFamily(""); showKidLogin(); });

// Code en images : l'enfant touche 5 images dans l'ordre, sans rien avoir à lire ni recopier.
let kidPics = [];
function renderKidPics() {
  $("kid-pics-chosen").replaceChildren(...Array.from({ length: PICTURE_COUNT }, (_, i) => {
    const p = kidPics[i] != null ? PICTURES[kidPics[i]] : null;
    return el("span", { className: p ? "on" : "", textContent: p ? p[0] : "", role: "img", "aria-label": p ? t(p[1]) : t("case vide") });
  }));
  $("kid-pics").replaceChildren(...PICTURES.map(([emoji, name], i) => el("button", {
    type: "button", className: "kid-pic", textContent: emoji, "aria-label": t(name),
    onclick: () => pickKidPic(i),
  })));
}
async function pickKidPic(i) {
  if (kidPics.length >= PICTURE_COUNT) return;
  kidPics.push(i);
  speech.say(t(PICTURES[i][1]));
  $("kid-pics-error").textContent = "";
  keepFocus($("screen-kid-login"), renderKidPics);
  if (kidPics.length < PICTURE_COUNT) return;
  const tried = kidPics;
  const code = "IMG" + kidPics.map((k) => PICTURE_LETTERS[k]).join("");
  try {
    kid = await kidLogin(code);
    location.hash = "#/kid";
  } catch (err) {
    if (err.status === 404) return;
    $("kid-pics-error").textContent = err.status === 401 ? t("Ce ne sont pas les bonnes images. Essaie encore !") : err.message;
    // L'enfant a peut-être déjà recommencé : on n'efface que les images de cet essai.
    setTimeout(() => { if (kidPics !== tried) return; kidPics = []; keepFocus($("screen-kid-login"), renderKidPics); }, 900);
  }
}
$("kid-pics-back").addEventListener("click", () => { kidPics.pop(); renderKidPics(); });

async function showKidHome() {
  applyChildSettings(kid.settings);
  $("kid-avatar").textContent = kid.avatar;
  $("kid-title").textContent = t("Salut {name} !", { name: kid.name });
  const ul = $("kid-sessions");
  ul.replaceChildren(el("li", { className: "empty", textContent: t("Chargement…") }));
  show("screen-kid");
  renderAlbum();
  let sessions;
  try { sessions = await kidGet("/api/kid/sessions"); } catch (err) {
    if (err.status === 0) ul.replaceChildren(el("li", { className: "card empty", textContent: t("Pas d'internet, et aucune mission n'est encore gardée sur cet appareil. Reviens quand internet marche.") }));
    return;
  }
  // Avec internet : l'appareil garde une copie des missions pour pouvoir jouer sans réseau.
  if (!isOffline()) refreshOffline(sessions);
  if (!sessions.length) {
    ul.replaceChildren(el("li", { className: "card empty", textContent: t("Pas encore de mission. Demande à ton guide de t'en préparer une ! 🙂") }));
    return;
  }
  // Moins de choix à l'écran : les missions du jour et celles à jouer ; les missions déjà faites sont repliées.
  const card = (s) => {
    const n = s.word_count;
    const done = s.plays > 0;
    const name = s.daily ? t(s.name) : s.name;
    const due = kidDueText(s);
    const meta = (s.daily
      ? s.kind === "mult" ? tn(n, "{n} calcul à revoir aujourd'hui", "{n} calculs à revoir aujourd'hui") : tn(n, "{n} mot à revoir aujourd'hui", "{n} mots à revoir aujourd'hui")
      : (s.kind === "mult" || s.kind === "calc" ? tn(n, "{n} calcul", "{n} calculs") : s.kind === "read" ? t("Un texte à lire") : s.kind === "order" || s.kind === "homophones" ? tn(n, "{n} phrase", "{n} phrases") : tn(n, "{n} mot", "{n} mots")) + (s.plays ? " · " + tn(s.plays, "déjà jouée {n} fois", "déjà jouée {n} fois") : ""))
      + (s.path ? " · " + t("étape {step} sur {total}", s.path) : "");
    return el("li", { className: "card kid-session" + (done ? " done" : "") + (s.daily ? " daily" : "") },
      el("div", { className: "kid-session-info" },
        el("span", { className: "kid-session-name", textContent: (s.daily ? "🌟 " : (KINDS[s.kind] || KINDS.spell).icon + " ") + name }),
        due ? el("span", { className: "kid-due", textContent: "📅 " + due }) : null,
        el("span", { className: "kid-session-meta", textContent: meta }),
        s.path ? pathDots(s.path) : null),
      el("div", { className: "kid-session-btns" },
        sayButton(`${name}. ${due ? due + ". " : ""}${meta.replace(/·/g, ".")}`, t("Écouter le nom de la mission")),
        el("button", {
          type: "button", className: "btn btn-go btn-play", textContent: "▶", "aria-label": t("Jouer {name}", { name }),
          onclick: () => (location.hash = "#/kid/play/" + s.id),
        })));
  };
  const todo = byUrgency(sessions.filter((s) => s.daily || !s.plays));
  const done = sessions.filter((s) => !s.daily && s.plays);
  const doneBox = done.length ? el("li", { className: "kid-done" },
    el("details", {},
      el("summary", { className: "btn btn-big btn-ghost", textContent: t("✅ Missions déjà faites ({n})", { n: done.length }) }),
      el("ul", { className: "kid-sessions" }, ...done.map(card)))) : null;
  // La première mission à faire est mise en avant : l'enfant sait par où commencer.
  const cards = todo.map(card);
  if (cards.length) {
    cards[0].classList.add("next");
    cards[0].querySelector(".kid-session-info").prepend(el("span", { className: "kid-next-label", textContent: t("👉 Commence par celle-ci") }));
  }
  ul.replaceChildren(
    ...(cards.length ? cards : [el("li", { className: "card empty", textContent: t("Tu as fait toutes tes missions ! 🎉 Tu peux en refaire une ci-dessous.") })]),
    ...(doneBox ? [doneBox] : []));
}

/** Les étapes d'un parcours sur la carte : finies ✔, en cours mise en avant. */
function pathDots(path) {
  const icons = { spell: "🔤", missing: "🧩", choose: "👀", syllables: "🧱", write: "✍️" };
  return el("ol", { className: "path-dots small", "aria-hidden": "true" }, ...path.steps.map((k, i) => el("li", {
    className: "path-dot" + (i + 1 < path.step ? " done" : i + 1 === path.step ? " now" : ""),
    textContent: i + 1 < path.step ? "✔" : icons[k] || "🔤",
  })));
}

/** Album d'autocollants : un par jour joué. */
async function renderAlbum() {
  const box = $("kid-album");
  try { kid = { ...kid, ...(await kidGet("/api/kid/me")) }; } catch (_) { /* garde l'ancien */ }
  setPhrases(kid.phrases, "/api/kid/phrases");
  const st = kid.stickers || { days: 0 };
  box.classList.remove("hidden");
  box.replaceChildren(
    el("h2", { textContent: t("📒 Mon album") }),
    st.days
      ? el("p", { className: "hint", textContent: tn(st.days, "{n} autocollant : un pour chaque jour où tu as joué.", "{n} autocollants : un pour chaque jour où tu as joué.") + " " + (st.today ? t("Celui d'aujourd'hui est gagné ! 🎉") : t("Joue aujourd'hui pour gagner le suivant !")) })
      : el("p", { className: "hint", textContent: t("Chaque jour où tu joues, tu gagnes un autocollant. Joue une mission pour avoir le premier !") }),
    el("div", { className: "album-grid" },
      ...Array.from({ length: st.days }, (_, k) => el("span", { className: "sticker", textContent: stickerFor(k) })),
      st.today ? null : el("span", { className: "sticker next", textContent: "?" })),
  );
  // Les mots que l'enfant connaît maintenant : une preuve concrète de ses progrès.
  const known = kid.known || [];
  const kbox = $("kid-known");
  kbox.classList.toggle("hidden", !known.length);
  if (known.length) {
    const title = tn(known.length, "{n} mot que tu connais maintenant", "{n} mots que tu connais maintenant");
    kbox.replaceChildren(
      el("h2", { className: "say-row" }, el("span", { textContent: "💪 " + title }), sayButton(title)),
      el("p", { className: "hint", textContent: t("Tu les as bien écrits plusieurs fois, plusieurs jours de suite.") }),
      el("div", { className: "known-words" }, ...known.map((t) => el("span", { className: "known-word", textContent: displayText(t).join("") }))),
    );
  }
}

$("kid-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("kid-code").value.trim().toUpperCase();
  if (!code) return;
  $("kid-submit").disabled = true;
  $("kid-error").textContent = "";
  try {
    kid = await kidLogin(code);
    $("kid-code").value = "";
    location.hash = "#/kid";
  } catch (err) {
    if (err.status !== 404) $("kid-error").textContent = err.message;
  } finally {
    $("kid-submit").disabled = false;
  }
});
/** À la déconnexion, les voix gardées par le service worker sont effacées : sur un appareil partagé, rien ne reste pour le suivant. */
async function clearSavedVoices() {
  try {
    await caches.delete("cm-voices"); // le cache entier : une voix encore en route n'arrive pas dans le suivant
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith("/api/")) await cache.delete(req);
    }
  } catch (_) { /* pas de cache sur cet appareil */ }
}

/** Le compte des voix gardées. Sans stockage : inconnu, on efface par prudence. */
function voicesOwner() { try { return localStorage.getItem("cm-voices-of"); } catch (_) { return null; } }
/** Les voix gardées sont celles d'un seul compte : quand un autre arrive sur l'appareil, elles sont effacées. */
async function keepVoicesOf(owner) {
  if (!owner) return; // copie prise avant cette version
  if (voicesOwner() === owner) return;
  await clearSavedVoices();
  try { localStorage.setItem("cm-voices-of", owner); } catch (_) { /* pas de stockage */ }
}

/** Les missions en pause contiennent des réponses : elles partent aussi. */
function clearPauses() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("cm-pause-")) localStorage.removeItem(k); } catch (_) { /* pas de stockage */ }
}

/** Sans internet, l'enfant qui sort perd ses missions et ne peut pas revenir : le code se vérifie en ligne. */
const cannotLeave = () => askConfirm(t("Pas d'internet : tu ne peux pas sortir maintenant, car tu ne pourrais plus revenir. Attends qu'internet marche."), { ok: t("D'accord"), cancel: "" });

async function kidLeave() {
  if (navigator.onLine === false) return cannotLeave();
  if (!(await askConfirm(t("Sortir ? Il faudra retaper le code pour revenir."), { ok: t("Sortir"), cancel: t("Rester") }))) return;
  // Des parties jouées sans internet attendent encore : sortir les effacerait.
  await flush();
  const waiting = await pending();
  if (waiting && isOffline()) return cannotLeave();
  if (waiting && !(await askConfirm(t("Certaines parties jouées sans internet ne sont pas encore envoyées. Si tu sors maintenant, elles seront perdues. Attends d'avoir internet pour sortir."), { ok: t("Sortir quand même"), cancel: t("Rester"), danger: true }))) return;
  try { await api.post("/api/kid/logout", {}, { timeout: 8000 }); } catch (err) {
    if (err.status === 0) return cannotLeave();
    return toast(err.message, "bad"); // toujours connecté : on ne vide pas l'appareil
  }
  await clearOffline();
  await clearSavedVoices();
  clearPauses();
  kid = null;
  applyChildSettings(null);
  location.hash = "#/enfant";
}
let leaving = false; // un réseau lent peut faire attendre : un seul essai à la fois
$("kid-logout").addEventListener("click", async () => {
  if (leaving) return;
  leaving = true;
  try { await kidLeave(); } finally { leaving = false; }
});

// Hors connexion : un bandeau sur les écrans de l'enfant tant que le réseau ne répond pas.
function showOfflineBanner() {
  const kidScreen = /^#\/?(kid|enfant)/.test(location.hash);
  $("offline-banner").classList.toggle("hidden", !(kidScreen && isOffline()));
}
onOfflineChange(showOfflineBanner);
window.addEventListener("hashchange", showOfflineBanner);

// --- Connexion / création de compte ------------------------------------------
let authMode = "login";
function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll(".auth-tab").forEach((t) => { t.classList.toggle("active", t.dataset.mode === mode); t.setAttribute("aria-pressed", String(t.dataset.mode === mode)); });
  $("auth-submit").textContent = t({ login: "Se connecter", signup: "Créer mon compte", recover: "Changer mon mot de passe" }[mode]);
  $("auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("auth-password-label").textContent = mode === "recover" ? t("Nouveau mot de passe") : t("Mot de passe");
  $("auth-code-field").classList.toggle("hidden", mode !== "recover");
  $("auth-code").required = mode === "recover";
  $("auth-forgot").classList.toggle("hidden", mode !== "login");
  $("auth-passkey").classList.toggle("hidden", mode !== "login" || !passkeySupported());
  $("auth-hint").classList.toggle("hidden", mode === "login");
  $("auth-hint").textContent = mode === "recover"
    ? t("Le code de secours t'a été donné à la création du compte. 8 caractères minimum pour le mot de passe.")
    : t("8 caractères minimum. Un code de secours te sera donné pour retrouver ton compte.");
  $("auth-error").textContent = "";
}
$("auth-forgot").addEventListener("click", () => setAuthMode("recover"));
document.querySelectorAll(".auth-tab").forEach((t) => t.addEventListener("click", () => setAuthMode(t.dataset.mode)));

$("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("auth-error").textContent = "";
  $("auth-submit").disabled = true;
  try {
    const res = await api.post(`/api/auth/${authMode}`, {
      email: $("auth-email").value,
      password: $("auth-password").value,
      code: authMode === "recover" ? $("auth-code").value : undefined,
    });
    $("auth-password").value = "";
    $("auth-code").value = "";
    const code = res.recovery_code;
    setAuthMode("login");
    me = null; // rechargé par route() (droits, code de secours…)
    await route();
    if (code && me) showRecoveryCode(code, me);
  } catch (err) {
    $("auth-error").textContent = err.message;
  } finally {
    $("auth-submit").disabled = false;
  }
});

$("auth-passkey").addEventListener("click", async () => {
  $("auth-error").textContent = "";
  $("auth-passkey").disabled = true;
  try {
    await loginWithPasskey();
    me = null;
    await route();
  } catch (err) {
    $("auth-error").textContent = err.message;
  } finally {
    $("auth-passkey").disabled = false;
  }
});

// --- Première connexion : mot de passe provisoire à remplacer ---------------
function showFirstPassword() {
  $("first-pwd-email").value = me.email;
  $("first-pwd-error").textContent = "";
  show("screen-first-password");
  $("first-pwd").focus();
}

$("first-pwd-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("first-pwd-error").textContent = "";
  if ($("first-pwd").value !== $("first-pwd2").value) { $("first-pwd-error").textContent = t("Les deux mots de passe ne sont pas les mêmes."); return; }
  $("first-pwd-submit").disabled = true;
  try {
    const r = await api.post("/api/account/first-password", { new_password: $("first-pwd").value });
    $("first-pwd").value = "";
    $("first-pwd2").value = "";
    me = null;
    await route();
    showRecoveryCode(r.recovery_code, me);
  } catch (err) {
    $("first-pwd-error").textContent = err.message;
  } finally {
    $("first-pwd-submit").disabled = false;
  }
});

$("first-pwd-logout").addEventListener("click", () => $("logout-btn").click());

$("logout-btn").addEventListener("click", async () => {
  await api.post("/api/auth/logout").catch(() => {});
  await clearSavedVoices();
  clearDrafts();
  me = null;
  location.hash = "";
  show("screen-login");
});

// Mises à jour : quand une nouvelle version est en ligne, l'app la prend toute seule
// (au retour sur l'app, et jamais au milieu d'une mission).
if ("serviceWorker" in navigator && location.protocol === "https:") {
  const hadController = !!navigator.serviceWorker.controller;
  let pendingReload = false;
  const playing = () => ["screen-game", "screen-results", "screen-play-intro", "screen-end", "screen-app"].some((id) => $(id).classList.contains("active"));
  const reloadIfIdle = () => { if (pendingReload && !playing() && !document.querySelector(".overlay")) { pendingReload = false; location.reload(); } };
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return; // première installation : rien à recharger
    pendingReload = true;
    reloadIfIdle();
  });
  navigator.serviceWorker.register("/sw.js").then((reg) => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    setInterval(check, 30 * 60 * 1000);
  }).catch(() => {});
  window.addEventListener("hashchange", () => setTimeout(reloadIfIdle, 0));
}

// Langue de l'appareil, avant de dessiner quoi que ce soit. L'écran de connexion permet d'en changer.
setLang(deviceLang());
const markLangSwitch = () => document.querySelectorAll(".lang-switch [data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === getLang())));
document.querySelectorAll(".lang-switch [data-lang]").forEach((b) => b.addEventListener("click", () => {
  saveDeviceLang(b.dataset.lang);
  setLang(b.dataset.lang);
  markLangSwitch();
  setAuthMode(authMode);
}));
markLangSwitch();

initDashboard();
initGame();
initSayButtons();
labelEmojiButtons();
setAuthMode("login");
window.addEventListener("hashchange", route);
route();
