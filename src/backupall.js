// Back Up Everything: one .zip with your setup (src/setupfile.js), a fresh save backup of every game (src/saves.js) and
// each game's own fields (name, tags, play time...). Restore merges the setup in, puts saves back for games that are
// installed, and parks the rest in pending-saves/ until that game is set up. Saves on this computer that are newer
// than the backup's are never replaced unless the player says so (force).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import AdmZip from "adm-zip";
import { path7za } from "./archive.js";
import { backupSaves, restoreSaves } from "./saves.js";
import { buildExport, mergeImport } from "./setupfile.js";
import { gameKey, mapSavePaths } from "./savesync.js";

const run = promisify(execFile);
export const BACKUP_KIND = "decomp-buddy-backup";
// A game's fields that mean the same on any computer (USER_FIELDS minus Steam, device, Proton, sync and mod ones).
export const PORTABLE = ["displayName", "tags", "hidden", "launchArgs", "autoUpdate", "skipTag", "playMinutes", "playByDay", "thanked", "lastPlayed", "learnedSaves"];
const keyOf = (m) => gameKey(m.repo, m.plan?.game_title);
const MANIFEST = "decomp-buddy.json";
const readM = (folder) => JSON.parse(fs.readFileSync(path.join(folder, MANIFEST), "utf8"));

// What a backed-up game's fields add to the copy here: what's here wins, except tags are joined and play time keeps
// the larger count per day. Returns the patch (empty when nothing changes), so restoring twice changes nothing.
export function mergeUserFields(cur, inc) {
  const out = {};
  for (const k of PORTABLE) if (inc[k] !== undefined && cur[k] === undefined) out[k] = inc[k];
  if (cur.tags && inc.tags) { const seen = new Set(cur.tags.map((t) => t.toLowerCase())), more = inc.tags.filter((t) => !seen.has(t.toLowerCase())); if (more.length) out.tags = [...cur.tags, ...more]; }
  if (cur.playByDay && inc.playByDay) {
    const days = { ...cur.playByDay }; let changed = false;
    for (const [d, m] of Object.entries(inc.playByDay)) if (m > (days[d] || 0)) { days[d] = m; changed = true; }
    if (changed) out.playByDay = days;
  }
  if (cur.playMinutes !== undefined && inc.playMinutes > cur.playMinutes) out.playMinutes = inc.playMinutes;
  if (cur.lastPlayed && inc.lastPlayed > cur.lastPlayed) out.lastPlayed = inc.lastPlayed;
  return out;
}

