import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// renderer/shelves.js is a plain page script: run it on its own and use what it defines.
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL("../renderer/shelves.js", import.meta.url), "utf8") + "\n;this.api = { sortLibrary, libraryShelves, playedLine };", ctx);
// Results come back from another realm: copy them into this one so deepEqual compares values, not prototypes.
const plain = (f) => (...a) => JSON.parse(JSON.stringify(f(...a)));
const [sortLibrary, libraryShelves, playedLine] = [ctx.api.sortLibrary, ctx.api.libraryShelves, ctx.api.playedLine].map(plain);
const titles = (xs) => xs.map((g) => g.title);
const lib = [
  { title: "Zelda", tags: ["Favorites"], lastPlayed: "2026-11-20T10:00:00Z", playMinutes: 30 },
  { title: "ape escape", tags: [], lastPlayed: "2026-11-29T10:00:00Z", playMinutes: 600 },
  { title: "Mario 64", tags: ["favorites", "Couch"], lastPlayed: null, setUpAt: "2026-11-25T10:00:00Z", playMinutes: 0 },
  { title: "Quest Game", tags: ["Favorites"], onDevice: true, lastPlayed: "2026-11-28T10:00:00Z" },
];

test("sorts by Recently Played, Most Played, Name and Size - Favorites always first", () => {
  assert.deepEqual(titles(sortLibrary(lib, "recent")), ["Quest Game", "Mario 64", "Zelda", "ape escape"]);
  assert.deepEqual(titles(sortLibrary(lib, "most")), ["Zelda", "Quest Game", "Mario 64", "ape escape"]);
  assert.deepEqual(titles(sortLibrary(lib, "name")), ["Mario 64", "Quest Game", "Zelda", "ape escape"]);
  const sized = lib.map((g, i) => ({ ...g, folder: `/g/${i}` }));
  assert.deepEqual(titles(sortLibrary(sized, "size", { "/g/0": 5, "/g/1": 900, "/g/2": 50, "/g/3": 1 })), ["Mario 64", "Zelda", "Quest Game", "ape escape"]);
  assert.deepEqual(titles(sortLibrary(lib.filter((g) => !g.tags.length), "size", {})), ["ape escape"]); // nothing measured yet: no crash
});

test("a tag chosen for Show As Shelf gets its own shelf, in any capitals, without device games", () => {
  const shelves = libraryShelves(lib, { shelfTags: ["Favorites"], sort: "name" });
  assert.deepEqual(shelves.map((s) => s.title), ["Recently Played", "Favorites", "All Games", "On Your Phones And Headsets"]);
  assert.deepEqual(titles(shelves[1].items), ["Mario 64", "Zelda"]);
  assert.deepEqual(titles(shelves[2].items), ["Mario 64", "Zelda", "ape escape"]); // Favorites first
  assert.deepEqual(titles(shelves[3].items), ["Quest Game"]);
  // Recently Played skips the newest (it's the Continue Playing card) and games never played.
  assert.deepEqual(titles(shelves[0].items), ["Quest Game", "Zelda"]);
});

test("with a tag filter on, no extra shelves; All Games says which tag", () => {
  const shelves = libraryShelves(lib.filter((g) => g.tags.includes("Couch")), { tag: "Couch", shelfTags: ["Favorites"] });
  assert.deepEqual(shelves.map((s) => s.title), ["Recently Played", "Tagged “Couch”", "On Your Phones And Headsets"]);
  assert.deepEqual(libraryShelves(lib).map((s) => s.title), ["Recently Played", "All Games", "On Your Phones And Headsets"]);
});

test("the play-time line on a card", () => {
  const now = new Date(2026, 10, 30, 12); // a Monday
  assert.deepEqual((playedLine({ playMinutes: 725, lastPlayed: new Date(2026, 10, 30, 9).toISOString() }, now)), ["12 Hours Played", "Last Played Today"]);
  assert.deepEqual((playedLine({ playMinutes: 61, lastPlayed: new Date(2026, 10, 29, 22).toISOString() }, now)), ["1 Hour Played", "Last Played Yesterday"]);
  assert.deepEqual((playedLine({ playMinutes: 1, lastPlayed: null }, now)), ["1 Minute Played"]);
  assert.deepEqual((playedLine({ playMinutes: 0 }, now)), []);
  const tue = playedLine({ playMinutes: 45, lastPlayed: new Date(2026, 10, 24, 20).toISOString() }, now)[1];
  assert.equal(tue, `Last Played ${new Date(2026, 10, 24).toLocaleDateString(undefined, { weekday: "long" })}`);
  assert.match(playedLine({ lastPlayed: new Date(2025, 0, 5).toISOString() }, now)[0], /2025/);
});
