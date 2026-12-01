import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { learnSaves, nameHints } from "../src/savelearn.js";
import { mapSavePaths } from "../src/savesync.js";
import { savePathsFor } from "../src/saves.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "db-learn-"));
const put = (p, body = "x", ago = 0) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); if (ago) { const t = new Date(Date.now() - ago); fs.utimesSync(p, t, t); } };
const HOUR = 3600_000;

test("nameHints: titles, repos and program names, with the port words taken off", () => {
  const h = nameHints("Zelda64Recomp/Zelda64Recomp", "soh.exe", "Ship of Harkinian");
  assert.ok(h.includes("zelda64recomp") && h.includes("zelda64") && h.includes("shipofharkinian"));
  assert.ok(!h.includes("soh"), "too short to trust");
});

test("learnSaves: a save folder in the game folder, a save file beside the program, nothing old or not a save", () => {
  const game = tmp(), home = tmp(), since = Date.now() - 60_000;
  put(path.join(game, "saves", "slot1", "file.bin"));
  put(path.join(game, "sm64_save_file.bin"));
  put(path.join(game, "old_save.bin"), "x", HOUR);          // from before this session
  put(path.join(game, "logs", "save_1.dat"));                // in a log folder, not a save
  put(path.join(game, "shadercache", "save_pipeline.bin"));  // a cache
  put(path.join(game, "config.ini"));                        // settings
  put(path.join(game, "Saves Backup", "2026 save.zip"));     // Decomp Buddy's own backups
  const got = learnSaves({ gameDir: game, since, names: ["Mario"], home, roots: [] });
  assert.deepEqual(got.map((p) => p.path).sort(), ["./saves", "./sm64_save_file.bin"]);
  assert.ok(got.every((p) => p.platform === "any"));
});

test("learnSaves: a folder named after the game in AppData, two levels down too; other programs' folders are left alone", () => {
  // The folders are made first and the session starts after, so only their names can pick them.
  const game = tmp(), home = tmp(), roaming = path.join(home, "AppData", "Roaming"), since = Date.now() + 10_000, later = -20_000;
  put(path.join(roaming, "Zelda64Recompiled", "saves", "mm.bin"), "x", later);
  put(path.join(roaming, "Zelda64Recompiled", "config.json"), "x", later);
  put(path.join(roaming, "SomeStudio", "Starship", "Save1.sav"), "x", later);
  put(path.join(roaming, "SomeBrowser", "Profile", "save_session.json"), "x", later); // written now, but not the game's folder
  const got = learnSaves({ gameDir: game, since, names: ["Zelda64Recomp/Zelda64Recomp", "Starship"], home, platform: "windows", roots: [roaming] });
  assert.deepEqual(got.map((p) => p.path).sort(), [path.join("~", "AppData", "Roaming", "SomeStudio", "Starship", "Save1.sav"), path.join("~", "AppData", "Roaming", "Zelda64Recompiled", "saves")].sort());
  assert.ok(got.every((p) => p.platform === "windows"));
  // What's learned reads back through the same path as a README's save folders.
  const back = savePathsFor({ save_paths: got }, { gameDir: game, home, platform: "windows" });
  assert.ok(back.every((p) => fs.existsSync(p.path)), "every learned path resolves to the real folder or file");
});

test("learnSaves: a folder the game made during play counts even when its name doesn't match", () => {
  const game = tmp(), home = tmp(), share = path.join(home, ".local", "share"), since = Date.now() - 60_000;
  put(path.join(share, "hmf", "savedata", "0.dat"));
  assert.deepEqual(learnSaves({ gameDir: game, since, names: ["Super Metroid"], home, platform: "linux", roots: [share] }).map((p) => p.path), [path.join("~", ".local", "share", "hmf", "savedata")]);
});

test("mapSavePaths: a save learned on another computer goes back by the game-folder path; home paths only between the same kind of computer", () => {
  const game = tmp(), home = tmp();
  const rec = [{ path: "/elsewhere/game/saves", documented: "./saves" }];
  assert.deepEqual(mapSavePaths(rec, [], { gameDir: game }), [{ path: path.join(game, "saves"), documented: "./saves" }]);
  const homeRec = [{ path: "/Users/x/Library/Application Support/Game", documented: "~/Library/Application Support/Game" }];
  assert.equal(mapSavePaths(homeRec, [], { gameDir: game, sameOS: true, home })[0].path, path.join(home, "Library", "Application Support", "Game"));
  assert.throws(() => mapSavePaths(homeRec, [], { gameDir: game, sameOS: false, home }), /isn't known/);
});
