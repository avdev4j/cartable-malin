/**
 * Serveur MCP de Cartable Malin (Model Context Protocol, transport « Streamable HTTP », sans état).
 * Un assistant IA (Claude, ou un autre client MCP) gère le compte d'un guide : enfants, mots, missions, suivi.
 * Pour le superadmin, il a aussi les outils d'administration.
 *
 * Chaque outil passe par l'API de l'app (callApi) : mêmes règles, mêmes vérifications, mêmes limites qu'à l'écran.
 * L'accès se fait avec un jeton personnel (Authorization: Bearer …) créé dans « Mon compte ».
 */

const SERVER_INFO = { name: "cartable-malin", title: "Cartable Malin", version: "1.0.0" };
/** Versions du protocole comprises, de la plus récente à la plus ancienne. */
const VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"];
/** Versions sans poignée de main (pas d'initialize) : la version arrive dans le _meta de chaque requête. */
const STATELESS = new Set(["2026-07-28"]);
const META = "io.modelcontextprotocol/";

const INSTRUCTIONS = `Cartable Malin helps children with dyslexia, dysgraphia, attention or other special needs, and beginning readers, with their homework.
You act for one adult account (a "guide": parent, speech therapist or teacher; never call them "parent").
- A mission is for one child and uses one kind of exercise. Never mix words and calculation, and never mix French and English words in one mission.
- Word kinds: spell (rebuild the word with letter tiles), missing (missing letters), choose (pick the right word), syllables (put syllables together), path (2 to 4 word steps in a row).
- Other kinds: mult (multiplication tables), read (a text to read).
- Levels: help (letters of the word + hint bulb), normal, advanced (extra letters). Modes: immediate (correction after each word) or continuous.
- There is no scoring for the child: no stars, points or penalties. Stats are for the adult only.
- Start with list_children and list_words (or list_tags). Words come from a starter base and the guide's own words; create_mission can add missing words by text.
- Ask the user before deleting anything or resetting stats.`;

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------
const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const bool = (description) => ({ type: "boolean", description });
const int = (description, extra = {}) => ({ type: "integer", description, ...extra });
const arr = (items, description, extra = {}) => ({ type: "array", items, description, ...extra });
const obj = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const EDIT = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

const SETTINGS_SCHEMA = obj({
  font: str("Font", { enum: ["andika", "opendyslexic", "lexend"] }),
  size: str("Text size", { enum: ["normal", "large", "xlarge"] }),
  theme: str("Background", { enum: ["cream", "pastel", "white", "contrast"] }),
  lang: str("Child's language", { enum: ["fr", "en"] }),
  sounds: bool("Colour the sounds"),
  mirror_colors: bool("Colour b/d/p/q differently"),
  syllables: bool("Show syllables"),
  graphemes: bool("Show sounds in blocks"),
  spacing: bool("Extra letter spacing"),
  pace: str("Move to the next word by itself or with a button", { enum: ["auto", "manual"] }),
  calm: bool("Calm mode (fewer animations)"),
  read_aloud: bool("Read the instructions aloud"),
  lowercase: bool("Lowercase letters only"),
  short_series: bool("Short series"),
});

