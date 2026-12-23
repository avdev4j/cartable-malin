/* Brouillons de missions : une mission commencée et pas enregistrée reste sur cet appareil, même si la page se ferme. */
import { dueText } from "../due.js";
import { t } from "../i18n.js";
import { sentenceLines } from "../sentence.js";
import { $, askConfirm, el, KINDS } from "../util.js";
import { childNames, plural, sameWord, state } from "./state.js";

const KEY = "cm-drafts";
const OUT = "cm-drafts-out"; // déconnexion : prévient les autres onglets
const MAX_DRAFTS = 5;
const MAX_AGE = 30 * 86400000;
let owner = null, last = null;    // le compte connecté : les brouillons d'un autre compte ne se montrent jamais
let pending = null;  // le brouillon à écrire dans un instant
let timer = 0;
const starts = new WeakMap(); // ce que contenait le formulaire à l'ouverture
const closed = new WeakSet(); // missions enregistrées ou brouillons effacés

/** Ce que l'adulte a choisi. La page ouverte et la recherche ne comptent pas. */
const content = ({ page, q, tags, scroll, key, base, texts, ...d }) => {
  if (d.id) return JSON.stringify(d);
  // Choisir l'enfant règle aussi la langue et la mise en forme : ce n'est pas encore un travail à garder.
  const rest = { ...d, child_id: null, child_ids: null, lang: null };
  if (d.kind !== "read") rest.config = { ...d.config, format: null };
  return JSON.stringify(rest);
};

function read() {
  if (!owner) return [];
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || "{}");
    return all.owner === owner && Array.isArray(all.drafts) ? all.drafts.filter((x) => x && x.draft && x.draft.config && Array.isArray(x.draft.word_ids) && typeof x.draft.name === "string" && Date.now() - x.at < MAX_AGE) : [];
  } catch (_) { return []; }
}
function write(drafts) {
  if (!owner) return;
  try {
    if (drafts.length) localStorage.setItem(KEY, JSON.stringify({ owner, drafts }));
    else localStorage.removeItem(KEY);
  } catch (_) { /* pas de stockage : le brouillon vit le temps de la page */ }
}

/** Le compte qui vient de se connecter. Les brouillons laissés par un autre compte sont effacés. */
export function setDraftOwner(value) {
  owner = value || null;
  if (last && last !== owner) dropOpen(); // session expirée puis autre compte, sans recharger la page
  last = owner;
  try { if (owner && JSON.parse(localStorage.getItem(KEY) || "{}").owner !== owner) localStorage.removeItem(KEY); } catch (_) { /* pas de stockage */ }
}
function dropOpen() {
  clearTimeout(timer);
  pending = null;
  if (state.draft) closed.add(state.draft);
  state.draft = state.next = null;
}
/** Déconnexion ou compte supprimé : rien ne reste sur l'appareil. */
export function clearDrafts() {
  dropOpen();
  owner = null;
  try { localStorage.removeItem(KEY); localStorage.setItem(OUT, String(Date.now())); } catch (_) { /* pas de stockage */ }
}

