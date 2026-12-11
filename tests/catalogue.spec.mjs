import { test, expect } from "@playwright/test";
import { signup } from "./helpers.mjs";

// Mots de départ partagés : rien n'est copié à l'inscription ; un mot n'entre dans le compte que quand le guide y touche.

/** Mots réellement copiés dans le compte (l'export montre aussi les mots de départ, avec un identifiant « c-… »). */
const exportWords = async (page) => (await (await page.request.get("/api/account/export")).json()).words.filter((w) => !w.id.startsWith("c-"));

test("inscription : les mots de départ sont visibles sans être copiés dans le compte", async ({ page }) => {
  await signup(page);
  const words = await (await page.request.get("/api/words")).json();
  expect(words.length).toBeGreaterThan(300);
  expect(words.every((w) => w.id.startsWith("c-"))).toBe(true);
  expect(words.find((w) => w.text === "la girafe").tags.length).toBeGreaterThan(0);
  expect(await exportWords(page)).toEqual([]);
});

test("modifier, enregistrer, supprimer et renommer un mot de départ", async ({ page }) => {
  await signup(page);
  const words = await (await page.request.get("/api/words")).json();
  const total = words.length;
  const [a, b, c, d] = words;

  // Tags : le mot est copié dans le compte et garde ses tags de départ.
  const patched = await (await page.request.patch(`/api/words/${a.id}`, { data: { tags: [...a.tags, "dictée 1"] } })).json();
  expect(patched.id).not.toBe(a.id);
  expect(patched.tags).toContain("dictée 1");
  // L'ancien identifiant mène toujours au même mot (la page peut encore l'avoir).
  const again = await (await page.request.patch(`/api/words/${a.id}`, { data: { silent: [0] } })).json();
  expect(again.id).toBe(patched.id);

  // Voix enregistrée puis relue avec l'identifiant de départ.
  const put = await page.request.put(`/api/words/${b.id}/audio`, { headers: { "Content-Type": "audio/mp4" }, data: Buffer.from("fake-audio") });
  expect(put.ok()).toBeTruthy();
  expect((await page.request.get(`/api/words/${b.id}/audio`)).status()).toBe(200);
  expect((await page.request.get(`/api/words/${c.id}/audio`)).status()).toBe(404);

  // Suppression d'un mot jamais touché, et renommage d'un mot copié : ni l'un ni l'autre ne revient.
  expect((await page.request.delete(`/api/words/${c.id}`)).ok()).toBeTruthy();
  const renamed = await (await page.request.patch(`/api/words/${d.id}`, { data: { text: "mot renommé" } })).json();
  expect(renamed.text).toBe("mot renommé");

  const after = await (await page.request.get("/api/words")).json();
  expect(after.length).toBe(total - 1);
  const texts = after.map((w) => w.text);
  expect(texts).not.toContain(c.text);
  expect(texts).not.toContain(d.text);
  expect(texts).toContain("mot renommé");
  expect(after.filter((w) => w.text === a.text)).toHaveLength(1);
  expect(after.find((w) => w.text === b.text).has_audio).toBe(true);
  expect((await exportWords(page)).length).toBe(3); // a, b et le mot renommé

  // Recréer un mot de départ supprimé : il revient, comme un mot du guide.
  const back = await (await page.request.post("/api/words", { data: { text: c.text } })).json();
  expect(back.created).toBe(true);
});

test("ajouter un mot qui existe déjà au départ : pas de doublon", async ({ page }) => {
  await signup(page);
  const words = await (await page.request.get("/api/words")).json();
  const girafe = words.find((w) => w.text === "la girafe");
  const res = await page.request.post("/api/words", { data: { text: "La  Girafe", tags: ["zoo"] } });
  expect(res.status()).toBe(200);
  const w = await res.json();
  expect(w.created).toBe(false);
  expect(w.tags).toEqual(expect.arrayContaining([...girafe.tags, "zoo"]));
  const after = await (await page.request.get("/api/words")).json();
  expect(after.filter((x) => x.text === "la girafe")).toHaveLength(1);
});

test("mission avec des mots de départ, et tag posé sur beaucoup de mots d'un coup", async ({ page }) => {
  await signup(page);
  const child = await (await page.request.post("/api/children", { data: { name: "Noé" } })).json();
  const words = await (await page.request.get("/api/words")).json();
  const picked = words.filter((w) => w.lang === "fr").slice(0, 150); // une mission garde une seule langue
  const res = await page.request.post("/api/sessions", { data: { child_id: child.id, word_ids: picked.map((w) => w.id), name: "Longue" } });
  expect(res.status()).toBe(201);
  const { id } = await res.json();
  const mission = await (await page.request.get(`/api/sessions/${id}`)).json();
  const ids = mission.lists.flatMap((l) => l.words.map((w) => w.id));
  expect(ids).toHaveLength(150);
  expect(ids.some((x) => x.startsWith("c-"))).toBe(false);
  expect(mission.lists[0].words[0].text).toBe(picked[0].text);

  const tag = await page.request.post("/api/words/tags", { data: { ids: words.slice(100, 250).map((w) => w.id), add: "révisions" } });
  expect((await tag.json()).count).toBe(150);
  const after = await (await page.request.get("/api/words")).json();
  expect(after.length).toBe(words.length);
  expect(after.filter((w) => w.tags.includes("révisions"))).toHaveLength(150);
  expect(after.find((w) => w.text === picked[0].text).session_count).toBe(1);
});
