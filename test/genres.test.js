import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { genreKey, cleanGenres, genresFor, GENRES } from "../src/genres.js";

test("every port of a game shares one key; the console keeps two games apart", () => {
  assert.equal(genreKey("Crash Team Racing (OCTR)", "PlayStation"), genreKey("Crash Team Racing", "PlayStation"));
  assert.notEqual(genreKey("Sonic", "Mega Drive"), genreKey("Sonic", "Game Gear"));
});
test("answers are cut to two genres from the list, spelled the list's way", () => {
  assert.deepEqual(cleanGenres(["platformer", "ACTION", "Racing"]), ["Platformer", "Action"]);
  assert.deepEqual(cleanGenres(["beat em up"]), ["Beat 'Em Up"]);
  assert.deepEqual(cleanGenres("unknown"), []);
  assert.deepEqual(cleanGenres(["Metroidvania"]), []);
  assert.equal(GENRES.length, 14);
});
test("a hand correction beats the cached answer; never asked is null", () => {
  const k = genreKey("Mario Kart 64", "Nintendo 64");
  assert.deepEqual(genresFor("Mario Kart 64", "Nintendo 64", { [k]: ["Party"] }, { [k]: ["Racing"] }), ["Racing"]);
  assert.deepEqual(genresFor("Mario Kart 64", "Nintendo 64", { [k]: ["Racing"] }), ["Racing"]);
  assert.equal(genresFor("Zelda", "Nintendo 64", {}), null);
});
test("scripts/genres.mjs: prep lists the unasked games, --from takes answers, --dry-run writes nothing", () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "genres-")), data = path.join(site, "public", "decomp-buddy"), home = fs.mkdtempSync(path.join(os.tmpdir(), "genres-home-"));
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, "catalog.json"), JSON.stringify({ games: [{ title: "Mario Kart 64", console: "Nintendo 64" }, { title: "Mario Kart 64 (Other)", console: "Nintendo 64" }, { title: "Doom", console: "PC (Windows)" }] }));
  const run = (...a) => execFileSync("node", ["scripts/genres.mjs", ...a, "--site", site], { encoding: "utf8", env: { ...process.env, HOME: home, ANTHROPIC_API_KEY: "" } });
  assert.match(run("prep"), /2 game\(s\) to answer/);
  const pending = JSON.parse(fs.readFileSync(path.join(home, ".decomp-buddy-genres", "pending.json"), "utf8")).map((g) => g.key);
  const answers = path.join(home, "a.json"); fs.writeFileSync(answers, JSON.stringify({ [pending[0]]: ["racing", "party"], [pending[1]]: ["Shooter"], "nope|Nowhere": ["Racing"] }));
  const out = run("--from", answers, "--dry-run");
  assert.match(out, /Racing: 1/); assert.match(out, /1 answer\(s\) for keys not in the catalog/); assert.match(out, /Mario Kart 64 \(Nintendo 64\) -> Racing, Party/);
  assert.ok(!fs.existsSync(path.join(data, "genres.json")));
  run("--from", answers);
  const saved = JSON.parse(fs.readFileSync(path.join(data, "genres.json"), "utf8")).genres;
  assert.deepEqual(saved[genreKey("Doom", "PC (Windows)")], ["Shooter"]);
  assert.match(run("prep"), /0 game\(s\) to answer/);
  assert.throws(() => run(), (e) => /no ANTHROPIC_API_KEY/.test(e.stdout));
});