/** À appeler quand le formulaire vient d'être rempli : ce qui change ensuite est gardé. */
export function draftOpened(d) {
  if (!d.key) d.key = crypto.randomUUID();
  if (!starts.has(d)) starts.set(d, d.base || content(d));
}
/** Écrit le brouillon dans un instant (une seule écriture pour plusieurs lettres tapées). */
export function keepDraft(d = state.draft) {
  if (!d || closed.has(d)) return;
  if (pending && pending !== d) saveNow();
  pending = d;
  clearTimeout(timer);
  timer = setTimeout(saveNow, 300);
}
export function saveNow() {
  clearTimeout(timer);
  const d = pending;
  pending = null;
  if (!d || closed.has(d) || !starts.has(d)) return;
  const others = read().filter((x) => x.draft.key !== d.key);
  if (content(d) === starts.get(d)) { if (others.length !== read().length) write(others); return; }
  // Un mot de départ change d'identifiant quand l'adulte le modifie : le texte permet de le retrouver.
  const texts = state.words.filter((w) => d.word_ids.includes(w.id)).map((w) => ({ id: w.id, text: w.text, lang: w.lang }));
  write([{ at: Date.now(), draft: { ...d, texts, base: starts.get(d) } }, ...others].slice(0, MAX_DRAFTS));
}
/** Le brouillon tel qu'il est maintenant sur l'appareil (il a pu changer dans un autre onglet), avec ses mots retrouvés. */
function current(d) {
  const { texts = [], ...now } = read().find((x) => x.draft.key === d.key)?.draft || d;
  const live = new Set(state.words.map((w) => w.id));
  const ids = now.word_ids.map((id) => {
    const old = live.has(id) ? null : texts.find((w) => w.id === id);
    return old ? state.words.find((w) => sameWord(w, old))?.id || id : id;
  });
  return { ...now, word_ids: [...new Set(ids)] };
}
/** Brouillon effacé, ou mission enregistrée (saved) : les autres brouillons de cette mission partent alors aussi. */
export function forgetDraft(d, saved = false) {
  closed.add(d);
  if (pending === d) { clearTimeout(timer); pending = null; }
  write(read().filter((x) => x.draft.key !== d.key && !(saved && d.id && x.draft.id === d.id)));
}

function draftText(d) {
  const kind = KINDS[d.kind] || KINDS.spell;
  const names = childNames(d.child_ids || [d.child_id]);
  const n = d.kind === "order" ? sentenceLines(d.sentences || "").length : (d.word_ids || []).length;
  return [names && state.children.length > 1 ? t("Pour {name}", { name: names }) : null, `${kind.icon} ${kind.label}`,
    d.kind === "order" ? (n ? plural(n, "phrase") : null) : ["mult", "calc", "homophones", "read"].includes(d.kind) ? null : n ? plural(n, "mot") : null,
    d.due_on ? "📅 " + dueText(d.due_on) : null].filter(Boolean).join(" · ");
}

/** Au-dessus du formulaire : les missions commencées, à reprendre ou à effacer. onResume(brouillon) les rouvre. */
export function renderDrafts(onResume) {
  saveNow();
  const box = $("session-drafts");
  const list = read().filter((x) => x.draft.key !== state.draft?.key
    && (!x.draft.id || state.sessions.some((s) => s.id === x.draft.id))); // la mission à modifier a pu être supprimée
  box.classList.toggle("hidden", !list.length || !state.children.length);
  box.replaceChildren(...list.map(({ draft: d }) => {
    const name = d.name.trim();
    const label = (verb) => `${verb} : ${name || t("sans nom")}`;
    return el("div", { className: "draft-row" },
      el("div", { className: "session-info" },
        el("strong", { textContent: d.id ? t("📝 Changements pas enregistrés : {name}", { name: name || t("sans nom") }) : name ? t("📝 Mission commencée : {name}", { name }) : t("📝 Mission commencée") }),
        el("span", { className: "row-meta", textContent: draftText(d) })),
      el("div", { className: "form-actions gs-actions" },
        el("button", { type: "button", className: "btn btn-small btn-go", textContent: t("Reprendre"), "aria-label": label(t("Reprendre")), onclick: () => onResume(current(d)) }),
        el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Effacer"), "aria-label": label(t("Effacer")), onclick: async () => {
          if (!(await askConfirm(t("Effacer ce brouillon ?"), { ok: t("Effacer"), danger: true }))) return;
          forgetDraft(d);
          renderDrafts(onResume);
          $("new-session-btn").focus();
        } })));
  }));
}

// Déconnexion dans un autre onglet : celui-ci n'écrit plus de brouillon.
window.addEventListener("storage", (e) => { if (e.key === OUT) { dropOpen(); owner = null; } });
// La page se ferme ou passe derrière : le brouillon s'écrit tout de suite.
window.addEventListener("pagehide", saveNow);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveNow(); });