const MISSION_FIELDS = {
  child_id: str("The child's id (or their first name)"),
  name: str("Mission name (default: « Mission du <date> »)"),
  kind: str("Kind of exercise", { enum: ["spell", "missing", "choose", "syllables", "path", "mult", "read"] }),
  mode: str("immediate: correction after each word; continuous: at the end", { enum: ["immediate", "continuous"] }),
  level: str("help, normal or advanced", { enum: ["help", "normal", "advanced"] }),
  article: bool("Also show the article (le, la, un…) with the word"),
  word_ids: arr({ type: "string" }, "Word kinds: ids from list_words", { maxItems: 200 }),
  words: arr({ type: "string" }, "Word kinds: words by their text; a word not in the account yet is added", { maxItems: 200 }),
  tag: str("Word kinds: add every word that has this tag"),
  lang: str("Language of the words given by text (default fr)", { enum: ["fr", "en"] }),
  show_model: bool("Word kinds: show the word before the exercise"),
  model_time: int("Seconds the word stays on screen (0: until the child taps)", { enum: [0, 3, 5, 10] }),
  syl_max: int("syllables: words on one screen at most", { enum: [2, 3, 4, 5] }),
  steps: arr(obj({ kind: str("Step kind", { enum: ["choose", "syllables", "missing", "spell"] }), level: str("Step level", { enum: ["help", "normal", "advanced"] }) }, ["kind"]),
    "path: 2 to 4 steps", { minItems: 2, maxItems: 4 }),
  tables: arr({ type: "integer", minimum: 1, maximum: 10 }, "mult: tables (1 to 10)"),
  count: int("mult: number of questions", { enum: [3, 5, 10, 15, 20, 30] }),
  max: int("mult: highest second number", { enum: [5, 10, 12] }),
  mult_steps: arr({ type: "string", enum: ["build", "choose", "type"] }, "mult: ways to play each calculation, in this order (build groups, pick among 3, type the answer)"),
  mult_order: str("mult: 4 × 3 is 4 groups of 3 (groups) or 3 groups of 4 (items)", { enum: ["groups", "items"] }),
  text: str("read: the text to read (6,000 characters at most)"),
  format: obj({
    font: str("Font", { enum: ["andika", "opendyslexic", "lexend"] }),
    size: str("Text size", { enum: ["normal", "large", "xlarge"] }),
    line: str("Line spacing", { enum: ["normal", "large", "xlarge"] }),
    words: str("Word spacing", { enum: ["normal", "large"] }),
    letters: bool("Letter spacing"), syllables: bool("Syllables"), mirror: bool("Colour b/d/p/q"), sounds: bool("Colour the sounds"),
    alt_lines: bool("Alternate line colours"), chunk: str("Show all, by paragraph or by sentence", { enum: ["all", "para", "sentence"] }),
  }),
};

