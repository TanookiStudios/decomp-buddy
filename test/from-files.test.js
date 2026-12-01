// The bulk data passes take their answers from a file (--from), so they can be made by helper agents: each still
// validates what it reads and honors --dry-run. Run against a throwaway copy of the data folder, never the live one.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

function site(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-from-")), dir = path.join(root, "public", "decomp-buddy");
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, v] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), JSON.stringify(v));
  return { root, read: (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), answers: (v) => { const f = path.join(root, "answers.json"); fs.writeFileSync(f, JSON.stringify(v)); return f; } };
}
// No network: a fetch would fail loudly instead of quietly reaching the internet.
const run = (script, args) => execFileSync("node", ["--import", "data:text/javascript,globalThis.fetch=()=>{throw new Error(\"network used\")}", script, ...args],
  { encoding: "utf8", env: { ...process.env, GITHUB_TOKEN: "", PATH: process.env.PATH } });

test("progress --from: valid numbers land on the entry, bad ones are skipped, other fields kept; --dry-run writes nothing", () => {
  const s = site({ "waiting.json": { games: [{ repo: "A/One", title: "One", boxartUrl: "art.png" }, { repo: "b/two", title: "Two", progress: { percent: 1, source: "https://x" } }, { repo: "c/three", title: "Three" }] } });
  const f = s.answers({ "a/one": { percent: 62.54, source: "https://decomp.dev/a/one" }, "b/two": null, "c/three": { percent: 140, source: "https://x" }, "z/none": { percent: 5, source: "https://x" } });
  assert.match(run("scripts/progress.mjs", ["--site", s.root, "--from", f, "--dry-run"]), /1 of 3 .*dry run/s);
  assert.equal(s.read("waiting.json").games[1].progress.percent, 1);
  const out = run("scripts/progress.mjs", ["--site", s.root, "--from", f]);
  assert.match(out, /2 entries skipped/);
  assert.deepEqual(s.read("waiting.json").games, [{ repo: "A/One", title: "One", boxartUrl: "art.png", progress: { percent: 62.5, source: "https://decomp.dev/a/one" } }, { repo: "b/two", title: "Two" }, { repo: "c/three", title: "Three" }]);
});

test("claims --from: still validated (HTML refused), catalog repos only, needs no GitHub token", () => {
  const s = site({ "catalog.json": { games: [{ repo: "Dev/Game", host: "github" }, { repo: "x/bad", host: "github" }] } });
  const sha = "a".repeat(40), f = s.answers({ "dev/game": { text: JSON.stringify({ title: "Real Name" }), sha }, "x/bad": { text: JSON.stringify({ description: "<b>hi</b>" }), sha }, "not/listed": { text: "{}", sha } });
  assert.match(run("scripts/claims.mjs", ["--site", s.root, "--from", f, "--dry-run"]), /1 verified .*2 file\(s\) rejected.*dry run/s);
  assert.equal(fs.existsSync(path.join(s.root, "public/decomp-buddy/claims.json")), false);
  run("scripts/claims.mjs", ["--site", s.root, "--from", f]);
  assert.deepEqual(Object.keys(s.read("claims.json").claims), ["dev/game"]);
  assert.equal(s.read("claims.json").claims["dev/game"].title, "Real Name");
});

test("features discord --from: the README's own invite only; a claimed invite not in it is skipped", () => {
  const s = site({ "plans.json": { plans: { "github:Dev/Game": { targets: {} }, "github:x/y": { targets: {} }, "github:q/r": { targets: {}, facts: { discord: "https://discord.gg/keep" } } } } });
  const f = s.answers({ "dev/game": "Chat: https://discord.gg/Abc123", "x/y": { readme: "no invite here", invite: "https://discord.gg/fake" } });
  assert.match(run("scripts/features.mjs", ["discord", "--site", s.root, "--from", f, "--dry-run"]), /1 of 3 READMEs.*1 skipped.*dry run/s);
  run("scripts/features.mjs", ["discord", "--site", s.root, "--from", f]);
  const p = s.read("plans.json").plans;
  assert.equal(p["github:Dev/Game"].facts.discord, "https://discord.gg/Abc123");
  assert.equal(p["github:x/y"].facts, undefined);
  assert.equal(p["github:q/r"].facts.discord, "https://discord.gg/keep"); // not in the file: kept
});

test("winners --from: the site's answer goes through the same rules", () => {
  const s = site({ "catalog.json": { games: [{ id: "github:a/b", title: "A Game" }] } });
  const f = s.answers({ ok: true, month: "2020-01", total: 12, standings: [{ game: "github:a/b", votes: 8 }, { game: "github:c/d", votes: 4 }] });
  assert.match(run("scripts/winners.mjs", ["--site", s.root, "--month", "2020-01", "--from", f, "--dry-run"]), /A Game with 8 of 12.*dry run/s);
  run("scripts/winners.mjs", ["--site", s.root, "--month", "2020-01", "--from", f]);
  assert.deepEqual(s.read("winners.json").months, [{ month: "2020-01", game: "github:a/b", title: "A Game", votes: 8, total: 12 }]);
  const few = s.answers({ ok: true, month: "2020-02", total: 9, standings: [{ game: "github:a/b", votes: 9 }] });
  assert.match(run("scripts/winners.mjs", ["--site", s.root, "--month", "2020-02", "--from", few]), /nothing to write .*under 10/);
  const junk = s.answers({ ok: true, month: "2020-03", total: 20, standings: [{ game: "<script>", votes: 20 }] });
  assert.match(run("scripts/winners.mjs", ["--site", s.root, "--month", "2020-03", "--from", junk]), /isn't a catalog game id/);
});
