import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFix } from "../src/fixes.js";

const readme = "# Game\nThe whole game runs, both discs.\n\nLinux, including Steam Deck (add it to Steam).\n\n- **Up to 8× resolution** at any window size.\nIt has a level editor.";
const facts = { completeness: "partial", completeness_quote: "An early stretch.", steam_deck: "none", deck_quote: "", features: { fps60: "60 fps" }, save_paths: [], controller_notes: [] };
test("Fix My Listing: applied only when the quote is in the README and says that", () => {
  const a = applyFix(facts, { field: "completeness", value: "playable", quote: "The whole game runs, both discs." }, readme);
  assert.equal(a.result, "applied"); assert.equal(a.facts.completeness, "playable"); assert.equal(a.facts.fixed.completeness.quote, "The whole game runs, both discs.");
  assert.equal(applyFix(facts, { field: "steam_deck", value: "works", quote: "Linux, including Steam Deck (add it to Steam)." }, readme).facts.steam_deck, "works");
  assert.match(applyFix(facts, { field: "completeness", value: "playable", quote: "Plays perfectly from start to finish." }, readme).result, /isn't in the project's README/);
  assert.match(applyFix(facts, { field: "steam_deck", value: "works", quote: "The whole game runs, both discs." }, readme).result, /doesn't say anything about Steam Deck/);
  assert.deepEqual(applyFix(facts, { field: "feature:hd", value: "yes", quote: "Up to 8× resolution at any window size." }, readme).facts.features.hd, "Up to 8× resolution at any window size.");
  assert.match(applyFix(facts, { field: "feature:raytracing", value: "yes", quote: "It has a level editor." }, readme).result, /doesn't mention Ray Tracing/);
  const off = applyFix(facts, { field: "feature:fps60", value: "no", quote: "It has a level editor." }, readme);
  assert.equal(off.facts.features.fps60, undefined); assert.equal(facts.features.fps60, "60 fps", "the original isn't changed");
});
