import { test } from "node:test";
import assert from "node:assert/strict";
import { pickGames } from "../src/pick.js";

const g = (title, console, facts = {}, platforms = ["Windows"]) => ({ id: title, title, console, platforms, facts });
const games = [
  g("Mario Kart 64", "Nintendo 64", { completeness: "playable", features: { coop: "q", widescreen: "q" } }),
  g("Mario Kart 64 (Other Port)", "Nintendo 64", { completeness: "mostly", features: { coop: "q" } }),
  g("Zelda", "Nintendo 64", { completeness: "playable", features: { hd: "q" } }, ["Windows", "Linux"]),
  g("Sonic", "Sega Genesis", { completeness: "partial", features: { online: "q" } }),
  g("Unfinished", "Nintendo 64", { completeness: "wip", features: { coop: "q" } }),
];
const first = () => 0;

test("all three answers are respected", () => {
  assert.deepEqual(pickGames(games, { console: "Nintendo 64", how: "together", matters: "looks" }, { rand: first }).picks.map((x) => x.title), ["Mario Kart 64"]);
  assert.deepEqual(pickGames(games, { how: "online" }, { rand: first }).picks.map((x) => x.title), ["Sonic"]);
  assert.deepEqual(pickGames(games, { matters: "deck" }, { rand: first }).picks.map((x) => x.title), ["Zelda"]);
});
test("never a game that isn't playable yet, never two ports of one game", () => {
  const r = pickGames(games, { console: "Nintendo 64", how: "together" }, { rand: first, n: 3 });
  assert.ok(!r.picks.some((x) => x.title === "Unfinished"));
  assert.equal(r.picks.filter((x) => x.title.startsWith("Mario Kart 64")).length, 1);
});
test("when nothing fits everything, it lets go of the last answer and says so", () => {
  const r = pickGames(games, { console: "Sega Genesis", how: "online", matters: "complete" }, { rand: first });
  assert.equal(r.relaxed, true); assert.equal(r.picks[0].title, "Sonic");
  assert.equal(pickGames(games, { console: "Nintendo 64" }, { rand: first }).relaxed, false);
});

test("dailyPick: the same game for a date, every time, on three pinned dates", async () => {
  const { dailyPick } = await import("../src/pick.js");
  const d = (id, extra = {}) => ({ id, title: id, console: "N64", iconUrl: "x", scan: { at: "2026-01-01" }, facts: { completeness: "playable", completeness_quote: "Fully playable from start to end." }, ...extra });
  const pool = ["a", "b", "c", "d", "e", "f", "g"].map((i) => d(i));
  const junk = [d("wip", { facts: { completeness: "wip", completeness_quote: "Fully playable from start to end." } }), d("noart", { iconUrl: null }), d("unscanned", { scan: null }),
    d("flagged", { scan: { at: "x", flagged: true } }), d("noquote", { facts: { completeness: "playable" } })];
  const games = [...junk, ...pool].reverse(); // catalog order doesn't matter
  assert.equal(dailyPick(games, "2026-11-30").game.id, "g");
  assert.equal(dailyPick(games, "2026-12-01").game.id, "a");
  assert.equal(dailyPick(games, "2027-01-15").game.id, "f");
  assert.deepEqual(dailyPick(games, "2026-11-30").why, ["Fully playable from start to end."]);
  const ok = new Set(pool.map((x) => x.id));
  for (let i = 1; i <= 200; i++) assert.ok(ok.has(dailyPick(games, `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`).game.id));
  assert.equal(dailyPick(junk, "2026-11-30"), null);
  // The public catalog spells its quote completenessQuote; feature quotes count too.
  assert.deepEqual(dailyPick([{ id: "p", iconUrl: "x", scan: { at: "x" }, facts: { completeness: "mostly", features: { fps60: "Runs at a smooth 60 FPS now." } } }], "2026-11-30").why, ["Runs at a smooth 60 FPS now."]);
});
