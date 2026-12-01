import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findLeftovers } from "../src/cleanup.js";
import { keepVersion } from "../src/versions.js";

const put = (p, text = "x") => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
// A whole fake computer: two games (one running), Decomp Buddy's folder, the temp folder and Wine setups.
function world() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-clean-test-")), now = Date.now();
  const lib = path.join(root, "Games"), userData = path.join(root, "userData"), tmp = path.join(root, "tmp"), prefixes = path.join(userData, "wine", "prefixes");
  const live = [];
  const game = (name) => {
    const g = path.join(lib, name);
    live.push(put(path.join(g, "decomp-buddy.json"), "{}"), put(path.join(g, "game.exe")), put(path.join(g, "decomp-buddy-launch.log")), put(path.join(g, "Game Files", "rom.z64")));
    put(path.join(g, "old.dll")); keepVersion(g, "v1", ["old.dll"], { keep: 2 }); // an old version kept for Roll Back
    for (const d of ["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]) put(path.join(g, "Saves Backup", `${d}T00-00-00 sync.zip`));
    put(path.join(g, "decomp-buddy-launch.1.log"));
    return { folder: g, title: name };
  };
  const a = game("Alpha"), b = game("Bravo");
  live.push(put(path.join(userData, "decomp-buddy.log")), put(path.join(userData, "settings.json")), put(path.join(userData, "cache", "Cache_Data", "index")), put(path.join(userData, "cache", "No_Vary_Search", "x")));
  put(path.join(userData, "decomp-buddy.1.log")); put(path.join(userData, "cache", "detail", "a.json")); put(path.join(userData, "cache", "repo", "b.json"));
  // Temp folders: an old one of ours, a fresh one of ours (a backup running right now), and somebody else's.
  const oldTemp = put(path.join(tmp, "db-saves-old", "x")); fs.utimesSync(path.dirname(oldTemp), new Date(now - 3 * 864e5), new Date(now - 3 * 864e5));
  live.push(put(path.join(tmp, "db-restore-fresh", "x")), put(path.join(tmp, "db-dmg-mounted", "x")), put(path.join(tmp, "other-app", "x")));
  const alphaPrefix = path.join(prefixes, "aaaaaaaaaaaa"), gone = path.join(prefixes, "bbbbbbbbbbbb");
  live.push(put(path.join(alphaPrefix, "drive_c", "save.dat"))); put(path.join(gone, "drive_c", "x"));
  return { root, now, lib, userData, tmp, prefixes, live, a, b, alphaPrefix, gone };
}

test("lists old versions, spare backups, saved reads, old temp folders, removed games' Windows setups and old logs", () => {
  const w = world();
  const items = findLeftovers({ games: [w.a, w.b], running: [w.b.folder], userData: w.userData, tmp: w.tmp, prefixes: w.prefixes, livePrefixes: [w.alphaPrefix], appLog: path.join(w.userData, "decomp-buddy.log"), now: w.now });
  const ids = items.map((x) => x.id.replace(w.root, ""));
  assert.deepEqual(ids, ["game:versions:/Games/Alpha", "game:saveBackups:/Games/Alpha", "cache", "temp", "wine", "logs"]);
  assert.deepEqual(items.find((x) => x.id === "wine").paths, [w.gone]);
  assert.equal(items.find((x) => x.id === "temp").paths.length, 1);
  assert.ok(items.every((x) => x.bytes > 0));
  fs.rmSync(w.root, { recursive: true, force: true });
});

test("never lists a live file, or a folder holding one", () => {
  const w = world();
  // With no game running and the Wine setups folder unknown (a drive unplugged), still nothing live.
  for (const opts of [{ running: [w.b.folder], prefixes: w.prefixes, livePrefixes: [w.alphaPrefix] }, { running: [], prefixes: null }]) {
    const items = findLeftovers({ games: [w.a, w.b], userData: w.userData, tmp: w.tmp, appLog: path.join(w.userData, "decomp-buddy.log"), now: w.now, ...opts });
    for (const p of items.flatMap((x) => x.paths)) for (const l of w.live) assert.ok(l !== p && !l.startsWith(p + path.sep), `${p} would take ${l}`);
    if (!opts.prefixes) assert.ok(!items.some((x) => x.id === "wine"));
  }
  fs.rmSync(w.root, { recursive: true, force: true });
});