/** Outils de tout guide. */
const TOOLS = [
  { name: "get_account", title: "My account", description: "The account the assistant acts for: email, and whether it is the superadmin.", inputSchema: obj({}), annotations: READ },

  { name: "list_children", title: "Children", description: "Children of the account, with their reading settings and access code.", inputSchema: obj({}), annotations: READ },
  { name: "create_child", title: "Add a child", description: "Add a child.", annotations: WRITE,
    inputSchema: obj({ name: str("First name"), avatar: str("One emoji (default 🦊)"), settings: SETTINGS_SCHEMA }, ["name"]) },
  { name: "update_child", title: "Edit a child", description: "Change a child's first name, avatar or reading settings. Only the settings given are changed.", annotations: EDIT,
    inputSchema: obj({ child_id: str("The child's id"), name: str("First name"), avatar: str("One emoji"), settings: SETTINGS_SCHEMA }, ["child_id"]) },
  { name: "delete_child", title: "Delete a child", description: "Delete a child with their missions, results and history. Cannot be undone: ask the user first.", annotations: DESTRUCTIVE,
    inputSchema: obj({ child_id: str("The child's id") }, ["child_id"]) },
  { name: "set_child_access", title: "Child access code", description: "Give the child a new code to open the app (the old one stops working), choose it, or remove it.", annotations: WRITE,
    inputSchema: obj({ child_id: str("The child's id"), code: str("A chosen code (letters and digits)"), pictures: bool("A code made of 5 pictures, easier for a dys child"), remove: bool("Remove the code") }, ["child_id"]) },

  { name: "get_child_progress", title: "Child's progress", description: "Stats for one child: words played, success rate, hardest words, kinds of mistakes (letter order, mirror letters, close sounds), success by tag and over time, review boxes, and how the child felt after missions (1 to 5).", annotations: READ,
    inputSchema: obj({ child_id: str("The child's id") }, ["child_id"]) },
  { name: "get_child_history", title: "Child's history", description: "The child's last games (up to 100), most recent first: mission, date, each word with the answer given, tries, hints, and the child's feeling.", annotations: READ,
    inputSchema: obj({ child_id: str("The child's id"), limit: int("Games to return (default 20)", { minimum: 1, maximum: 100 }) }, ["child_id"]) },
  { name: "reset_child_stats", title: "Reset a child's stats", description: "Erase a child's results, history, feelings and review boxes. Missions, words and settings stay. Cannot be undone: ask the user first.", annotations: DESTRUCTIVE,
    inputSchema: obj({ child_id: str("The child's id") }, ["child_id"]) },

  { name: "list_words", title: "Words", description: "Words of the account (starter base and own words), filtered. Each word has its id, language, tags, silent letters and how many missions use it.", annotations: READ,
    inputSchema: obj({ query: str("Text the word contains"), tag: str("Only words with this tag"), lang: str("Only this language", { enum: ["fr", "en"] }), limit: int("Words to return (default 100)", { minimum: 1, maximum: 1000 }) }) },
  { name: "list_tags", title: "Tags", description: "Tags used on the words, with how many words have each one.", annotations: READ,
    inputSchema: obj({ lang: str("Only this language", { enum: ["fr", "en"] }) }) },
  { name: "add_words", title: "Add words", description: "Add words to the account. A word that already exists is not added twice; the tags given are added to it.", annotations: WRITE,
    inputSchema: obj({ words: arr({ type: "string" }, "Words (with their article if wanted, e.g. « la girafe »)", { minItems: 1, maxItems: 100 }), lang: str("Language (default fr)", { enum: ["fr", "en"] }), tags: arr({ type: "string" }, "Tags for these words") }, ["words"]) },
  { name: "update_word", title: "Edit a word", description: "Change a word's text, tags, silent letters (positions from 0, greyed for the child) or sound blocks (positions of letters joined to the next one).", annotations: EDIT,
    inputSchema: obj({ word_id: str("The word's id"), text: str("New text (resets silent letters and sound blocks)"), tags: arr({ type: "string" }, "All the tags of the word"),
      silent: arr({ type: "integer", minimum: 0 }, "Positions of silent letters"), graphemes: { type: ["array", "null"], items: { type: "integer", minimum: 0 }, description: "Positions of letters joined to the next one; null for automatic" } }, ["word_id"]) },
  { name: "tag_words", title: "Tag words", description: "Add or remove one tag on several words at once.", annotations: EDIT,
    inputSchema: obj({ word_ids: arr({ type: "string" }, "Word ids", { minItems: 1, maxItems: 500 }), add: str("Tag to add"), remove: str("Tag to remove") }, ["word_ids"]) },
  { name: "delete_word", title: "Delete a word", description: "Delete a word; it is also taken out of the missions that use it. Ask the user first.", annotations: DESTRUCTIVE,
    inputSchema: obj({ word_id: str("The word's id") }, ["word_id"]) },

  { name: "list_missions", title: "Missions", description: "Missions of the account, most recent first, with their child, kind, level, words and how many times they were played.", annotations: READ,
    inputSchema: obj({ child_id: str("Only this child's missions") }) },
  { name: "get_mission", title: "Mission content", description: "What the child will see in a mission: series of words (or calculations, or the text).", annotations: READ,
    inputSchema: obj({ mission_id: str("The mission's id") }, ["mission_id"]) },
  { name: "create_mission", title: "Create a mission", description: "Create a mission for one child. Word kinds take words by id, by text or by tag (combined, without duplicates). mult takes tables; read takes a text.", annotations: WRITE,
    inputSchema: obj(MISSION_FIELDS, ["child_id"]) },
  { name: "update_mission", title: "Edit a mission", description: "Change a mission. Only the fields given change; words given (word_ids, words or tag) replace the mission's words.", annotations: EDIT,
    inputSchema: obj({ mission_id: str("The mission's id"), ...MISSION_FIELDS }, ["mission_id"]) },
  { name: "delete_mission", title: "Delete a mission", description: "Delete a mission. The child's results are kept in the stats.", annotations: DESTRUCTIVE,
    inputSchema: obj({ mission_id: str("The mission's id") }, ["mission_id"]) },
];

/** Outils du superadmin seulement. */
const ADMIN_TOOLS = [
  { name: "admin_stats", title: "App stats", description: "Superadmin: stats of the whole app (counts only, never words or answers).", inputSchema: obj({}), annotations: READ },
  { name: "admin_list_guides", title: "Accounts", description: "Superadmin: adult accounts, 50 per page, with a search by email.", annotations: READ,
    inputSchema: obj({ query: str("Part of the email"), page: int("Page (from 1)", { minimum: 1 }) }) },
  { name: "admin_get_guide", title: "One account", description: "Superadmin: one account, its children and stats.", annotations: READ,
    inputSchema: obj({ guide_id: str("The account's id") }, ["guide_id"]) },
  { name: "admin_create_guide", title: "Create an account", description: "Superadmin: create an account with a temporary password, changed at first sign-in.", annotations: WRITE,
    inputSchema: obj({ email: str("Email"), password: str("Temporary password (8 characters at least)") }, ["email", "password"]) },
  { name: "admin_set_guide_disabled", title: "Disable an account", description: "Superadmin: disable an account (nothing is erased, the adult and their children can no longer sign in) or enable it again.", annotations: EDIT,
    inputSchema: obj({ guide_id: str("The account's id"), disabled: bool("true to disable, false to enable") }, ["guide_id", "disabled"]) },
  { name: "admin_new_recovery_code", title: "New recovery code", description: "Superadmin: a new recovery code for a locked-out adult; their devices are signed out.", annotations: WRITE,
    inputSchema: obj({ guide_id: str("The account's id") }, ["guide_id"]) },
  { name: "admin_delete_guide", title: "Delete an account", description: "Superadmin: delete an account and everything in it. Cannot be undone: ask the user first.", annotations: DESTRUCTIVE,
    inputSchema: obj({ guide_id: str("The account's id") }, ["guide_id"]) },
];

