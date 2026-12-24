/* Privacy page: one language at a time, the device's or the link's (#fr, #en). */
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
