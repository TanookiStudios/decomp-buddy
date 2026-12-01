// Saves Follow You, one real ride: two throwaway "computers" share one cloud folder. Saves pushed from A show up on B
// as newer, restore there byte for byte, and B's next save comes back to A the same way.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { backupSaves, restoreSaves } from "../src/saves.js";
import { pushToCloud, newerFromElsewhere, mapSavePaths, gameKey, listCloud } from "../src/savesync.js";

const put = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const hashes = (dir) => { const out = {}; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"); } }; if (fs.existsSync(dir)) walk(dir); return out; };

test("saves pushed from computer A appear on B, restore there, and B's come back to A", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-ride-")), cloud = path.join(root, "iCloud Drive"), key = gameKey("x/zelda", "Zelda");
  // Each computer: its own home folder and game folder. The game keeps saves in ~/.zelda (home) and ./saves (game folder).
  const pc = (name) => { const home = path.join(root, name, "home"), game = path.join(root, name, "Games", "Zelda"); fs.mkdirSync(game, { recursive: true });
    return { home, game, paths: [{ path: path.join(home, ".zelda"), documented: "~/.zelda" }, { path: path.join(game, "saves"), documented: "./saves" }] }; };
  const A = pc("A"), B = pc("B");
  put(path.join(A.home, ".zelda", "profile.cfg"), "volume=7"); put(path.join(A.game, "saves", "file1.sav"), crypto.randomBytes(4096).toString("hex"));

  // A: the game closes -> back up -> copy into the cloud folder.
  const t0 = new Date("2026-11-30T10:00:00Z");
  const upA = pushToCloud((await backupSaves(A.game, A.paths, { reason: "after-play" })).file, cloud, key, { machine: "Mac-aaaa", now: t0 });
  // B: sees a newer save from elsewhere (it never synced), restores it into its own folders.
  const seen = newerFromElsewhere(cloud, key, { machine: "PC-bbbb", since: null });
  assert.equal(seen?.file, upA); assert.equal(seen.machine, "Mac-aaaa");
  await restoreSaves(B.game, seen.file, { mapTo: (rec) => mapSavePaths(rec, B.paths, { gameDir: B.game }) });
  assert.deepEqual(hashes(path.join(B.home, ".zelda")), hashes(path.join(A.home, ".zelda")));
  assert.deepEqual(hashes(path.join(B.game, "saves")), hashes(path.join(A.game, "saves")));
  // B's own push is not "from elsewhere" for B, and A's is not newer than what B pulled.
  assert.equal(newerFromElsewhere(cloud, key, { machine: "PC-bbbb", since: seen.at }), null);

  // B plays on: its save comes back to A.
  put(path.join(B.game, "saves", "file2.sav"), "chapter two");
  const upB = pushToCloud((await backupSaves(B.game, B.paths, { reason: "after-play" })).file, cloud, key, { machine: "PC-bbbb", now: new Date("2026-11-30T12:00:00Z") });
  const back = newerFromElsewhere(cloud, key, { machine: "Mac-aaaa", since: t0.toISOString() });
  assert.equal(back?.file, upB);
  await restoreSaves(A.game, back.file, { mapTo: (rec) => mapSavePaths(rec, A.paths, { gameDir: A.game }) });
  assert.equal(fs.readFileSync(path.join(A.game, "saves", "file2.sav"), "utf8"), "chapter two");
  assert.deepEqual(hashes(path.join(A.game, "saves")), hashes(path.join(B.game, "saves")));
  assert.equal(listCloud(cloud, key).length, 2);
  fs.rmSync(root, { recursive: true, force: true });
});

test("a computer that doesn't know where the game saves yet still gets a same-OS save from the game folder and home", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-ride-")), cloud = path.join(root, "cloud"), key = gameKey("x/mario", "Mario");
  const aGame = path.join(root, "A", "Mario"), aHome = path.join(root, "A", "home"), bGame = path.join(root, "B", "Mario"), bHome = path.join(root, "B", "home");
  put(path.join(aGame, "saves", "m.sav"), "star 70"); put(path.join(aHome, ".mario", "c.cfg"), "x");
  const up = pushToCloud((await backupSaves(aGame, [{ path: path.join(aGame, "saves"), documented: "./saves" }, { path: path.join(aHome, ".mario"), documented: "~/.mario" }])).file, cloud, key, { machine: "Mac-aaaa" });
  fs.mkdirSync(bGame, { recursive: true });
  await restoreSaves(bGame, up, { mapTo: (rec) => mapSavePaths(rec, [], { gameDir: bGame, sameOS: true, home: bHome }) });
  assert.equal(fs.readFileSync(path.join(bGame, "saves", "m.sav"), "utf8"), "star 70");
  assert.equal(fs.readFileSync(path.join(bHome, ".mario", "c.cfg"), "utf8"), "x");
  fs.rmSync(root, { recursive: true, force: true });
});
