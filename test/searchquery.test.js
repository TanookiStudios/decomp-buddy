import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuery } from "../src/searchquery.js";
import { CONSOLE_NICKNAMES, CONSOLE_NAMES } from "../src/renames.js";

const p = (q) => parseQuery(q, CONSOLE_NICKNAMES);
test("feature words and console nicknames come out of the search; the rest stays as title words", () => {
  const table = [
    ["60 fps n64", { features: ["fps60"], console: "Nintendo 64", words: [] }],
    ["mario 64", { features: [], console: "", words: ["mario", "64"] }],
    ["zelda widescreen co-op", { features: ["widescreen", "coop"], console: "", words: ["zelda"] }],
    ["PS2 online", { features: ["online"], console: "PlayStation 2", words: [] }],
    ["playstation 2 racing", { features: [], console: "PlayStation 2", words: ["racing"] }],
    ["gba pokémon", { features: [], console: "Game Boy Advance", words: ["pokemon"] }],
    ["light gun arcade", { features: ["lightgun"], console: "", words: ["arcade"] }],
    ["Wind Waker HD", { features: ["hd"], console: "", words: ["wind", "waker"] }],
    ["sonic 60fps genesis mods", { features: ["fps60", "mods"], console: "Mega Drive", words: ["sonic"] }],
    ["", { features: [], console: "", words: [] }],
  ];
  for (const [q, want] of table) assert.deepEqual(p(q), want, q);
});
test("only the first console counts; a second stays a word", () => {
  assert.deepEqual(p("n64 snes"), { features: [], console: "Nintendo 64", words: ["snes"] });
});
test("every nickname points at a real console name", () => {
  for (const [k, v] of Object.entries(CONSOLE_NICKNAMES)) assert.ok(CONSOLE_NAMES.includes(v), `${k} -> ${v}`);
});
