import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { playableFromLibrary, almostFromLibrary } from "../src/romindex.js";

test("Game File Finder: games whose own files are all in the library, collections by game, BIOS ignored", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gff-"));
  const oot = path.join(d, "oot.z64"), mm = path.join(d, "mm.z64");
  fs.writeFileSync(oot, "x"); fs.writeFileSync(mm, "y");
  const idx = { files: { [oot]: { sha1: "aaa" }, [mm]: { sha1: "bbb" }, [path.join(d, "gone.z64")]: { sha1: "ccc" } } };
  const game = (title, sha1, extra = []) => ({ game_title: title, game_files: [{ label: title, kind: "game", expected_hashes: [{ algo: "sha1", value: sha1 }] }, ...extra] });
  const published = { plans: {
    "github:a/soh": { targets: { windows: { games: [game("Ocarina of Time", "AAA", [{ label: "BIOS", kind: "bios", expected_filename: "bios.bin" }])] } } },
    "github:b/two": { targets: { windows: { games: [game("Majora's Mask", "bbb"), game("Other Game", "zzz")] } } },
    "github:c/missing": { targets: { windows: { games: [game("Missing", "ccc")] } } },   // its file was deleted
    "github:d/nofiles": { targets: { windows: { games: [{ game_title: "Free Game", game_files: [] }] } } },
    "github:e/maconly": { targets: { "macos-arm64": { games: [game("Mac Only", "aaa")] } } },
  } };
  const got = playableFromLibrary(published, idx, "windows");
  assert.deepEqual(got.map((g) => g.id), ["github:a/soh", "github:b/two#majora-s-mask"]);
  assert.equal(got[0].files[0].file, "oot.z64");
  assert.deepEqual(playableFromLibrary(published, idx, "macos-x64").map((g) => g.id), ["github:e/maconly"]);   // Intel Mac reads the Apple Silicon plan
  assert.deepEqual(playableFromLibrary(published, { files: {} }, "windows"), []);
});

test("Almost Ready: some but not all of a game's own files found, with the plan's labels for what's missing", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gfa-"));
  const d1 = path.join(d, "disc1.cue"), solo = path.join(d, "solo.z64");
  fs.writeFileSync(d1, "1"); fs.writeFileSync(solo, "s");
  const idx = { files: { [d1]: { sha1: "d1" }, [solo]: { sha1: "so" } } };
  const f = (label, sha1, kind = "game") => ({ label, kind, expected_hashes: [{ algo: "sha1", value: sha1 }] });
  const published = { plans: {
    "github:a/twodisc": { targets: { windows: { games: [{ game_title: "Two Discs", game_files: [f("Disc 1", "d1"), f("Disc 2", "d2"), f("BIOS", "nope", "bios")] }] } } },
    "github:b/solo": { targets: { windows: { games: [{ game_title: "Solo", game_files: [f("ROM", "so")] }] } } },          // all there: ready, not almost
    "github:c/none": { targets: { windows: { games: [{ game_title: "None", game_files: [f("A", "x1"), f("B", "x2")] }] } } }, // nothing found: not almost
    "github:d/nolabel": { targets: { windows: { games: [{ game_title: "No Label", game_files: [f("Main", "so"), { kind: "game", expected_filename: "extra.bin" }] }] } } },
  } };
  const got = almostFromLibrary(published, idx, "windows");
  assert.deepEqual(got.map((g) => g.id), ["github:a/twodisc", "github:d/nolabel"]);
  assert.deepEqual(got[0].missing, ["Disc 2"]);                                    // the BIOS never counts as missing
  assert.deepEqual(got[0].files, [{ label: "Disc 1", file: "disc1.cue", why: "sha1 matches the published hash" }]);
  assert.deepEqual(got[1].missing, ["A game file"]);
  assert.deepEqual(playableFromLibrary(published, idx, "windows").map((g) => g.id), ["github:b/solo"]);
  assert.deepEqual(almostFromLibrary(published, { files: {} }, "windows"), []);
});
