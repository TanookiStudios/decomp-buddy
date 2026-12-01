import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { makeBackup, restoreBackup, applyPending, mergeUserFields } from "../src/backupall.js";

const put = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const hashes = (dir) => { const out = {}; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"); } }; if (fs.existsSync(dir)) walk(dir); return out; };
const manifest = (repo, title, extra = {}) => ({ decompBuddyVersion: 1, repo, folder: title, target: "linux", status: "ready", release: { tag: "v1", files: [] }, plan: { game_title: title, build: {}, game_files: [] }, ...extra });
// Each game saves into "<game folder>/saves" (the way a README's "./saves" is read).
const savesFor = async (folder) => [{ path: path.join(folder, "saves"), documented: "./saves" }];

// A throwaway "computer": a library of two games with saves, and settings.
function computer(root) {
  const lib = path.join(root, "Games"), a = path.join(lib, "Alpha"), b = path.join(lib, "Bravo");
  put(path.join(a, "decomp-buddy.json"), JSON.stringify(manifest("x/alpha", "Alpha", { tags: ["Favorites"], playMinutes: 90, playByDay: { "2026-11-01": 90 }, displayName: "My Alpha" })));
  put(path.join(a, "saves", "slot1.sav"), "alpha one"); put(path.join(a, "saves", "deep", "slot2.sav"), crypto.randomBytes(5000).toString("hex"));
  put(path.join(b, "decomp-buddy.json"), JSON.stringify(manifest("x/bravo", "Bravo")));
  put(path.join(b, "saves", "bravo.sav"), "bravo");
  return { lib, a, b, installed: () => [a, b].filter((f) => fs.existsSync(f)).map((f) => ({ folder: f, manifest: JSON.parse(fs.readFileSync(path.join(f, "decomp-buddy.json"), "utf8")) })) };
}

test("backup round trip: make, wipe the profile, restore, and every save is byte for byte the same", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-bkall-")), pc = computer(root), zip = path.join(root, "everything.zip");
  const before = { a: hashes(path.join(pc.a, "saves")), b: hashes(path.join(pc.b, "saves")) };
  const made = await makeBackup(zip, { settings: { wishlist: { g1: {} }, providers: { claude: { apiKeyEnc: "SECRET" } } }, version: "0.35.0", games: pc.installed(), savesFor });
  assert.deepEqual([made.games, made.withSaves], [2, 2]);
  assert.ok(!fs.readFileSync(zip).includes("SECRET"), "keys never go in the backup");
  // Wipe: saves gone, the game's own fields gone, settings empty (a fresh profile).
  fs.rmSync(path.join(pc.a, "saves"), { recursive: true }); fs.rmSync(path.join(pc.b, "saves"), { recursive: true });
  fs.writeFileSync(path.join(pc.a, "decomp-buddy.json"), JSON.stringify(manifest("x/alpha", "Alpha")));
  const r = await restoreBackup(zip, { settings: {}, installed: pc.installed(), savesFor, pendingDir: path.join(root, "pending") });
  assert.deepEqual(r.restored.sort(), ["Alpha", "Bravo"]); assert.deepEqual([r.newer, r.parked, r.failed], [[], [], []]);
  assert.deepEqual(hashes(path.join(pc.a, "saves")), before.a);
  assert.deepEqual(hashes(path.join(pc.b, "saves")), before.b);
  assert.deepEqual(r.settings.wishlist, { g1: {} });
  const m = JSON.parse(fs.readFileSync(path.join(pc.a, "decomp-buddy.json"), "utf8"));
  assert.deepEqual([m.displayName, m.tags, m.playMinutes, m.playByDay], ["My Alpha", ["Favorites"], 90, { "2026-11-01": 90 }]);
  fs.rmSync(root, { recursive: true, force: true });
});

test("saves newer than the backup are never replaced without a yes", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-bkall-")), pc = computer(root), zip = path.join(root, "everything.zip");
  await makeBackup(zip, { settings: {}, version: "1", games: pc.installed(), savesFor });
  const later = new Date(Date.now() + 60_000);
  put(path.join(pc.a, "saves", "slot1.sav"), "played more since"); fs.utimesSync(path.join(pc.a, "saves", "slot1.sav"), later, later);
  const r = await restoreBackup(zip, { settings: {}, installed: pc.installed(), savesFor, pendingDir: path.join(root, "pending") });
  assert.deepEqual(r.newer.map((x) => x.title), ["Alpha"]);
  assert.equal(fs.readFileSync(path.join(pc.a, "saves", "slot1.sav"), "utf8"), "played more since");
  // The player said yes: now it's replaced (and what was there is backed up first, by restoreSaves).
  const yes = await restoreBackup(zip, { settings: {}, installed: pc.installed(), savesFor, pendingDir: path.join(root, "pending"), force: r.newer.map((x) => x.key) });
  assert.ok(yes.restored.includes("Alpha"));
  assert.equal(fs.readFileSync(path.join(pc.a, "saves", "slot1.sav"), "utf8"), "alpha one");
  assert.ok(fs.readdirSync(path.join(pc.a, "Saves Backup")).some((n) => /before-restore/.test(n)));
  fs.rmSync(root, { recursive: true, force: true });
});

test("a game that isn't installed waits in pending-saves and goes in when it's set up", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-bkall-")), pc = computer(root), zip = path.join(root, "everything.zip"), pendingDir = path.join(root, "pending");
  const before = hashes(path.join(pc.b, "saves"));
  await makeBackup(zip, { settings: {}, version: "1", games: pc.installed(), savesFor });
  fs.rmSync(pc.b, { recursive: true }); // Bravo isn't on the "new computer"
  const r = await restoreBackup(zip, { settings: {}, installed: pc.installed(), savesFor, pendingDir });
  assert.deepEqual(r.parked, ["Bravo"]);
  // Later Bravo is set up (a fresh folder, no saves yet).
  put(path.join(pc.b, "decomp-buddy.json"), JSON.stringify(manifest("x/bravo", "Bravo")));
  assert.equal(await applyPending(pc.b, { pendingDir, savesFor }), "restored");
  assert.deepEqual(hashes(path.join(pc.b, "saves")), before);
  assert.deepEqual(fs.readdirSync(pendingDir), []); // used up
  assert.equal(await applyPending(pc.a, { pendingDir, savesFor }), null); // nothing waiting for Alpha
  fs.rmSync(root, { recursive: true, force: true });
});

test("a game's fields merge: what's here wins, tags join, play time keeps the larger count", () => {
  assert.deepEqual(mergeUserFields({ displayName: "Mine", tags: ["Couch"], playMinutes: 30, playByDay: { "2026-01-01": 30 } }, { displayName: "Old", tags: ["couch", "Favorites"], playMinutes: 50, playByDay: { "2026-01-01": 20, "2025-12-31": 30 }, steamAppId: 5 }),
    { tags: ["Couch", "Favorites"], playMinutes: 50, playByDay: { "2026-01-01": 30, "2025-12-31": 30 } });
  assert.deepEqual(mergeUserFields({ tags: ["A"] }, { tags: ["a"] }), {}); // restoring twice changes nothing
});

test("a zip that isn't a backup is refused", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-bkall-")), zip = path.join(root, "x.zip");
  const AdmZip = (await import("adm-zip")).default; const z = new AdmZip(); z.addFile("hello.txt", Buffer.from("hi")); z.writeZip(zip);
  await assert.rejects(restoreBackup(zip, { settings: {}, installed: [], savesFor, pendingDir: root }), /isn't a Decomp Buddy backup/);
  fs.rmSync(root, { recursive: true, force: true });
});
