import test from "node:test";
import assert from "node:assert/strict";
import { textureCategory, listMods } from "../src/gamebanana.js";
import { curatedPacks } from "../src/mods.js";

const answer = (body) => { const urls = []; return { urls, fetchImpl: async (u) => { urls.push(u); return { ok: true, json: async () => body }; } }; };

test("textureCategory finds the game's Textures section on GameBanana, or says there's none", async () => {
  const cats = [{ _idRow: 22568, _sName: "Models" }, { _idRow: 22569, _sName: "Textures" }, { _idRow: 9, _sName: "Texture Swaps (Legacy)" }];
  const a = answer(cats);
  assert.deepEqual(await textureCategory(16121, a), { id: 22569, name: "Textures" });
  assert.match(a.urls[0], /Mod\/Categories\?_idGameRow=16121/);
  assert.deepEqual(await textureCategory(1, answer([{ _idRow: 5, _sName: "HD Texture Packs" }])), { id: 5, name: "HD Texture Packs" });
  assert.equal(await textureCategory(1, answer([{ _idRow: 5, _sName: "Skins" }])), null);
});

test("listMods asks for one category when given one, else the whole game", async () => {
  const a = answer({ _aMetadata: { _nRecordCount: 0 }, _aRecords: [] });
  await listMods(16121, { category: 22569, fetchImpl: a.fetchImpl }); await listMods(16121, { fetchImpl: a.fetchImpl });
  assert.match(a.urls[0], /_aFilters%5BGeneric_Category%5D=22569&/); assert.doesNotMatch(a.urls[0], /Generic_Game/);
  assert.match(a.urls[1], /_aFilters%5BGeneric_Game%5D=16121&/);
});

test("curatedPacks: this game's picks, https links only, trimmed", () => {
  const doc = { "harbourmasters/shipwright": [
    { name: "HD Pack", page: "https://example.org/hd", url: "https://example.org/hd.o2r", by: "Someone" },
    { name: "Page only", page: "https://example.org/p" },
    { name: "Plain http", page: "http://example.org/x" },
    { name: "Bad url", page: "https://example.org/y", url: "javascript:alert(1)" },
    { page: "https://example.org/noname" },
  ] };
  assert.deepEqual(curatedPacks(doc, "HarbourMasters/Shipwright").map((p) => [p.name, p.url]), [["HD Pack", "https://example.org/hd.o2r"], ["Page only", null]]);
  assert.deepEqual(curatedPacks(doc, "x/y"), []);
  assert.deepEqual(curatedPacks(null, "x/y"), []);
});
