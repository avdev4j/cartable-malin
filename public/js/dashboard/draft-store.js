/* Brouillons de missions : une mission commencée et pas enregistrée reste sur cet appareil, même si la page se ferme. */
import { dueText } from "../due.js";
import { t } from "../i18n.js";
import { sentenceLines } from "../sentence.js";
import { $, askConfirm, el, KINDS } from "../util.js";
import { plural, state } from "./state.js";

const KEY = "cm-drafts";
const MAX_DRAFTS = 5;
const MAX_AGE = 30 * 86400000;
let owner = null;    // le compte connecté : les brouillons d'un autre compte ne se montrent jamais
let pending = null;  // le brouillon à écrire dans un instant
let timer = 0;
const starts = new WeakMap(); // ce que contenait le formulaire à l'ouverture
const closed = new WeakSet(); // missions enregistrées ou brouillons effacés

/** Ce que l'adulte a choisi. La page ouverte et la recherche ne comptent pas. */
const content = ({ page, q, tags, scroll, key, base, ...d }) => JSON.stringify(d);

function read() {
  if (!owner) return [];
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || "{}");
    return all.owner === owner && Array.isArray(all.drafts) ? all.drafts.filter((x) => x && x.draft && x.draft.config && Date.now() - x.at < MAX_AGE) : [];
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
  try { if (owner && JSON.parse(localStorage.getItem(KEY) || "{}").owner !== owner) localStorage.removeItem(KEY); } catch (_) { /* pas de stockage */ }
}
/** Déconnexion : rien ne reste sur l'appareil. */
export function clearDrafts() {
  clearTimeout(timer);
  pending = owner = null;
  if (state.draft) closed.add(state.draft);
  state.draft = null;
  try { localStorage.removeItem(KEY); } catch (_) { /* pas de stockage */ }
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
  write([{ at: Date.now(), draft: { ...d, base: starts.get(d) } }, ...others].slice(0, MAX_DRAFTS));
}
/** Mission enregistrée ou brouillon effacé. Les autres brouillons de la même mission partent aussi. */
export function forgetDraft(d) {
  closed.add(d);
  if (pending === d) { clearTimeout(timer); pending = null; }
  write(read().filter((x) => x.draft.key !== d.key && !(d.id && x.draft.id === d.id)));
}

function draftText(d) {
  const kind = KINDS[d.kind] || KINDS.spell;
  const c = state.children.find((x) => x.id === d.child_id);
  const n = d.kind === "order" ? sentenceLines(d.sentences || "").length : (d.word_ids || []).length;
  return [c && state.children.length > 1 ? t("Pour {name}", { name: `${c.avatar} ${c.name}` }) : null, `${kind.icon} ${kind.label}`,
    d.kind === "order" ? (n ? plural(n, "phrase") : null) : ["mult", "calc", "homophones", "read"].includes(d.kind) ? null : n ? plural(n, "mot") : null,
    d.due_on ? "📅 " + dueText(d.due_on) : null].filter(Boolean).join(" · ");
}

/** Au-dessus du formulaire : les missions commencées, à reprendre ou à effacer. onResume(brouillon) les rouvre. */
export function renderDrafts(onResume) {
  const box = $("session-drafts");
  const list = read().filter((x) => x.draft.key !== state.draft?.key
    && (!x.draft.id || state.sessions.some((s) => s.id === x.draft.id))); // la mission à modifier a pu être supprimée
  box.classList.toggle("hidden", !list.length || !state.children.length);
  box.replaceChildren(...list.map(({ draft: d }) => {
    const name = (d.name || "").trim();
    return el("div", { className: "draft-row" },
      el("div", { className: "session-info" },
        el("strong", { textContent: d.id ? t("📝 Changements pas enregistrés : {name}", { name: name || t("sans nom") }) : name ? t("📝 Mission commencée : {name}", { name }) : t("📝 Mission commencée") }),
        el("span", { className: "row-meta", textContent: draftText(d) })),
      el("div", { className: "form-actions gs-actions" },
        el("button", { type: "button", className: "btn btn-small btn-go", textContent: t("Reprendre"), onclick: () => onResume(d) }),
        el("button", { type: "button", className: "btn btn-small btn-ghost", textContent: t("Effacer"), onclick: async () => {
          if (!(await askConfirm(t("Effacer ce brouillon ?"), { ok: t("Effacer"), danger: true }))) return;
          forgetDraft(d);
          renderDrafts(onResume);
        } })));
  }));
}

// La page se ferme ou passe derrière : le brouillon s'écrit tout de suite.
window.addEventListener("pagehide", saveNow);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveNow(); });
