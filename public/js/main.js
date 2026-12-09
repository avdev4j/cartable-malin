/* Point d'entrée : connexion et navigation.
   Parent : #/sessions, #/lists, #/words, #/children, #/list/:id, #/child/:id, #/play/:id
   Enfant : #/enfant (code), #/enfant/CODE (lien direct), #/kid (ses sessions), #/kid/play/:id */
import { api } from "./api.js";
import { speech } from "./audio.js";
import { $, el, show, toast, applyChildSettings } from "./util.js";
import { initDashboard, showDashboard, showListEditor, showChildStats } from "./dashboard.js";
import { initGame, startPlay } from "./game.js";

let me = null;
let kid = null;

async function route() {
  const hash = location.hash.replace(/^#\/?/, "");
  const [page, id, sub] = hash.split("/");
  if (page === "enfant" || page === "kid") return kidRoute(page, id, sub);
  if (!me) {
    try {
      me = await api.get("/api/me");
      $("me-email").textContent = me.email;
      speech.probeServer();
    } catch (_) {
      return show("screen-login");
    }
  }
  if (page === "list" && id) return showListEditor(id);
  if (page === "child" && id) return showChildStats(id);
  if (page === "play" && id) {
    try {
      const data = await api.get(`/api/sessions/${id}`);
      return startPlay(data, {
        saveSettings: (settings) => (data.child ? api.patch(`/api/children/${data.child.id}`, { settings }) : Promise.resolve()),
        onExit: () => (location.hash = "#/sessions"),
      });
    } catch (err) {
      if (err.status !== 401) toast(err.message, "bad");
      location.hash = "#/sessions";
      return;
    }
  }
  return showDashboard(["sessions", "lists", "words", "children"].includes(page) ? page : "sessions");
}

api.onUnauthorized = () => {
  if (/^#\/?(kid|enfant)/.test(location.hash)) { kid = null; return showKidLogin(); }
  me = null;
  show("screen-login");
};

// --- Accès enfant ------------------------------------------------------------
async function kidRoute(page, id, sub) {
  if (page === "enfant") {
    if (id) {
      // Lien direct donné par le parent : connexion automatique avec le code.
      try {
        kid = await api.post("/api/kid/login", { code: id });
        location.replace("#/kid");
      } catch (err) {
        showKidLogin(err.message);
      }
      return;
    }
    if (!kid) kid = await api.get("/api/kid/me").catch(() => null);
    if (kid) { location.replace("#/kid"); return; }
    return showKidLogin();
  }
  if (!kid) {
    try { kid = await api.get("/api/kid/me"); } catch (_) { return; } // 401 -> écran du code
  }
  if (id === "play" && sub) {
    try {
      const data = await api.get(`/api/kid/sessions/${sub}`);
      return startPlay(data, {
        apiBase: "/api/kid/sessions",
        saveSettings: async (patch) => { kid.settings = await api.patch("/api/kid/settings", patch); },
        onExit: () => (location.hash = "#/kid"),
      });
    } catch (err) {
      if (err.status !== 401) toast(err.message, "bad");
      location.hash = "#/kid";
      return;
    }
  }
  return showKidHome();
}

function showKidLogin(error = "") {
  $("kid-error").textContent = error;
  show("screen-kid-login");
  setTimeout(() => $("kid-code").focus(), 50);
}

async function showKidHome() {
  applyChildSettings(kid.settings);
  $("kid-avatar").textContent = kid.avatar;
  $("kid-title").textContent = `Salut ${kid.name} !`;
  const ul = $("kid-sessions");
  ul.replaceChildren(el("li", { className: "empty", textContent: "Chargement…" }));
  show("screen-kid");
  let sessions;
  try { sessions = await api.get("/api/kid/sessions"); } catch (_) { return; }
  if (!sessions.length) {
    ul.replaceChildren(el("li", { className: "card empty", textContent: "Pas encore de session. Demande à ton parent d'en préparer une ! 🙂" }));
    return;
  }
  ul.replaceChildren(...sessions.map((s) => {
    const n = s.list_ids.length;
    const done = s.lists_done >= n && n > 0;
    return el("li", { className: "card kid-session" + (done ? " done" : "") },
      el("div", { className: "kid-session-info" },
        el("span", { className: "kid-session-name", textContent: s.name }),
        el("span", { className: "kid-session-meta", textContent: `${n} groupe${n > 1 ? "s" : ""} de mots` + (s.lists_done ? ` · déjà fait ${Math.min(s.lists_done, n)}/${n}` : "") })),
      el("button", {
        type: "button", className: "btn btn-go btn-play", textContent: "▶", "aria-label": "Jouer " + s.name,
        onclick: () => (location.hash = "#/kid/play/" + s.id),
      }));
  }));
}

$("kid-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("kid-code").value.trim().toUpperCase();
  if (!code) return;
  $("kid-submit").disabled = true;
  $("kid-error").textContent = "";
  try {
    kid = await api.post("/api/kid/login", { code });
    $("kid-code").value = "";
    location.hash = "#/kid";
  } catch (err) {
    $("kid-error").textContent = err.message;
  } finally {
    $("kid-submit").disabled = false;
  }
});
$("kid-logout").addEventListener("click", async () => {
  if (!confirm("Sortir ? Il faudra retaper le code pour revenir.")) return;
  await api.post("/api/kid/logout").catch(() => {});
  kid = null;
  applyChildSettings(null);
  location.hash = "#/enfant";
});

// --- Connexion / création de compte ------------------------------------------
let authMode = "login";
function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll(".auth-tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
  $("auth-submit").textContent = mode === "login" ? "Se connecter" : "Créer mon compte";
  $("auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("auth-hint").classList.toggle("hidden", mode === "login");
  $("auth-error").textContent = "";
}
document.querySelectorAll(".auth-tab").forEach((t) => t.addEventListener("click", () => setAuthMode(t.dataset.mode)));

$("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("auth-error").textContent = "";
  $("auth-submit").disabled = true;
  try {
    me = await api.post(authMode === "login" ? "/api/auth/login" : "/api/auth/signup", {
      email: $("auth-email").value,
      password: $("auth-password").value,
    });
    $("me-email").textContent = me.email;
    $("auth-password").value = "";
    speech.probeServer();
    if (!location.hash || location.hash === "#/") route();
    else route();
  } catch (err) {
    $("auth-error").textContent = err.message;
  } finally {
    $("auth-submit").disabled = false;
  }
});

$("logout-btn").addEventListener("click", async () => {
  await api.post("/api/auth/logout").catch(() => {});
  me = null;
  location.hash = "";
  show("screen-login");
});

initDashboard();
initGame();
setAuthMode("login");
window.addEventListener("hashchange", route);
route();