// The newest file time under the live save folders (0 when there are none).
function newestIn(p) {
  let st; try { st = fs.lstatSync(p); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  return fs.readdirSync(p).reduce((n, e) => Math.max(n, newestIn(path.join(p, e))), 0);
}

// games: [{ folder, manifest }]; savesFor(folder, manifest) -> [{ path, documented }] (where this game saves).
export async function makeBackup(out, { settings, version, games, savesFor, library = [], vault = [], log = () => {}, platform = process.platform }) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "db-backup-"));
  try {
    const list = [];
    for (const [i, g] of games.entries()) {
      const m = g.manifest, entry = { key: keyOf(m), repo: m.repo, title: m.plan?.game_title || m.folder, folder: m.folder, user: Object.fromEntries(PORTABLE.filter((k) => m[k] !== undefined).map((k) => [k, m[k]])), saves: null };
      try {
        const b = await backupSaves(g.folder, await savesFor(g.folder, m), { reason: "backup-everything", log });
        if (b) { fs.mkdirSync(path.join(stage, "games", String(i)), { recursive: true }); fs.copyFileSync(b.file, path.join(stage, "games", String(i), "saves.zip")); entry.saves = `games/${i}/saves.zip`; }
      } catch (err) { log(`  couldn't back up ${entry.title}'s saves: ${err.message}`); }
      list.push(entry);
    }
    fs.writeFileSync(path.join(stage, "backup.json"), JSON.stringify({ kind: BACKUP_KIND, version, platform, madeAt: new Date().toISOString(), setup: buildExport(settings, { version, library, vault }), games: list }, null, 2));
    fs.rmSync(out, { force: true });
    await run(path7za(), ["a", "-tzip", "-bd", "-y", out, "."], { cwd: stage, maxBuffer: 16 * 1024 * 1024 });
    return { file: out, games: list.length, withSaves: list.filter((g) => g.saves).length };
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

// One game's saves back from a backup zip. "newer": the saves here are newer than the backup's, so nothing changed.
async function putSavesBack(folder, zip, { savesFor, sameOS, force, log }) {
  const m = readM(folder), here = await savesFor(folder, m);
  const at = Date.parse(JSON.parse(new AdmZip(zip).readAsText("decomp-buddy-saves.json")).at);
  const live = here.reduce((n, p) => Math.max(n, newestIn(p.path)), 0);
  if (!force && live > at + 2000) return "newer";
  await restoreSaves(folder, zip, { log, mapTo: (rec) => mapSavePaths(rec, here, { gameDir: folder, sameOS }) });
  return "restored";
}
const applyFields = (folder, user) => { const m = readM(folder), patch = mergeUserFields(m, user || {}); if (Object.keys(patch).length) fs.writeFileSync(path.join(folder, MANIFEST), JSON.stringify({ ...m, ...patch }, null, 2)); return Object.keys(patch).length; };
const pendingFor = (pendingDir, key) => path.join(pendingDir, key.replace(/[^a-z0-9._-]+/gi, "_").slice(0, 150));

// installed: [{ folder, manifest }]. force: game keys whose newer saves here may be replaced (the player said yes).
// Returns { settings (merged, for the caller to save), added, restored, parked, newer: [{ key, title }], failed }.
export async function restoreBackup(zip, { settings, installed, savesFor, pendingDir, force = [], log = () => {}, platform = process.platform }) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "db-restore-"));
  try {
    await run(path7za(), ["x", "-y", "-bd", `-o${stage}`, zip], { maxBuffer: 16 * 1024 * 1024 });
    let doc; try { doc = JSON.parse(fs.readFileSync(path.join(stage, "backup.json"), "utf8")); } catch { doc = null; }
    if (doc?.kind !== BACKUP_KIND) throw new Error("That isn't a Decomp Buddy backup (Back Up Everything makes one).");
    const merged = mergeImport(settings, doc.setup), out = { settings: merged.settings, added: merged.added, restored: [], parked: [], newer: [], failed: [] };
    for (const g of doc.games || []) {
      const here = installed.find((x) => keyOf(x.manifest) === g.key);
      const saves = g.saves && /^games\/\d+\/saves\.zip$/.test(g.saves) ? path.join(stage, g.saves) : null; // only the backup's own layout
      if (!here) { // not set up on this computer (yet): kept until it is
        const dir = pendingFor(pendingDir, g.key); fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "game.json"), JSON.stringify({ ...g, platform: doc.platform }, null, 2));
        if (saves) fs.copyFileSync(saves, path.join(dir, "saves.zip"));
        out.parked.push(g.title); continue;
      }
      applyFields(here.folder, g.user);
      if (!saves) continue;
      try {
        const r = await putSavesBack(here.folder, saves, { savesFor, sameOS: doc.platform === platform, force: force.includes(g.key), log });
        (r === "newer" ? out.newer : out.restored).push(r === "newer" ? { key: g.key, title: g.title } : g.title);
      } catch (err) { out.failed.push(`${g.title}: ${err.message}`); }
    }
    return out;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

// A game was just set up: anything a restore parked for it goes in now (fields, then saves unless newer ones are here).
export async function applyPending(folder, { pendingDir, savesFor, log = () => {}, platform = process.platform }) {
  const dir = pendingFor(pendingDir, keyOf(readM(folder)));
  if (!fs.existsSync(path.join(dir, "game.json"))) return null;
  const g = JSON.parse(fs.readFileSync(path.join(dir, "game.json"), "utf8"));
  applyFields(folder, g.user);
  const zip = path.join(dir, "saves.zip");
  const r = fs.existsSync(zip) ? await putSavesBack(folder, zip, { savesFor, sameOS: g.platform === platform, force: false, log }) : "none";
  if (r === "newer") { log(`${g.title} already has newer saves than the backup's; the backup's are kept in ${dir}.`); return r; }
  fs.rmSync(dir, { recursive: true, force: true });
  log(`Put back ${g.title}'s ${r === "restored" ? "saves and " : ""}name, tags and play time from your backup.`);
  return r;
}
