import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { newPhotos, photoDirs, copyPhotos } from "../src/photos.js";

// A fake computer: a game folder with old textures and new screenshots, a user folder named after the game, and an
// unrelated app that also saved a picture during the session.
function fake() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-photos-")), since = Date.now() - 60_000, old = new Date(since - 86400_000);
  const put = (p, bytes = "x".repeat(100), when = null) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, bytes); if (when) fs.utimesSync(p, when, when); return p; };
  const game = path.join(root, "lib", "Ship Of Harkinian - N64"), roaming = path.join(root, "home", "AppData"), pics = path.join(root, "Pictures", "Decomp Buddy", "Ship Of Harkinian");
  put(path.join(game, "artwork.png"));                                   // Decomp Buddy's own art: never
  put(path.join(game, "assets", "title.png"), "old", old);                // the game's own pictures, old: never
  put(path.join(game, "mods", "hd", "link.png"));                        // a texture pack, even if new: never
  put(path.join(game, "screenshots", "shot-001.png"), "a".repeat(500));   // new: yes
  put(path.join(game, "photo.jpg"), "b".repeat(300));                     // new: yes
  put(path.join(game, "notes.txt"));                                     // not a picture
  put(path.join(roaming, "Shipwright", "Screenshots", "photo-mode.png"), "c".repeat(700)); // its user folder: yes
  put(path.join(roaming, "OtherApp", "snap.png"));                       // someone else's: never
  return { root, game, roaming, pics, since };
}

test("finds only the pictures the game saved during the session, in its folder and its user folders", () => {
  const f = fake();
  const dirs = photoDirs({ gameDir: f.game, names: ["Ship Of Harkinian", "HarbourMasters/Shipwright", "soh.exe"], roots: [f.roaming] });
  const hits = newPhotos(dirs, f.since).map((h) => path.relative(f.root, h.file)).sort();
  assert.deepEqual(hits, [path.join("home", "AppData", "Shipwright", "Screenshots", "photo-mode.png"), path.join("lib", "Ship Of Harkinian - N64", "photo.jpg"), path.join("lib", "Ship Of Harkinian - N64", "screenshots", "shot-001.png")].sort());
});

test("copies into the Pictures folder, never moves, never copies the same picture twice", () => {
  const f = fake();
  const hits = newPhotos(photoDirs({ gameDir: f.game, names: ["Ship Of Harkinian", "Shipwright"], roots: [f.roaming] }), f.since);
  const first = copyPhotos(hits, f.pics);
  assert.equal(first.length, 3);
  for (const h of hits) assert.ok(fs.existsSync(h.file), `original still there: ${h.file}`);
  assert.deepEqual(fs.readdirSync(f.pics).sort(), ["photo-mode.png", "photo.jpg", "shot-001.png"]);
  assert.equal(fs.readFileSync(path.join(f.pics, "photo-mode.png"), "utf8"), "c".repeat(700));
  assert.deepEqual(copyPhotos(hits, f.pics), []); // the next session: nothing new to copy
  // A different picture with a name already used (a game that numbers from 1 every time) is kept beside it.
  fs.writeFileSync(path.join(f.game, "photo.jpg"), "d".repeat(999));
  const again = copyPhotos(newPhotos([f.game], f.since), f.pics);
  assert.deepEqual(again.map((p) => path.basename(p)), ["photo (2).jpg"]);
  assert.equal(fs.readFileSync(path.join(f.pics, "photo.jpg"), "utf8"), "b".repeat(300)); // the first one untouched
});

test("a game folder with nothing new copies nothing", () => {
  const f = fake();
  assert.deepEqual(newPhotos([f.game], Date.now() + 60_000), []);
});
