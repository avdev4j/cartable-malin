/* The guide's voice for texts to read: one recording per page.
 * It is stored under the fingerprint of the page's text. If the guide changes the page, the old voice no longer matches and is not played;
 * a mission copied for another child keeps the voices without taking the space twice. */
import { CHUNKS, pageKey, readPages } from "../public/js/sentence.js";
import { audioHeaders, readAudio, withRange } from "./audio.js";
import { fail, json } from "./http.js";

const isKey = (key) => /^[0-9a-f]{8}-\d{1,5}$/.test(String(key || ""));

/** Versions of a guide's voices, per page: all of them, or those of one text. */
export async function pageVoices(db, pid, pages = null) {
  const { results } = await db.prepare("SELECT key, v FROM read_voices WHERE parent_id = ?1 AND (?2 IS NULL OR key IN (SELECT value FROM json_each(?2)))")
    .bind(pid, pages && JSON.stringify(pages.map(pageKey))).all();
  return Object.fromEntries(results.map((r) => [r.key, r.v]));
}

export async function pageAudio(request, db, pid, key) {
  const row = isKey(key) ? await db.prepare("SELECT audio, audio_type FROM read_voices WHERE parent_id = ? AND key = ?").bind(pid, key).first() : null;
  if (!row) fail(404, "Pas d'enregistrement");
  return withRange(request, new Response(new Uint8Array(row.audio), { headers: audioHeaders(row.audio_type) }));
}

export async function voicesRoute(request, seg, m, env, parent) {
  const db = env.DB, pid = parent.id, key = seg[1];
  if (seg.length === 1 && m === "GET") return json(await pageVoices(db, pid));
  if (!isKey(key) || seg[2] !== "audio") fail(404, "Route inconnue");
  if (m === "GET") return pageAudio(request, db, pid, key);
  if (m === "PUT") {
    const { buf, type } = await readAudio(request, db, pid, { page: key });
    // The version is the time: a voice deleted then recorded again never has the address of the old one, kept by the devices.
    const v = Date.now();
    await db.prepare(`INSERT INTO read_voices (parent_id, key, audio, audio_type, v) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(parent_id, key) DO UPDATE SET audio = excluded.audio, audio_type = excluded.audio_type, v = excluded.v`)
      .bind(pid, key, buf, type, v).run();
    return json({ ok: true, audio_v: v });
  }
  if (m === "DELETE") {
    await db.prepare("DELETE FROM read_voices WHERE parent_id = ? AND key = ?").bind(pid, key).run();
    return json({ ok: true });
  }
  fail(404, "Route inconnue");
}

/** After a text is changed or deleted: deletes the voices of the pages that are no longer in any mission (however the text is split). */
export async function dropUnusedVoices(db, pid) {
  const kept = await db.prepare("SELECT key FROM read_voices WHERE parent_id = ?").bind(pid).all();
  if (!kept.results.length) return;
  const { results } = await db.prepare("SELECT config FROM sessions WHERE parent_id = ? AND kind = 'read'").bind(pid).all();
  const used = new Set(results.flatMap((s) => { const { text } = JSON.parse(s.config || "{}"); return CHUNKS.flatMap((c) => readPages(text, c).map(pageKey)); }));
  const old = kept.results.map((r) => r.key).filter((k) => !used.has(k));
  if (old.length) await db.prepare("DELETE FROM read_voices WHERE parent_id = ? AND key IN (SELECT value FROM json_each(?))").bind(pid, JSON.stringify(old)).run();
}
