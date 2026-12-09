/* Point d'entrée : connexion et navigation (#/sessions, #/lists, #/children, #/list/:id, #/play/:id). */
import { api } from "./api.js";
import { speech } from "./audio.js";
import { $, show, toast } from "./util.js";
import { initDashboard, showDashboard, showListEditor, showChildStats } from "./dashboard.js";
import { initGame, startPlay } from "./game.js";

let me = null;

async function route() {
  const hash = location.hash.replace(/^#\/?/, "");
  const [page, id] = hash.split("/");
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
      return startPlay(data, { onExit: () => (location.hash = "#/sessions") });
    } catch (err) {
      if (err.status !== 401) toast(err.message, "bad");
      location.hash = "#/sessions";
      return;
    }
  }
  return showDashboard(["sessions", "lists", "words", "children"].includes(page) ? page : "sessions");
}

api.onUnauthorized = () => { me = null; show("screen-login"); };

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
