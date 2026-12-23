/* Page de confidentialité : une seule langue à la fois, celle de l'appareil ou celle du lien (#fr, #en). */
import { deviceLang, LANGS } from "./js/i18n.js";

function show() {
  const asked = location.hash.slice(1), lang = LANGS[asked] ? asked : deviceLang();
  for (const part of document.querySelectorAll(".legal > article")) part.hidden = part.id !== lang;
  for (const link of document.querySelectorAll(".legal-langs a")) {
    if (link.hreflang === lang) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
  }
  document.documentElement.lang = lang;
  document.title = document.getElementById(lang).dataset.title;
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", show);
show();