// ---------------------------------------------------------------------------
// Ce que fait chaque outil (callApi : méthode, chemin, corps → réponse JSON de l'API, ou une erreur avec son message)
// ---------------------------------------------------------------------------
const enc = encodeURIComponent;
const lower = (s) => String(s || "").normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

class ToolError extends Error {}

/** Un enfant par son id, ou par son prénom s'il n'y en a qu'un. */
async function childId(api, v) {
  const kids = await api("GET", "/api/children");
  const byId = kids.find((c) => c.id === v);
  if (byId) return byId.id;
  const named = kids.filter((c) => lower(c.name) === lower(v));
  if (named.length === 1) return named[0].id;
  throw new ToolError(named.length ? `Several children are named « ${v} »: use their id` : `No child « ${v} »: see list_children`);
}

/** Les mots d'une mission : par id, par texte (ajoutés s'ils manquent) et par tag, sans doublon. */
async function missionWords(api, a) {
  if (a.word_ids === undefined && a.words === undefined && a.tag === undefined) return undefined;
  const ids = [...(a.word_ids || [])];
  if ((a.words && a.words.length) || a.tag) {
    const all = await api("GET", "/api/words");
    const lang = a.lang || "fr";
    for (const text of a.words || []) {
      const found = all.find((w) => w.lang === lang && lower(w.text) === lower(text));
      ids.push(found ? found.id : (await api("POST", "/api/words", { text, lang })).id);
    }
    if (a.tag) {
      const tagged = all.filter((w) => (w.tags || []).some((t) => lower(t) === lower(a.tag)) && (!a.lang || w.lang === a.lang));
      if (!tagged.length) throw new ToolError(`No word has the tag « ${a.tag} »: see list_tags`);
      ids.push(...tagged.map((w) => w.id));
    }
  }
  return [...new Set(ids)];
}

/** Réglages d'une mission (config) à partir des champs de l'outil, en partant de ceux qu'elle a déjà. */
function missionConfig(a, kind, old = {}) {
  const c = { ...old };
  for (const k of ["show_model", "model_time", "syl_max", "tables", "count", "max", "mult_steps", "mult_order", "text", "lang", "format"]) {
    if (a[k] !== undefined) c[k] = a[k];
  }
  if (a.steps !== undefined) c.steps = a.steps;
  if (kind !== "read") delete c.lang;
  return c;
}

/** Réponses longues : on ne garde que ce qui sert à suivre l'enfant. */
const historyOut = (plays, limit) => plays.slice(0, limit).map((p) => ({
  mission: p.session_name, mission_id: p.session_id, mode: p.mode, level: p.level, offline: p.offline || undefined,
  started_at: new Date(p.started_at).toISOString(), feeling: p.feeling,
  words: p.groups.flatMap((g) => g.words.map((w) => pick({ ...w, skipped: w.skipped || undefined, item: undefined, read: undefined, silent: undefined }, ["text", "success", "answer", "attempts", "hints", "skipped"]))),
}));

