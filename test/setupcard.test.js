import { test } from "node:test";
import assert from "node:assert/strict";
import { setupCard } from "../src/setupcard.js";

test("How To Set Up: this computer's steps first, the right game of a collection, nothing for an unsupported build", () => {
  const game = (t, over = {}) => ({ game_title: t, build: { method: "release" }, game_files: [{ label: `${t} ROM`, description: "Your own copy." }], first_run: ["Open it.", ""], ...over });
  const entry = { targets: { windows: { games: [game("Zelda"), game("Mario")] }, linux: { games: [game("Zelda", { first_run: ["Linux way."] })] }, vita: { games: [game("Zelda", { build: { method: "unsupported" } })] } } };
  const linux = setupCard(entry, { target: "linux" });
  assert.deepEqual({ target: linux.target, files: linux.files, steps: linux.steps }, { target: "linux", files: [{ label: "Zelda ROM", description: "Your own copy." }], steps: ["Linux way."] });
  assert.equal(setupCard(entry, { target: "macos-x64" }).target, "windows");                 // no steps for that computer: Windows'
  assert.equal(setupCard(entry, { gameTitle: "mario" }).files[0].label, "Mario ROM");
  assert.equal(setupCard({ targets: { vita: entry.targets.vita } }), null);
  assert.equal(setupCard(null), null);
});

test("Easy Setup says why not, in plain words; size and saves come along", async () => {
  const { easyWhy } = await import("../src/setupcard.js");
  const disc = (n) => ({ kind: "game", how_provided: "folder", drop_into: ".", label: `Xenogears disc ${n} image` });
  assert.deepEqual(easyWhy({ build: { method: "release" }, game_files: [disc(1), disc(2)], first_run: ["a", "b"] }).ok, true);
  const no = easyWhy({ build: { method: "source" }, game_files: [{ kind: "bios", label: "BIOS" }, { kind: "game", how_provided: "folder", drop_into: "data", label: "Game files" }], first_run: ["1", "2", "3", "4"] });
  assert.equal(no.ok, false);
  assert.deepEqual(no.why, ["it's built from its source code on your computer", "it needs 2 different files of yours", "it needs a system file (like a BIOS) as well as the game", "it has 4 steps the first time it starts"]);
  assert.match(easyWhy({ build: { method: "release" }, game_files: [{ kind: "game", how_provided: "folder", drop_into: "assets", label: "Game ROM" }] }).why[0], /particular place/);
  const card = setupCard({ facts: { save_paths: [{ platform: "any", path: "saves/" }] }, targets: { windows: { games: [{ game_title: "X", build: { method: "release", scanned: { size: 1234 } }, game_files: [], first_run: [] }] } } }, { target: "windows" });
  assert.equal(card.size, 1234); assert.deepEqual(card.saves, [{ platform: "any", path: "saves/" }]); assert.equal(card.easy.ok, true);
});
