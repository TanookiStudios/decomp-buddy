// Per-game tools on an installed copy: launch options, disk use + Free Up Space, adopting a folder
// set up by hand, Check Game, and save sync through a cloud folder.
import { app, ipcMain, dialog, shell, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { folderUsage, detectTarget, adoptManifest, checkFolder, shortcutFor, splitArgs, moveGame } from "../gametools.js";
import { cloudCandidates, gameKey, listCloud, pushToCloud, newerFromElsewhere, mapSavePaths, parseNetworkMounts, onNetwork, SYNC_DIR } from "../savesync.js";
import { learnSaves } from "../savelearn.js";
import { newPhotos, photoDirs, copyPhotos } from "../photos.js";
import { backupSaves, restoreSaves } from "../saves.js";
import { verifyPick } from "../verify.js";
import { checkRuntimes, installRuntimes, RUNTIMES } from "../winruntimes.js";
import { download, freeBytes, safeName } from "../setup.js";
import { kiosk } from "./window.js";
import { makePack, packSize } from "../offlinepack.js";
import { applyPatchFile, patchedName, describePatch } from "../patch.js";
import { UPDATE_URL } from "../updates.js";
import { readManifests, upgradeManifest, writeInstallHtml } from "../installhtml.js";
import { targetIsHost } from "../targets.js";
import { findExecutable, runningGames } from "./library.js";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { logHint, lacksExecBit } from "../doctor.js";
import { parseLdd, missingFromLog, partsAdvice, packageQuery } from "../linuxlibs.js";
import { moveRomsOut } from "../uninstall.js";
import { reportBody, issueUrl, crashFiles, crashZipName } from "../bugreport.js";
import { launchLogs, tailText } from "../logs.js";
import { findLeftovers } from "../cleanup.js";
import { prefixName } from "../wine.js";
import AdmZip from "adm-zip";
import os from "node:os";
import { savesOf } from "./files.js";
import { logTo, loadSettings, saveSettings, libraryDirs, state, romKeepDir, logFile, VERSION } from "./core.js";
import { showOpen } from "./picker.js";

const MANIFEST = "decomp-buddy.json";
export const readM = (folder) => upgradeManifest(JSON.parse(fs.readFileSync(path.join(folder, MANIFEST), "utf8")));
export const stamp = (folder, patch) => { const m = readM(folder); Object.assign(m, patch); fs.writeFileSync(path.join(folder, MANIFEST), JSON.stringify(m, null, 2)); return m; };
// Only folders the Library shows can be touched from here.
export function libraryFolder(folder) {
  const f = path.resolve(String(folder || ""));
  if (!libraryDirs(loadSettings()).some((d) => path.dirname(f) === path.resolve(d)) || !fs.existsSync(path.join(f, MANIFEST))) throw new Error("That isn't one of your installed games.");
  return f;
}

// ---- Name, tags, hidden (yours; kept across updates via USER_FIELDS)
// Same tag in other capitals is the same tag: the first spelling wins.
export function cleanTags(tags) {
  const seen = new Map();
  for (const t of (Array.isArray(tags) ? tags : []).map((x) => String(x).replace(/\s+/g, " ").trim().slice(0, 30)).filter(Boolean)) if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  return [...seen.values()].slice(0, 12);
}
ipcMain.handle("game:setUser", (_e, { folder, displayName, tags, hidden, autoUpdate, skipTag }) => {
  const f = libraryFolder(folder), patch = {};
  if (autoUpdate !== undefined) patch.autoUpdate = autoUpdate === true || autoUpdate === false ? autoUpdate : undefined; // undefined = your default
  if (skipTag !== undefined) patch.skipTag = skipTag ? String(skipTag).slice(0, 100) : undefined;
  if (displayName !== undefined) patch.displayName = String(displayName || "").replace(/\s+/g, " ").trim().slice(0, 120) || undefined;
  if (tags !== undefined) patch.tags = cleanTags(tags);
  if (hidden !== undefined) patch.hidden = !!hidden || undefined;
  stamp(f, patch); return true;
});

// ---- Remove A Game: the whole folder to the Trash (you can still get it back), never a hard delete.
// rom: "move" takes the game files you supplied out first (Uninstall Game → Move Rom Out Safely, src/uninstall.js).
ipcMain.handle("game:remove", async (e, { folder, rom = "delete" }) => {
  if (kiosk.locked) throw new Error("That is switched off in Kiosk Mode.");
  const f = libraryFolder(folder), m = readM(f);
  const kept = rom === "move" ? moveRomsOut(f, m, romKeepDir(loadSettings())) : { dir: null, files: [] };
  // Undo Uninstall: the folder waits a minute in a hidden folder beside it (same drive, so moving it is instant and
  // moving it back is too), then goes to the Trash. Moved-out game files stay where they went, so no Undo for those.
  let undo = null;
  if (rom !== "move") { try { undo = holdForUndo(f); } catch { undo = null; } }
  if (!undo) await toTrash(f);
  try { writeInstallHtml(path.dirname(f)); } catch {}
  logTo(e.sender, `Removed ${m.displayName || m.plan?.game_title || path.basename(f)}: moved ${f} to the Trash.${kept.files.length ? ` Kept ${kept.files.length} game file(s) in ${kept.dir}.` : ""}${m.steamAppId ? " Its Steam shortcut is still in Steam - remove it there." : ""}`);
  return { steam: !!m.steamAppId, kept: kept.files.length, keptDir: kept.dir, undo };
});
// Test harness only: a throwaway "Trash" so a smoke run never puts anything in the real one.
async function toTrash(p) {
  if (process.env.DECOMP_HEADLESS && process.env.DECOMP_TRASH_DIR) { fs.mkdirSync(process.env.DECOMP_TRASH_DIR, { recursive: true }); fs.renameSync(p, path.join(process.env.DECOMP_TRASH_DIR, `${Date.now()}-${path.basename(p)}`)); }
  else await shell.trashItem(p);
}
const UNDO_DIR = ".decomp-buddy-undo", UNDO_MS = Number(process.env.DECOMP_UNDO_MS) || 60000, held = new Map(); // token -> { from, at }
function holdForUndo(f) {
  const dir = path.join(path.dirname(f), UNDO_DIR); fs.mkdirSync(dir, { recursive: true });
  const token = crypto.randomBytes(6).toString("hex"), at = path.join(dir, `${token}-${path.basename(f)}`);
  fs.renameSync(f, at); held.set(token, { from: f, at });
  setTimeout(() => { if (held.delete(token)) toTrash(at).then(() => { try { fs.rmdirSync(dir); } catch {} }).catch(() => {}); }, UNDO_MS);
  return token;
}
ipcMain.handle("game:undoRemove", (_e, { token }) => {
  const h = held.get(token); if (!h) throw new Error("Too late to undo - it's in the Trash now.");
  if (fs.existsSync(h.from)) throw new Error("A folder with that name is back already.");
  held.delete(token); fs.renameSync(h.at, h.from); try { fs.rmdirSync(path.dirname(h.at)); } catch {}
  try { writeInstallHtml(path.dirname(h.from)); } catch {}
  return true;
});
// Quitting (or a crash last time) never strands a game in the hidden folder: it goes to the Trash then.
app.on("before-quit", () => { for (const [token, h] of held) { held.delete(token); try { if (process.env.DECOMP_HEADLESS && process.env.DECOMP_TRASH_DIR) fs.renameSync(h.at, path.join(process.env.DECOMP_TRASH_DIR, path.basename(h.at))); else shell.trashItem(h.at); } catch {} } });
app.whenReady().then(() => {
  const s = loadSettings();
  for (const d of [s.installDir, ...(s.libraryFolders || [])].filter(Boolean)) { const u = path.join(d, UNDO_DIR); try { for (const n of fs.readdirSync(u)) toTrash(path.join(u, n)).catch(() => {}); } catch {} }
});

// Thank The Developer: shown once per game, after an hour of play (src/thanks.js); either button marks it done.
ipcMain.handle("game:thanked", (_e, { folder }) => { stamp(libraryFolder(folder), { thanked: true }); return true; });

// ---- Desktop Shortcut
ipcMain.handle("game:shortcut", async (e, { folder }) => {
  const f = libraryFolder(folder), m = readM(f), s = loadSettings();
  const compat = !targetIsHost(m.target || "windows");
  const exe = findExecutable(f, m.plan?.build?.executable, compat ? "win32" : process.platform);
  if (!exe) throw new Error("Couldn't find the game's program, so there's nothing to point a shortcut at.");
  const icon = ["artwork.png", "artwork.jpg"].map((n) => path.join(f, n)).find((p) => fs.existsSync(p)) || null;
  if (compat && !s.shortcutKey) { s.shortcutKey = crypto.randomBytes(16).toString("hex"); saveSettings(s); }
  const link = compat ? `decompbuddy://play?folder=${encodeURIComponent(f)}&k=${s.shortcutKey}` : null;
  const sc = shortcutFor({ desktop: (process.env.DECOMP_HEADLESS && process.env.DECOMP_DESKTOP) || (s.shortcutDir && fs.existsSync(s.shortcutDir) ? s.shortcutDir : app.getPath("desktop")), title: m.displayName || m.plan?.game_title || path.basename(f), exe, args: splitArgs(m.launchArgs), icon: process.platform === "win32" ? null : icon, link });
  // Replace our own earlier shortcut; never anything else that happens to have the name.
  const had = (() => { try { return fs.lstatSync(sc.file); } catch { return null; } })();
  if (had && had.isDirectory()) throw new Error(`There's already a folder called "${path.basename(sc.file)}" where the shortcut goes.`);
  if (had) fs.rmSync(sc.file);
  if (sc.kind === "lnk") { if (!shell.writeShortcutLink(sc.file, "create", { target: sc.target, cwd: sc.cwd, args: sc.args, icon: sc.icon, iconIndex: 0 })) throw new Error("Windows wouldn't make the shortcut."); }
  else if (sc.kind === "symlink") fs.symlinkSync(sc.target, sc.file);
  else fs.writeFileSync(sc.file, sc.text, { mode: sc.mode || 0o644 });
  logTo(e.sender, `Desktop shortcut: ${sc.file}`);
  return { file: sc.file };
});

// ---- Move To Another Folder: the whole game folder (saves inside it too) goes to a folder you pick, which joins
// Settings → Library Folders so the game stays in Installed Games. Another drive is copied, checked, then the old copy
// removed - the old copy is never touched until the new one is complete.
ipcMain.handle("game:move", async (e, { folder }) => {
  if (kiosk.locked) throw new Error("That is switched off in Kiosk Mode.");
  const f = libraryFolder(folder), m = readM(f);
  if (runningGames.has(f)) throw new Error("Close the game first, then move it.");
  if (state.busy) throw new Error("Wait for the set-up that's running to finish, then move it.");
  // Test harness: the folder comes from DECOMP_MOVE_TO instead of a dialog that would land on screen.
  const pick = process.env.DECOMP_HEADLESS ? { canceled: !process.env.DECOMP_MOVE_TO, filePaths: [process.env.DECOMP_MOVE_TO] }
    : await showOpen(e, { title: "Move The Game To Which Folder?", buttonLabel: "Move Here", properties: ["openDirectory", "createDirectory"] });
  if (pick.canceled || !pick.filePaths[0]) return null;
  const dir = path.resolve(pick.filePaths[0]), name = m.displayName || m.plan?.game_title || path.basename(f);
  state.busy = true;
  try {
    const to = await moveGame(f, dir, (x) => logTo(e.sender, x));
    const s = loadSettings();
    if (!libraryDirs(s).some((d) => path.resolve(d) === dir)) { s.libraryFolders = [...(s.libraryFolders || []), dir]; saveSettings(s); }
    for (const d of [path.dirname(f), dir]) { try { writeInstallHtml(d); } catch {} }
    logTo(e.sender, `Moved ${name} to ${to}.`);
    return { to, steam: !!m.steamAppId };
  } finally { state.busy = false; }
});

// ---- Pick A Version: every release of the game, and installing one of them (saves backed up first).
ipcMain.handle("game:releases", async (_e, { folder }) => {
  const m = readM(libraryFolder(folder)); if (!m.repoUrl) throw new Error("This game has no project link, so there are no other versions to pick.");
  const { parseRepoUrl } = await import("../github.js"), { hostOf } = await import("../hosts.js");
  const ref = parseRepoUrl(m.repoUrl);
  return (await hostOf(ref.host).releases(ref)).filter((r) => r.assets?.length).map((r) => ({ tag: r.tag, name: r.name, publishedAt: r.publishedAt, prerelease: !!r.prerelease, current: r.tag === m.release?.tag }));
});
ipcMain.handle("game:installVersion", async (e, { folder, tag }) => {
  const f = libraryFolder(folder), m = readM(f);
  const { updateInstalled } = await import("./setup.js");
  const [r] = await updateInstalled([{ folder: f, repoUrl: m.repoUrl, target: m.target || "windows", tag }], { log: (x) => logTo(e.sender, x) });
  if (!r.ok) throw new Error(r.error || "That version didn't install.");
  if (tag) stamp(f, { skipTag: undefined });
  return r;
});

// ---- Launch options
ipcMain.handle("game:options", (_e, { folder }) => { const m = readM(libraryFolder(folder)); return { launchArgs: m.launchArgs || "" }; });
ipcMain.handle("game:setOptions", (_e, { folder, launchArgs }) => { stamp(libraryFolder(folder), { launchArgs: String(launchArgs || "").slice(0, 500).trim() }); return true; });

// ---- Disk use + Free Up Space (to the Trash, never a hard delete)
ipcMain.handle("game:usage", (_e, { folder }) => folderUsage(libraryFolder(folder)));
// To the Trash. Test harness only: a throwaway "Trash" folder, so a smoke run never puts anything in the real one.
async function trash(p) {
  if (!(process.env.DECOMP_HEADLESS && process.env.DECOMP_TRASH_DIR)) return shell.trashItem(p);
  const dir = process.env.DECOMP_TRASH_DIR; fs.mkdirSync(dir, { recursive: true });
  fs.renameSync(p, path.join(dir, `${Date.now()}-${crypto.randomBytes(3).toString("hex")}-${path.basename(p)}`));
}
ipcMain.handle("game:reclaim", async (e, { folder, kinds }) => {
  const f = libraryFolder(folder);
  const u = folderUsage(f); let freed = 0; const failed = [];
  for (const r of u.reclaim.filter((x) => kinds.includes(x.kind))) {
    for (const p of r.paths) {
      if (!path.resolve(p).startsWith(f + path.sep)) continue;
      try { await trash(p); } catch (err) { failed.push(`${path.basename(p)}: ${err.message}`); continue; }
    }
    freed += r.bytes;
  }
  logTo(e.sender, `Free Up Space (${path.basename(f)}): moved ${kinds.join(", ")} to the Trash${failed.length ? `; couldn't move ${failed.join("; ")}` : ""}.`);
  return { freed, failed };
});
// Settings → Free Up Space: the same, across every game and Decomp Buddy's own folders (src/cleanup.js). The list is
// worked out again here, so only paths it lists can go - never one the page names.
function leftovers() {
  const s = loadSettings(), userData = app.getPath("userData"), prefixes = path.join(userData, "wine", "prefixes");
  const games = libraryDirs(s).flatMap((dir) => readManifests(dir).map((m) => ({ folder: path.join(dir, m.folder), title: m.displayName || m.plan?.game_title || m.folder })));
  const unplugged = (s.libraryFolders || []).some((d) => !fs.existsSync(d));
  return findLeftovers({ games, running: [...runningGames], userData, tmp: os.tmpdir(), prefixes: unplugged ? null : prefixes, livePrefixes: games.map((g) => path.join(prefixes, prefixName(g.folder))), appLog: logFile() });
}
ipcMain.handle("cleanup:list", () => leftovers().map(({ id, label, why, bytes, paths }) => ({ id, label, why, bytes, count: paths.length })));
ipcMain.handle("cleanup:run", async (e, { ids }) => {
  if (kiosk.locked) throw new Error("That is switched off in Kiosk Mode.");
  const want = new Set(Array.isArray(ids) ? ids : []); let freed = 0; const failed = [], done = [];
  for (const it of leftovers().filter((x) => want.has(x.id))) {
    let ok = true;
    for (const p of it.paths) try { await trash(p); } catch (err) { ok = false; failed.push(`${path.basename(p)}: ${err.message}`); }
    if (ok) { freed += it.bytes; done.push(it.label); }
  }
  logTo(e.sender, `Free Up Space: moved to the Trash: ${done.join("; ") || "nothing"}${failed.length ? `. Couldn't move ${failed.join("; ")}` : ""}.`);
  return { freed, failed };
});

// ---- Adopt a folder someone set up by hand
const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function guesses(folder) {
  const words = new Set(norm(path.basename(folder)).split(" ").filter((w) => w.length > 1));
  const exe = findExecutable(folder, null); if (exe) for (const w of norm(path.basename(exe).replace(/\.(exe|app)$/i, "")).split(" ")) if (w.length > 1) words.add(w);
  const score = (g) => { const t = new Set(norm(`${g.title} ${g.repo} ${g.project || ""}`).split(" ")); let n = 0; for (const w of words) if (t.has(w)) n++; return n; };
  return state.catalogGames.filter((g) => g.owner).map((g) => ({ g, n: score(g) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 8)
    .map(({ g }) => ({ id: g.id, title: g.title, console: g.console, repo: `${g.owner}/${g.repo}` }));
}
ipcMain.handle("game:adoptPick", async (e) => {
  const r = await showOpen(e, { title: "A game folder you set up yourself", properties: ["openDirectory"] });
  if (r.canceled) return null;
  const folder = r.filePaths[0];
  if (fs.existsSync(path.join(folder, MANIFEST))) throw new Error("Decomp Buddy already knows this folder - it's in Installed Games (add its parent under Settings → Library Folders if it isn't showing).");
  return { folder, target: detectTarget(folder), guesses: guesses(folder) };
});
ipcMain.handle("game:adopt", (e, { folder, gameId, target }) => {
  const g = state.catalogGames.find((x) => x.id === gameId); if (!g) throw new Error("Pick the game this folder holds.");
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new Error("That folder is gone.");
  if (fs.existsSync(path.join(folder, MANIFEST))) throw new Error("This folder is already adopted.");
  const exe = findExecutable(folder, null);
  const m = adoptManifest({ folderName: path.basename(folder), game: g, target, executable: exe ? path.basename(exe) : null });
  fs.writeFileSync(path.join(folder, MANIFEST), JSON.stringify(m, null, 2));
  // The Library scans its folders one level deep: make sure this folder's parent is one of them.
  const s = loadSettings(); const parent = path.dirname(folder);
  if (!libraryDirs(s).some((d) => path.resolve(d) === path.resolve(parent))) { s.libraryFolders = [...new Set([...(s.libraryFolders || []), parent])]; saveSettings(s); }
  try { writeInstallHtml(parent); } catch {}
  logTo(e.sender, `Adopted ${folder} as ${g.title} (${target}). Update brings it to the latest release and tracks the version from then on.`);
  return { title: g.title };
});

const run = promisify(execFile);
// The files that actually run: a Mac app's programs inside Contents/MacOS, or the program itself.
// The plan's program by name, even when it isn't allowed to run yet (findExecutable only sees runnable ones).
function namedProgram(dir, hint) {
  const want = String(hint || "").toLowerCase(); if (!want) return null;
  const stack = [[dir, 0]];
  while (stack.length) {
    const [d, depth] = stack.pop(); let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) { const p = path.join(d, e.name); if (e.name.toLowerCase() === want) return p; if (e.isDirectory() && depth < 3 && !/\.app$/i.test(e.name)) stack.push([p, depth + 1]); }
  }
  return null;
}
const programOf = (f, m) => findExecutable(f, m.plan?.build?.executable) || (targetIsHost(m.target || "windows") ? namedProgram(f, m.plan?.build?.executable) : null);
const programFiles = (exe) => { const mac = path.join(exe, "Contents", "MacOS"); try { return fs.statSync(exe).isDirectory() ? fs.readdirSync(mac).map((n) => path.join(mac, n)) : [exe]; } catch { return [exe]; } };
// Install Doctor fixes, each pressed by the player. "run": give the program permission to run. "letrun": lift Apple's
// "downloaded from the internet" block, only on a game whose download Decomp Buddy scanned for malware.
ipcMain.handle("doctor:fix", async (e, { folder, what }) => {
  const f = libraryFolder(folder), m = readM(f), exe = programOf(f, m);
  if (!exe) throw new Error("No program found in the folder - run Update to put it back.");
  if (what === "run") { for (const p of programFiles(exe)) fs.chmodSync(p, fs.statSync(p).mode | 0o755); logTo(e.sender, `Install Doctor: ${path.basename(exe)} can run now.`); return true; }
  if (what === "letrun" && process.platform === "darwin") {
    if (!m.plan?.build?.scanned?.sha256) throw new Error("Decomp Buddy didn't scan this download, so it won't lift Apple's block. If you trust it: System Settings › Privacy & Security › Open Anyway.");
    await run("xattr", ["-dr", "com.apple.quarantine", f]); logTo(e.sender, `Install Doctor: lifted Apple's block on ${path.basename(f)} (its download was scanned for malware).`); return true;
  }
  throw new Error("That fix isn't available here.");
});

// One-Click Bug Report (src/bugreport.js): the project's new-issue page, filled in, for the player to read and send.
ipcMain.handle("bug:url", (_e, { folder, exit, attach } = {}) => {
  const f = libraryFolder(folder), m = readM(f);
  const tail = tailText(path.join(f, "decomp-buddy-launch.log"), 20_000);
  const title = m.displayName || m.plan?.game_title || path.basename(f);
  const body = reportBody({ title, tag: m.release?.tag, platform: process.platform, arch: process.arch, appVersion: app.getVersion(), exit: exit ? String(exit).slice(0, 60) : null, tail, home: app.getPath("home"), attach: attach ? path.basename(String(attach)).slice(0, 120) : null });
  const url = issueUrl(m.repoUrl, `${title} closes right away on ${{ darwin: "macOS", win32: "Windows", linux: "Linux" }[process.platform] || process.platform}`, body);
  if (!url) throw new Error("This game's project isn't on GitHub, GitLab or Codeberg, so there's no page to report it on.");
  return url;
});

// Collect Crash Report: the last five launch logs, the computer and versions, and the end of the app's log, every
// file with home-folder paths turned into "~" (src/bugreport.js scrub). Saved to Downloads and shown in its folder.
ipcMain.handle("bug:bundle", async (_e, { folder }) => {
  const f = libraryFolder(folder), m = readM(f), title = m.displayName || m.plan?.game_title || path.basename(f);
  const { computerInfo } = await import("./reports.js");
  const files = crashFiles({
    title, tag: m.release?.tag, target: m.target || "windows", home: app.getPath("home"),
    launchLogs: launchLogs(path.join(f, "decomp-buddy-launch.log")).map((p) => ({ name: path.basename(p), text: tailText(p) })),
    computer: await computerInfo().catch(() => ({})), appLog: tailText(logFile(), 300_000),
    versions: { "Decomp Buddy": VERSION, Electron: process.versions.electron, System: `${{ darwin: "macOS", win32: "Windows", linux: "Linux" }[process.platform] || process.platform} ${os.release()} (${process.arch})` },
  });
  const dir = process.env.DECOMP_HEADLESS ? path.join(app.getPath("userData"), "crash-reports") : app.getPath("downloads"); // test runs: never in your Downloads
  fs.mkdirSync(dir, { recursive: true });
  const zip = new AdmZip(); for (const x of files) zip.addFile(x.name, Buffer.from(x.text, "utf8"));
  const out = path.join(dir, crashZipName(title)); zip.writeZip(out);
  if (!process.env.DECOMP_HEADLESS) shell.showItemInFolder(out);
  return { file: out, name: path.basename(out), files: files.map((x) => x.name) };
});

// ---- Check Game: files still there, game files still the right ones, the program findable.
ipcMain.handle("game:check", async (e, { folder }) => {
  const f = libraryFolder(folder); const m = readM(f);
  const log = (x) => logTo(e.sender, x);
  const r = checkFolder(f, m);
  const verified = [];
  for (const p of r.placed) {
    if (!p.exists) { verified.push({ ...p, status: "missing", summary: "Missing - put the file back or run Update to place it again." }); continue; }
    const spec = m.plan.game_files[p.i];
    try { const v = await verifyPick(p.path, spec, { log }); verified.push({ ...p, status: v.status, summary: v.summary }); }
    catch (err) { verified.push({ ...p, status: "unverified", summary: err.message }); }
  }
  const exe = programOf(f, m);
  const runtimes = process.platform === "win32" && (m.target || "windows") === "windows" ? await checkRuntimes(f).catch(() => null) : null;
  // Install Doctor: can the program run here, did Apple block it, and what did it print last time.
  const here = targetIsHost(m.target || "windows");
  const cantRun = !!exe && here && programFiles(exe).some((p) => { try { return lacksExecBit(fs.statSync(p).mode); } catch { return false; } });
  const quarantined = !!exe && here && process.platform === "darwin" && await run("xattr", ["-p", "com.apple.quarantine", exe]).then(() => true, () => false);
  const logPath = path.join(f, "decomp-buddy-launch.log");
  const tail = (() => { try { return fs.readFileSync(logPath, "utf8").split(/\r?\n/).filter(Boolean).slice(-8).join("\n"); } catch { return ""; } })();
  const linuxParts = (process.platform === "linux" || process.env.DECOMP_FAKE_LDD) && exe && here ? await missingLinuxParts(exe, tail) : null;
  const problems = r.missing.length + verified.filter((v) => v.status === "missing" || v.status === "mismatch").length + (exe ? 0 : 1) + (runtimes?.missing?.length || 0) + cantRun + quarantined + (linuxParts ? 1 : 0);
  log(`Check ${m.plan?.game_title}: ${problems ? `${problems} problem(s)` : "all good"}.`);
  return { missingFiles: r.missing, placed: verified, needed: r.needed, exe: exe ? path.relative(f, exe) : null, runtimes, adopted: !!m.adopted, tag: m.release?.tag || null, problems,
    cantRun, quarantined, scanned: !!m.plan?.build?.scanned?.sha256, hint: logHint(tail), linuxParts, tail, logPath: tail ? logPath : null };
});

// Linux Parts Installer: the shared libraries the program can't find (ldd, run on the real system when we're a Flatpak,
// plus what it printed last time) and the command that installs them, for the player to copy. Never runs sudo.
async function missingLinuxParts(exe, tail) {
  const flatpak = !!(process.env.FLATPAK_ID || process.env.DECOMP_FLATPAK), fake = process.env.DECOMP_FAKE_LDD; // test harness: ldd's output from a file
  if (fake) return partsAdvice([...new Set([...parseLdd(fs.readFileSync(fake, "utf8")), ...missingFromLog(tail)])], fs.readFileSync(`${fake}.os-release`, "utf8"));
  const ldd = await run(...(flatpak ? ["flatpak-spawn", ["--host", "ldd", exe]] : ["ldd", [exe]])).then((r) => r.stdout, (err) => err.stdout || "");
  let osRelease = ""; try { osRelease = fs.readFileSync(flatpak ? "/run/host/os-release" : "/etc/os-release", "utf8"); } catch {}
  const has = (pkg) => { const q = packageQuery(osRelease, pkg); if (!q) return false; const [c, a] = flatpak ? ["flatpak-spawn", ["--host", q[0], ...q[1]]] : q; return spawnSync(c, a, { stdio: "ignore", timeout: 15000 }).status === 0; };
  return partsAdvice([...new Set([...parseLdd(ldd), ...missingFromLog(tail)])], osRelease, { has });
}

// ---- Save sync through a cloud folder
const MACHINE = () => { const s = loadSettings(); if (!s.deviceId) { s.deviceId = crypto.randomBytes(2).toString("hex"); saveSettings(s); } return `${process.platform === "darwin" ? "Mac" : process.platform === "win32" ? "PC" : "Linux"}-${s.deviceId}`; };
const keyOf = (m) => gameKey(m.repo, m.plan?.game_title);
const HOST_PLATFORM = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux";
// NAS and network drives connected right now (empty if the system won't say, within 3 seconds).
async function networkMounts() {
  const [cmd, args] = process.platform === "darwin" ? ["/sbin/mount", []] : process.platform === "win32" ? ["net", ["use"]] : [null, null];
  try { return parseNetworkMounts(cmd ? (await run(cmd, args, { timeout: 3000 })).stdout : fs.readFileSync("/proc/mounts", "utf8")); } catch { return []; }
}
ipcMain.handle("sync:status", async () => { const s = loadSettings(); return { dir: s.syncDir || null, network: !!s.syncNetwork, candidates: [...cloudCandidates(), ...(await networkMounts())], machine: MACHINE() }; });
ipcMain.handle("sync:set", async (e, { dir, choose, off } = {}) => {
  const s = loadSettings();
  if (off) { s.syncDir = null; s.syncNetwork = false; }
  else {
    if (choose) { const r = await showOpen(e, { title: "A folder your cloud drive syncs, or a folder on your NAS", properties: ["openDirectory", "createDirectory"] }); if (r.canceled) return s.syncDir || null; dir = r.filePaths[0]; }
    if (!dir || !fs.existsSync(dir)) return s.syncDir || null;
    s.syncDir = dir; s.syncNetwork = onNetwork(dir, await networkMounts());
    // Made now, while the drive is certainly connected: a NAS folder is only written to when this is there (pushSaves).
    try { fs.mkdirSync(path.join(dir, SYNC_DIR), { recursive: true }); } catch (err) { throw new Error(`Decomp Buddy can't write in that folder: ${err.message}`); }
  }
  saveSettings(s); return s.syncDir || null;
});
// Back the saves up and copy that backup into the sync folder.
export async function pushSaves(folder, { reason = "sync", log = () => {} } = {}) {
  const s = loadSettings(); if (!s.syncDir) return null;
  // A NAS that isn't connected: its folder is missing (or an empty mount point). Never write onto this computer's own
  // disk in its place; the saves stay backed up here and go up next time.
  if (s.syncNetwork && !fs.existsSync(path.join(s.syncDir, SYNC_DIR))) { log("Your NAS or network drive isn't connected, so the saves stayed on this computer. They'll be copied next time."); return null; }
  const m = readM(folder); if (!targetIsHost(m.target || "windows")) return null;
  const sv = await savesOf(folder); if (!sv.paths.length) return null;
  const b = await backupSaves(folder, sv.paths, { reason, log }); if (!b) return null;
  const up = pushToCloud(b.file, s.syncDir, keyOf(m), { machine: MACHINE() });
  stamp(folder, { saveSync: { at: new Date().toISOString(), pushed: path.basename(up) } });
  log(`Saves copied to your sync folder: ${path.basename(up)}`);
  return up;
}
// After a play session: when the save folders aren't known (or hold nothing), learn them from what the
// game just wrote. Then sync is on -> copy the saves up; off and never asked -> ask, once, in the app.
export async function afterPlay(folder, sender, since) {
  const log = (x) => logTo(sender, x);
  const m = readM(folder); if (!targetIsHost(m.target || "windows")) return;
  copySessionPhotos(folder, m, since, log);
  const has = (sv) => sv.paths.some((p) => fs.existsSync(p.path));
  let sv = await savesOf(folder);
  if (!has(sv)) {
    const found = learnSaves({ gameDir: folder, since, names: [m.plan?.game_title, m.displayName, m.repo, m.plan?.build?.executable, m.folder] });
    if (found.length) { stamp(folder, { learnedSaves: found }); log(`Found where ${m.plan?.game_title || m.folder} keeps its saves: ${found.map((p) => p.path).join(", ")}`); sv = await savesOf(folder); }
  }
  if (!has(sv)) return;
  const s = loadSettings();
  if (s.syncDir) return pushSaves(folder, { reason: "after-play", log });
  if (!s.syncAsked && !sender.isDestroyed()) sender.send("saves:found", { folder, title: m.displayName || m.plan?.game_title || m.folder });
}
// Photo Mode Folder (Settings, on to start): pictures the game saved while it ran are copied into
// Pictures/Decomp Buddy/<Game>/. The count kept in the manifest shows the game page's Photos button.
export const photosDir = (m) => path.join(process.env.DECOMP_HEADLESS && process.env.DECOMP_PICTURES_DIR || app.getPath("pictures"), "Decomp Buddy", safeName(m.displayName || m.plan?.game_title || m.folder));
function copySessionPhotos(folder, m, since, log) {
  if (loadSettings().copyPhotos === false) return;
  try {
    const names = [m.plan?.game_title, m.displayName, m.repo, m.plan?.build?.executable, m.folder];
    const copied = copyPhotos(newPhotos(photoDirs({ gameDir: folder, names }), since), photosDir(m));
    if (!copied.length) return;
    stamp(folder, { photos: (m.photos || 0) + copied.length });
    log(`Copied ${copied.length} new picture(s) to ${photosDir(m)} (the originals are where the game saved them).`);
  } catch (err) { log(`Couldn't copy the game's pictures: ${err.message}`); }
}
ipcMain.handle("photos:open", async (_e, { folder }) => {
  const dir = photosDir(readM(libraryFolder(folder)));
  if (!fs.existsSync(dir)) throw new Error("No pictures yet. Take a screenshot in the game and they'll show up here after you play.");
  if (!process.env.DECOMP_HEADLESS) await shell.openPath(dir); // the test harness never opens a window
  return dir;
});
ipcMain.handle("sync:push", async (e, { folder }) => { const f = libraryFolder(folder); const up = await pushSaves(f, { log: (x) => logTo(e.sender, x) }); if (!up) throw new Error("Nothing to sync - no sync folder set, or no save files in the documented folders yet."); return { file: path.basename(up) }; });
// Every installed game (playable here) with a newer save made on another computer.
ipcMain.handle("sync:check", async () => {
  const s = loadSettings(); if (!s.syncDir || !fs.existsSync(s.syncDir)) return [];
  const out = [];
  for (const dir of libraryDirs(s)) for (const m of readManifests(dir)) {
    if (!targetIsHost(m.target || "windows")) continue;
    const other = newerFromElsewhere(s.syncDir, keyOf(m), { machine: MACHINE(), since: m.saveSync?.at || null });
    if (other) out.push({ folder: path.join(dir, m.folder), title: m.plan?.game_title || m.folder, at: other.at, machine: other.machine, file: other.file });
  }
  return out;
});
ipcMain.handle("sync:pull", async (e, { folder, file }) => {
  const f = libraryFolder(folder); const s = loadSettings(); const m = readM(f);
  const ok = listCloud(s.syncDir, keyOf(m)).find((c) => c.file === file); if (!ok) throw new Error("That save isn't in the sync folder any more.");
  const sv = await savesOf(f), sameOS = ok.machine.split("-")[0] === MACHINE().split("-")[0];
  let used = null;
  const r = await restoreSaves(f, file, { log: (x) => logTo(e.sender, x), mapTo: (rec) => (used = mapSavePaths(rec, sv.paths, { gameDir: f, sameOS })) });
  // Learned from the other computer: this one now knows where the game saves, too.
  if (!sv.paths.length && used) stamp(f, { learnedSaves: used.map((p) => ({ platform: p.documented.startsWith("~") ? HOST_PLATFORM : "any", path: p.documented })) });
  // "Seen up to" is the pulled save's own time when that's later (clocks differ between computers).
  const now = new Date().toISOString();
  stamp(f, { saveSync: { at: ok.at && ok.at > now ? ok.at : now, pulled: path.basename(file) } });
  return r;
});
ipcMain.handle("sync:list", (_e, { folder }) => { const s = loadSettings(); if (!s.syncDir) return []; const m = readM(libraryFolder(folder)); return listCloud(s.syncDir, keyOf(m)).map(({ name, at, machine, file }) => ({ name, at, machine, file })); });

// ---- Windows runtimes (Check Game → Fix Windows Runtimes, and after a set-up on the PC)
ipcMain.handle("runtimes:fix", async (e, { folder } = {}) => {
  if (process.platform !== "win32") throw new Error("Runtimes are installed on the Windows PC that plays the game.");
  const st = await checkRuntimes(folder ? libraryFolder(folder) : null);
  const ids = (st?.missing || []).map((x) => x.id).filter((id) => RUNTIMES[id]);
  if (!ids.length) return { installed: [], failed: [] };
  return installRuntimes(ids, { download, log: (x) => logTo(e.sender, x) });
});

// ---- Offline Pack: chosen games (+ runtimes, + Decomp Buddy for Windows) into one folder on any drive.
ipcMain.handle("pack:size", (_e, { folders }) => packSize(folders.map(libraryFolder)));
ipcMain.handle("pack:make", async (e, { folders, includeApp, includeRuntimes }) => {
  const fs2 = folders.map(libraryFolder); if (!fs2.length) throw new Error("Tick at least one game.");
  const r = await showOpen(e, { title: "Where should the Offline Pack go? (an SD card or USB stick is fine)", properties: ["openDirectory", "createDirectory"] });
  if (r.canceled) return null;
  const dest = r.filePaths[0];
  const need = packSize(fs2) + (includeApp ? 130e6 : 0) + (includeRuntimes ? 200e6 : 0);
  const free = freeBytes(dest);
  if (free !== null && need > free) throw new Error(`Not enough room there: the pack needs about ${(need / 1e9).toFixed(1)} GB and ${(free / 1e9).toFixed(1)} GB is free.`);
  const log = (x) => logTo(e.sender, x);
  const fetchJson = async (url) => { const res = await fetch(process.env.DECOMP_UPDATE_URL || url, { headers: { "User-Agent": "decomp-buddy" }, signal: AbortSignal.timeout(20_000) }); if (!res.ok) throw new Error(`${url} answered ${res.status}`); return res.json(); };
  const out = await makePack({ folders: fs2, destRoot: dest, includeApp, includeRuntimes, download, fetchJson, log, latestUrl: UPDATE_URL });
  log(`Offline Pack ready: ${out.dir}`);
  return out;
});

// ---- ROM patches (IPS / BPS / UPS / PPF / APS / xdelta). The original is never changed.
const PATCH_FILTERS = [{ name: "Patch", extensions: ["ips", "bps", "ups", "ppf", "aps", "rup", "bdf", "xdelta", "vcdiff", "delta"] }, { name: "All Files", extensions: ["*"] }];
ipcMain.handle("patch:standalone", async (e) => {
  const rom = await showOpen(e, { title: "The ROM to patch (it isn't changed - a patched copy is made beside it)", properties: ["openFile"] });
  if (rom.canceled) return null;
  const p = await showOpen(e, { title: "The patch", properties: ["openFile"], filters: PATCH_FILTERS });
  if (p.canceled) return null;
  const r = applyPatchFile(rom.filePaths[0], p.filePaths[0], patchedName(rom.filePaths[0]));
  logTo(e.sender, `Patched: ${r.out} (${describePatch(r, p.filePaths[0])})`);
  return { out: r.out, summary: describePatch(r, p.filePaths[0]) };
});
// Set Up: patch the file picked for a game-file row, into staging, then verify the result for that row.
ipcMain.handle("patch:pick", async (e, { path: file, gameFile, outDir }) => {
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) throw new Error("Choose the game file first, then patch it.");
  const p = await showOpen(e, { title: `Patch for ${gameFile?.label || "this file"}`, properties: ["openFile"], filters: PATCH_FILTERS });
  if (p.canceled) return null;
  const s = loadSettings();
  const { outDirFor, currentTarget } = await import("./core.js");
  const stage = path.join(outDir || outDirFor(s, currentTarget(s)), ".decomp-buddy-staging", `${Date.now()}-patch`);
  const r = applyPatchFile(file, p.filePaths[0], patchedName(file, stage));
  const v = await verifyPick(r.out, gameFile, { log: (x) => logTo(e.sender, x) });
  return { ...v, resolvedPath: r.out, summary: `${path.basename(r.out)} (${describePatch(r, p.filePaths[0])}) - ${v.summary}` };
});
