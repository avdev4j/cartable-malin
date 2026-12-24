/* The guide's children: pages, settings, access codes. */
import { takeAttempt } from "./auth.js";
import { dropUnusedVoices } from "./voices.js";
import { randomCode } from "./crypto.js";
import { body, cleanName, fail, json, underQuota } from "./http.js";
import { childApps, cleanAppId, ensureAppRow } from "./kid.js";
import { sessionPayload, stepParam } from "./missions.js";
import { DAILY, saveEval, saveResults } from "./results.js";
import { childHistory, childStats } from "./stats.js";

const MAX_CHILDREN = 60;

/** The guide's children: page, access code, statistics, today's missions, Playtime. */
export async function childrenRoute(request, seg, m, env, parent) {
  const db = env.DB;
  const pid = parent.id;
  if (seg.length === 1 && m === "GET") {
    const { results } = await db.prepare("SELECT id, name, avatar, settings, access_code FROM children WHERE parent_id = ? ORDER BY created_at").bind(pid).all();
    return json(results.map((c) => ({ ...childOut(c), access_code: c.access_code || null, family_code: parent.family_code })));
  }
  if (seg.length === 1 && m === "POST") {
    const b = await body(request);
    await underQuota(db, "SELECT COUNT(*) AS n FROM children WHERE parent_id = ?", pid, MAX_CHILDREN, "Tu ne peux pas ajouter plus de 60 enfants");
    const name = cleanName(b.name, "Le prénom");
    const avatar = cleanAvatar(b.avatar);
    const id = crypto.randomUUID();
    // Optional starting settings (otherwise the default ones).
    const settings = cleanSettings(b.settings);
    await db.prepare("INSERT INTO children (id, parent_id, name, avatar, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, pid, name, avatar, JSON.stringify(settings), Date.now()).run();
    return json({ id, name, avatar, settings, access_code: null }, 201);
  }
  if (seg.length === 3 && seg[2] === "history" && m === "GET") {
    const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    return json(await childHistory(db, child.id));
  }
  if (seg.length === 3 && seg[2] === "access" && (m === "POST" || m === "DELETE")) {
    const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    // New code (the old one stops working, and signed-in devices are signed out) or removal.
    let code = null;
    if (m === "POST") {
      const b = await body(request).catch(() => ({}));
      if (b && b.pictures) {
        // Picture code: 4 pictures out of 16, easier than a code to copy for a dys child.
        for (let i = 0; i < 20 && !code; i++) {
          const c = newPictureCode();
          if (!(await db.prepare("SELECT id FROM children WHERE parent_id = ? AND access_code = ?").bind(pid, c).first())) code = c;
        }
        if (!code) fail(503, "Réessaie dans un instant");
      } else if (b && b.code) {
        code = cleanAccessCode(b.code);
        // « IMG… »: form of the picture codes, drawn at random by the server. A chosen code can't take it.
        if (code.startsWith("IMG")) fail(400, "Choisis un code qui ne commence pas par IMG");
        // A code is only unique within the family: the "already used" answer says nothing about other guides.
        const taken = await db.prepare("SELECT id FROM children WHERE parent_id = ? AND access_code = ? AND id <> ?").bind(pid, code, child.id).first();
        if (taken) fail(409, "Ce code est déjà utilisé, choisis-en un autre");
      } else {
        code = newAccessCode();
      }
    }
    await db.batch([
      db.prepare("UPDATE children SET access_code = ? WHERE id = ?").bind(code, child.id),
      db.prepare("DELETE FROM kid_sessions WHERE child_id = ?").bind(child.id),
    ]);
    return json({ access_code: code, family_code: parent.family_code });
  }
  if (seg.length === 3 && seg[2] === "stats" && m === "DELETE") {
    // Reset: results, history and feelings. Sessions, words, settings and stickers stay.
    const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    await db.batch([
      db.prepare("DELETE FROM word_results WHERE child_id = ?").bind(child.id),
      db.prepare("DELETE FROM day_stats WHERE child_id = ?").bind(child.id),
      db.prepare("DELETE FROM plays WHERE child_id = ?").bind(child.id),
      db.prepare("DELETE FROM evals WHERE child_id = ?").bind(child.id),
      db.prepare("DELETE FROM word_boxes WHERE child_id = ?").bind(child.id),
      // Playtime: the counters start again from zero; the garden and the uninstalled apps stay.
      db.prepare("UPDATE child_apps SET opens = 0, items = 0 WHERE child_id = ?").bind(child.id),
    ]);
    return json({ ok: true });
  }
  if (seg.length === 3 && seg[2] === "advance" && m === "POST") {
    // To test today's mission: the child's reviews move forward by a day (or more).
    const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    const b = await body(request);
    const days = Math.max(1, Math.min(30, Number(b.days) | 0 || 1));
    await takeAttempt(env, "advance:" + pid, 30, 1440); // each call rewrites all the child's boxes
    await db.prepare("UPDATE word_boxes SET due_at = due_at - ? WHERE child_id = ?").bind(days * 86400000, child.id).run();
    return json({ ok: true, days });
  }
  if (DAILY[seg[2]]) {
    // Today's mission (words or sums) played from the guide's area.
    const child = await db.prepare("SELECT id, parent_id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    const s = await DAILY[seg[2]](db, child);
    if (seg.length === 3 && m === "GET") return json(await sessionPayload(db, s, "/api/words", stepParam(request)));
    if (seg[3] === "results" && m === "POST") return saveResults(db, s, await body(request));
    if (seg[3] === "eval" && m === "POST") return saveEval(db, s, await body(request));
  }
  if (seg[2] === "apps") {
    // Playtime as the guide sees it: apps uninstalled for this child and what they did in them.
    const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    if (seg.length === 3 && m === "GET") return json(await childApps(db, child.id));
    if (seg.length === 4 && m === "PUT") {
      const app = cleanAppId(seg[3]);
      const b = await body(request);
      await ensureAppRow(db, child.id, app);
      await db.prepare("UPDATE child_apps SET off = ? WHERE child_id = ? AND app_id = ?").bind(b && b.off ? 1 : 0, child.id, app).run();
      return json({ ok: true });
    }
  }
  if (seg.length === 3 && seg[2] === "stats" && m === "GET") {
    const child = await db.prepare("SELECT id, name, avatar, synced_at, json_extract(settings, '$.mirror_colors') AS mirror_colors FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    child.mirror_colors = child.mirror_colors !== 0;
    return json(await childStats(db, child));
  }
  if (seg.length === 2) {
    const child = await db.prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?").bind(seg[1], pid).first();
    if (!child) fail(404, "Enfant introuvable");
    if (m === "PATCH") {
      const b = await body(request);
      if (b.name !== undefined) await db.prepare("UPDATE children SET name = ? WHERE id = ?").bind(cleanName(b.name, "Le prénom"), seg[1]).run();
      if (b.avatar !== undefined) await db.prepare("UPDATE children SET avatar = ? WHERE id = ?").bind(cleanAvatar(b.avatar), seg[1]).run();
      if (b.settings !== undefined) await db.prepare("UPDATE children SET settings = ? WHERE id = ?").bind(JSON.stringify(cleanSettings(b.settings)), seg[1]).run();
      return json({ ok: true });
    }
    if (m === "DELETE") {
      const sessions = await db.prepare("SELECT id FROM sessions WHERE child_id = ?").bind(seg[1]).all();
      const ops = [db.prepare("DELETE FROM word_boxes WHERE child_id = ?").bind(seg[1])];
      ops.push(db.prepare("DELETE FROM sessions WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM word_results WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM evals WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM day_stats WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM plays WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM play_days WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM kid_sessions WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM child_apps WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM kid_sends WHERE child_id = ?").bind(seg[1]));
      ops.push(db.prepare("DELETE FROM children WHERE id = ?").bind(seg[1]));
      await db.batch(ops);
      await dropUnusedVoices(db, pid);
      return json({ ok: true });
    }
  }
  fail(404, "Route inconnue");
}

const SETTINGS_DEFAULTS = {
  font: "andika",          // andika | opendyslexic | lexend
  size: "normal",          // normal | large | xlarge
  theme: "cream",          // cream | pastel | white | contrast
  sounds: true,            // small sounds of the game
  mirror_colors: true,     // b/d/p/q… in colour
  syllables: true,         // coloured syllables
  graphemes: false,        // sound blocks: arc under « ou », « ch »…, the mission's sound in colour
  spacing: false,          // more widely spaced letters
  pace: "auto",            // auto: next word by itself | manual: the child taps "Next word"
  calm: false,             // calm mode: no confetti, no error sound, less animation
  read_aloud: false,       // instructions and encouragement read aloud
  lowercase: false,        // words all in lowercase (no capital at the start)
  short_series: false,     // sets of 5 words instead of 10 (more frequent breaks)
  lang: null,              // the child's interface language: fr | en (null: the device's)
};
export function cleanSettings(v) {
  const o = typeof v === "object" && v ? v : {};
  const pick = (k, allowed) => (allowed.includes(o[k]) ? o[k] : SETTINGS_DEFAULTS[k]);
  const bool = (k) => (typeof o[k] === "boolean" ? o[k] : SETTINGS_DEFAULTS[k]);
  return {
    font: pick("font", ["andika", "opendyslexic", "lexend"]),
    size: pick("size", ["normal", "large", "xlarge"]),
    theme: pick("theme", ["cream", "pastel", "white", "contrast"]),
    sounds: bool("sounds"),
    mirror_colors: bool("mirror_colors"),
    syllables: bool("syllables"),
    graphemes: bool("graphemes"),
    spacing: bool("spacing"),
    pace: pick("pace", ["auto", "manual"]),
    calm: bool("calm"),
    read_aloud: bool("read_aloud"),
    lowercase: bool("lowercase"),
    short_series: bool("short_series"),
    lang: pick("lang", ["fr", "en"]),
  };
}
export function childOut(c) {
  let settings = {};
  try { settings = JSON.parse(c.settings || "{}"); } catch (_) { /* defaults */ }
  return { id: c.id, name: c.name, avatar: c.avatar, settings: cleanSettings(settings) };
}

function newAccessCode() {
  return randomCode(8);
}

const PICTURE_ALPHABET = "ABCDEFGHJKMNPRST"; // one letter per picture (16 pictures on the app side)
/** Picture code: "IMG" followed by 5 letters, one per picture tapped. */
const PICTURE_COUNT = 5;
export function newPictureCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(PICTURE_COUNT));
  return "IMG" + [...bytes].map((b) => PICTURE_ALPHABET[b % 16]).join("");
}

/** Code picked by the guide: 6 to 20 letters or digits, without accents or spaces, in capitals. */
function cleanAccessCode(v) {
  const code = normCode(v);
  if (code.length < 6) fail(400, "Le code doit faire au moins 6 lettres ou chiffres");
  if (code.length > 20) fail(400, "Le code doit faire au plus 20 caractères");
  return code;
}
export const normCode = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Family code: 10 random characters, one per guide. It names the family, the child's code does the rest. */
export const FAMILY_LEN = 10;
export function newFamilyCode() {
  return randomCode(FAMILY_LEN);
}
function cleanAvatar(v) {
  const s = String(v || "🦊").trim();
  return [...s].slice(0, 2).join("") || "🦊";
}