const HANDLERS = {
  get_account: async (api) => { const me = await api("GET", "/api/me"); return { email: me.email, is_admin: me.is_admin }; },

  list_children: (api) => api("GET", "/api/children"),
  create_child: (api, a) => api("POST", "/api/children", pick(a, ["name", "avatar", "settings"])),
  update_child: async (api, a) => {
    const id = await childId(api, a.child_id);
    const body = pick(a, ["name", "avatar"]);
    if (a.settings) {
      // Les réglages non donnés gardent leur valeur.
      const kid = (await api("GET", "/api/children")).find((c) => c.id === id);
      body.settings = { ...kid.settings, ...a.settings };
    }
    await api("PATCH", `/api/children/${enc(id)}`, body);
    return (await api("GET", "/api/children")).find((c) => c.id === id);
  },
  delete_child: async (api, a) => api("DELETE", `/api/children/${enc(await childId(api, a.child_id))}`),
  set_child_access: async (api, a) => {
    const id = await childId(api, a.child_id);
    if (a.remove) return api("DELETE", `/api/children/${enc(id)}/access`);
    return api("POST", `/api/children/${enc(id)}/access`, a.code ? { code: a.code } : a.pictures ? { pictures: true } : {});
  },

  get_child_progress: async (api, a) => api("GET", `/api/children/${enc(await childId(api, a.child_id))}/stats`),
  get_child_history: async (api, a) => historyOut(await api("GET", `/api/children/${enc(await childId(api, a.child_id))}/history`), a.limit || 20),
  reset_child_stats: async (api, a) => api("DELETE", `/api/children/${enc(await childId(api, a.child_id))}/stats`),

  list_words: async (api, a) => {
    let words = await api("GET", "/api/words");
    if (a.lang) words = words.filter((w) => w.lang === a.lang);
    if (a.tag) words = words.filter((w) => (w.tags || []).some((t) => lower(t) === lower(a.tag)));
    if (a.query) words = words.filter((w) => lower(w.text).includes(lower(a.query)));
    const limit = a.limit || 100;
    return { total: words.length, words: words.slice(0, limit).map((w) => pick(w, ["id", "text", "lang", "tags", "silent", "graphemes", "has_audio", "session_count"])) };
  },
  list_tags: async (api, a) => {
    const counts = new Map();
    for (const w of await api("GET", "/api/words")) {
      if (a.lang && w.lang !== a.lang) continue;
      for (const t of w.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return [...counts].map(([tag, words]) => ({ tag, words })).sort((x, y) => x.tag.localeCompare(y.tag, "fr"));
  },
  add_words: async (api, a) => {
    const out = [];
    for (const text of a.words) {
      const w = await api("POST", "/api/words", { text, lang: a.lang || "fr", tags: a.tags || [] });
      // Un mot qui existait déjà reçoit quand même les tags demandés.
      if (!w.created && a.tags && a.tags.length) {
        for (const tag of a.tags) await api("POST", "/api/words/tags", { ids: [w.id], add: tag });
      }
      out.push({ id: w.id, text: w.text, created: w.created });
    }
    return out;
  },
  update_word: (api, a) => api("PATCH", `/api/words/${enc(a.word_id)}`, pick(a, ["text", "tags", "silent", "graphemes"])),
  tag_words: (api, a) => api("POST", "/api/words/tags", { ids: a.word_ids, add: a.add, remove: a.remove }),
  delete_word: (api, a) => api("DELETE", `/api/words/${enc(a.word_id)}`),

  list_missions: async (api, a) => {
    let list = await api("GET", "/api/sessions");
    if (a.child_id) { const id = await childId(api, a.child_id); list = list.filter((s) => s.child_id === id); }
    return list.map((s) => ({ ...s, created_at: new Date(s.created_at).toISOString() }));
  },
  get_mission: (api, a) => api("GET", `/api/sessions/${enc(a.mission_id)}`),
  create_mission: async (api, a) => {
    const kind = a.kind || "spell";
    const body = { ...pick(a, ["name", "mode", "level", "article"]), kind, child_id: await childId(api, a.child_id), config: missionConfig(a, kind) };
    const ids = await missionWords(api, a);
    if (ids) body.word_ids = ids;
    const { id } = await api("POST", "/api/sessions", body);
    return (await api("GET", "/api/sessions")).find((s) => s.id === id);
  },
  update_mission: async (api, a) => {
    // L'API remplace toute la mission : on part de ce qu'elle a déjà.
    const old = (await api("GET", "/api/sessions")).find((s) => s.id === a.mission_id);
    if (!old) throw new ToolError("Mission not found: see list_missions");
    const kind = a.kind || old.kind;
    const ids = await missionWords(api, a);
    const body = {
      child_id: a.child_id !== undefined ? await childId(api, a.child_id) : old.child_id,
      name: a.name ?? old.name, mode: a.mode ?? old.mode, level: a.level ?? old.level, article: a.article ?? !!old.article,
      kind, config: missionConfig(a, kind, old.config || {}), word_ids: ids || old.word_ids,
    };
    await api("PATCH", `/api/sessions/${enc(old.id)}`, body);
    return (await api("GET", "/api/sessions")).find((s) => s.id === old.id);
  },
  delete_mission: (api, a) => api("DELETE", `/api/sessions/${enc(a.mission_id)}`),

  admin_stats: (api) => api("GET", "/api/admin/stats"),
  admin_list_guides: (api, a) => api("GET", `/api/admin/guides?q=${enc(a.query || "")}&page=${a.page || 1}`),
  admin_get_guide: (api, a) => api("GET", `/api/admin/guides/${enc(a.guide_id)}`),
  admin_create_guide: (api, a) => api("POST", "/api/admin/guides", pick(a, ["email", "password"])),
  admin_set_guide_disabled: (api, a) => api("POST", `/api/admin/guides/${enc(a.guide_id)}/${a.disabled ? "disable" : "enable"}`),
  admin_new_recovery_code: (api, a) => api("POST", `/api/admin/guides/${enc(a.guide_id)}/recovery`),
  admin_delete_guide: (api, a) => api("DELETE", `/api/admin/guides/${enc(a.guide_id)}`),
};

// ---------------------------------------------------------------------------
// JSON-RPC sur HTTP
// ---------------------------------------------------------------------------
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });

