// Export / Import Setup, Back Up Everything, and local Stats.
import { ipcMain, app } from "electron";
import fs from "node:fs";
import path from "node:path";
import { buildExport, mergeImport } from "../setupfile.js";
import { readManifests } from "../installhtml.js";
import { readVault } from "../vault.js";
import { VERSION, vaultDir, loadSettings, saveSettings, libraryDirs, logTo } from "./core.js";
import { showOpen, showSave } from "./picker.js";
import { makeBackup, restoreBackup, applyPending } from "../backupall.js";
import { savesOf } from "./files.js";

const libraryOf = (s) => libraryDirs(s).flatMap((dir) => readManifests(dir).map((m) => ({ dir, folder: m.folder, repo: m.repo, title: m.plan?.game_title, console: m.plan?.console, target: m.target || "windows", tag: m.release?.tag || null, status: m.status, setUpAt: m.setUpAt, files: (m.plan?.game_files || []).map((f) => ({ label: f.label, verification: f.verification?.status || null })) })));

ipcMain.handle("setupfile:export", async (e) => {
  const s = loadSettings();
  const r = await showSave(e, { title: "Export Setup", defaultPath: `Decomp Buddy Setup ${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
  if (r.canceled) return null;
  const out = buildExport(s, { version: VERSION, library: libraryOf(s), vault: readVault(vaultDir()).map(({ identity, md5, size, addedAt }) => ({ identity, md5, size, addedAt })) });
  fs.writeFileSync(r.filePath, JSON.stringify(out, null, 2));
  logTo(e.sender, `Exported setup to ${r.filePath}`);
  return { file: r.filePath, finds: out.settings.localFinds?.length || 0, games: out.library.length };
});
ipcMain.handle("setupfile:import", async (e) => {
  const r = await showOpen(e, { title: "Import Setup", properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }] });
  if (r.canceled) return null;
  const merged = mergeImport(loadSettings(), JSON.parse(fs.readFileSync(r.filePaths[0], "utf8")));
  merged.settings.libraryFolders = (merged.settings.libraryFolders || []).filter((d) => fs.existsSync(d)); // other machine's folders mean nothing here
  saveSettings(merged.settings);
  logTo(e.sender, `Imported setup from ${r.filePaths[0]}: ${JSON.stringify(merged.added)}`);
  return { added: merged.added, filled: merged.filled, otherMachineGames: merged.library.length };
});

// ---- Back Up Everything (src/backupall.js): settings, a fresh save backup of every game and each game's own fields, in one
// .zip. Restore merges it in; saves for games not set up here wait in pending-saves/ until they are.
const installedNow = (s) => libraryDirs(s).flatMap((dir) => readManifests(dir).map((m) => ({ folder: path.join(dir, m.folder), manifest: m })));
const savesFor = async (folder) => (await savesOf(folder)).paths;
export const pendingDir = () => path.join(app.getPath("userData"), "pending-saves");
const vaultList = () => readVault(vaultDir()).map(({ identity, md5, size, addedAt }) => ({ identity, md5, size, addedAt }));
let lastRestore = null; // the backup the player picked: "Replace Them" only ever re-reads this one
ipcMain.handle("backup:make", async (e) => {
  // Test harness: the file name comes from DECOMP_BACKUP_TO instead of a dialog that would land on screen.
  const to = process.env.DECOMP_HEADLESS ? process.env.DECOMP_BACKUP_TO
    : (await showSave(e, { title: "Back Up Everything", defaultPath: path.join(app.getPath("documents"), `Decomp Buddy Backup ${new Date().toISOString().slice(0, 10)}.zip`), filters: [{ name: "Zip", extensions: ["zip"] }] })).filePath;
  if (!to) return null;
  const s = loadSettings(), log = (m) => logTo(e.sender, m);
  const r = await makeBackup(to, { settings: s, version: VERSION, games: installedNow(s), savesFor, library: libraryOf(s), vault: vaultList(), log });
  log(`Backed up everything to ${to}: ${r.games} game(s), saves for ${r.withSaves}.`);
  return r;
});
ipcMain.handle("backup:restore", async (e, { again = false, force = [] } = {}) => {
  const from = again ? lastRestore : process.env.DECOMP_HEADLESS ? process.env.DECOMP_RESTORE_FROM
    : (await showOpen(e, { title: "Restore From Backup", properties: ["openFile"], filters: [{ name: "Zip", extensions: ["zip"] }] })).filePaths?.[0];
  if (!from) return null;
  lastRestore = from;
  const log = (m) => logTo(e.sender, m);
  const r = await restoreBackup(from, { settings: loadSettings(), installed: installedNow(loadSettings()), savesFor, pendingDir: pendingDir(), force: again ? force.map(String) : [], log });
  r.settings.libraryFolders = (r.settings.libraryFolders || []).filter((d) => fs.existsSync(d)); // another computer's folders mean nothing here
  saveSettings(r.settings);
  log(`Restored from ${from}: saves for ${r.restored.length} game(s), ${r.parked.length} waiting until set up, ${r.newer.length} kept because they're newer here${r.failed.length ? `; couldn't: ${r.failed.join("; ")}` : ""}.`);
  return { file: path.basename(from), added: r.added, restored: r.restored, parked: r.parked, newer: r.newer, failed: r.failed };
});
// Called after each set-up: saves and fields a restore parked for this game.
export const applyPendingSaves = (folder, log) => applyPending(folder, { pendingDir: pendingDir(), savesFor, log });

ipcMain.handle("stats:get", () => {
  const s = loadSettings();
  const lib = libraryOf(s);
  const tally = (xs) => xs.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});
  const files = lib.flatMap((g) => g.files);
  return {
    catalog: Object.entries(s.stats?.catalog || {}).sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v })),
    plans: Object.entries(s.stats?.plans || {}).sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v })),
    installs: { games: lib.length, byStatus: tally(lib.map((g) => g.status || "unknown")), byTarget: tally(lib.map((g) => g.target)) },
    verification: tally(files.map((f) => f.verification || "not checked")),
    finds: { pending: (s.localFinds || []).length, byVia: tally((s.localFinds || []).map((f) => f.via || "Before tracking")) },
    discover: { waiting: Object.keys(s.discovered || {}).length, dismissed: Object.keys(s.discoverDismissed || {}).length },
    setupCount: s.setupCount || 0,
  };
});