/**
 * Répond à une requête MCP déjà authentifiée.
 * @param {Request} request
 * @param {{ isAdmin: boolean, api: (method: string, path: string, body?: object) => Promise<any> }} ctx
 * @param {(data: any, status?: number, headers?: object) => Response} json
 */
export async function handleMcp(request, { isAdmin, api }, json) {
  if (request.method !== "POST") return json(rpcError(null, -32000, "Use POST"), 405, { Allow: "POST" });
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return json(rpcError(null, -32700, "Content-Type must be application/json"), 415);
  let msg;
  try { msg = await request.json(); } catch (_) { return json(rpcError(null, -32700, "Parse error"), 400); }
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return json(rpcError(msg && msg.id, -32600, "Invalid request"), 400);
  }
  // Notification (pas d'id) ou réponse du client : rien à renvoyer.
  if (msg.id === undefined || msg.id === null) return new Response(null, { status: 202 });

  const params = msg.params && typeof msg.params === "object" ? msg.params : {};
  const meta = params._meta && typeof params._meta === "object" ? params._meta : {};
  const asked = meta[META + "protocolVersion"];
  if (asked !== undefined && !VERSIONS.includes(asked)) {
    return json(rpcError(msg.id, -32022, "Unsupported protocol version", { supported: VERSIONS, requested: asked }));
  }
  const stateless = STATELESS.has(asked);
  const done = (result) => json(rpcResult(msg.id, stateless
    ? { resultType: "complete", ...result, _meta: { ...(result._meta || {}), [META + "serverInfo"]: SERVER_INFO } }
    : result));
  const tools = isAdmin ? [...TOOLS, ...ADMIN_TOOLS] : TOOLS;
  const capabilities = { tools: { listChanged: false } };

  switch (msg.method) {
    case "initialize": {
      const v = VERSIONS.includes(params.protocolVersion) && !STATELESS.has(params.protocolVersion) ? params.protocolVersion : VERSIONS.find((x) => !STATELESS.has(x));
      return done({ protocolVersion: v, capabilities, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
    }
    case "server/discover":
      return done({ supportedVersions: VERSIONS, capabilities, instructions: INSTRUCTIONS, ttlMs: 3600000, cacheScope: "private" });
    case "ping":
      return done({});
    case "tools/list":
      return done({ tools, ...(stateless ? { ttlMs: 3600000, cacheScope: "private" } : {}) });
    case "tools/call": {
      const tool = tools.find((t) => t.name === params.name);
      if (!tool) return json(rpcError(msg.id, -32602, `Unknown tool: ${params.name}`));
      const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
      try {
        const data = await HANDLERS[tool.name](api, args);
        return done({ content: [{ type: "text", text: JSON.stringify(data ?? { ok: true }) }] });
      } catch (err) {
        // Erreur de l'outil (mot introuvable, mission vide…) : l'assistant lit le message et peut corriger.
        if (err instanceof ToolError || err.status) return done({ content: [{ type: "text", text: err.message }], isError: true });
        throw err;
      }
    }
    default:
      return json(rpcError(msg.id, -32601, `Method not found: ${msg.method}`));
  }
}
