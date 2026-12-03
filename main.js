import { app, nativeTheme } from "electron";
import path from "node:path";
import { loadSettings, backupSettingsOnUpgrade, githubToken, applyGitHubToken } from "./src/main/core.js";
// Portable Windows build (electron-builder sets this): keep settings beside the exe, not in AppData.
if (process.env.PORTABLE_EXECUTABLE_DIR) app.setPath("userData", path.join(process.env.PORTABLE_EXECUTABLE_DIR, "Decomp Buddy Data"));
// Each module registers its IPC handlers on import.
import "./src/main/settings.js";
import "./src/main/catalog.js";
import "./src/main/admin.js";
import "./src/main/plans.js";
import "./src/main/updater.js";
import "./src/main/setup.js";
import "./src/main/library.js";
import "./src/main/background.js";
import { sendStatsIfDue } from "./src/main/reports.js";
import "./src/main/mods.js";
import "./src/main/build.js";
import "./src/main/transfer.js";
import "./src/main/extras.js";
import "./src/main/files.js";
import "./src/main/installs.js";
import "./src/main/suggest.js";
import "./src/main/local.js";
import "./src/main/game.js";
import "./src/main/finding.js";
import "./src/main/look.js";
import "./src/main/devices.js";
import "./src/main/whatsnew.js";
import "./src/main/kirby.js";
import "./src/main/sdcard.js";
import "./src/main/milestones.js";
import "./src/main/importers.js";
import "./src/main/companion.js";
import { registerAddonProtocol } from "./src/main/addons.js";
import { startWatch } from "./src/main/watch.js";
import { startPhoneLink } from "./src/main/phonelink.js";
import { createWindow } from "./src/main/window.js";
import { BrowserWindow } from "electron";
import { parseDeepLink } from "./src/deeplink.js";
import { playFromShortcut } from "./src/main/library.js";
import { startBackground, keepRunning } from "./src/main/background.js";

// --cli: the command line (cli.js) from the installed app, no window - the Steam Deck plugin calls
// `decomp-buddy --cli --list-json` and friends. It uses the app's own game folder, then quits.
if (process.argv.includes("--cli")) {
  process.env.DECOMP_CLI_SETTINGS = path.join(app.getPath("userData"), "settings.json");
  app.dock?.hide();
  process.on("uncaughtException", (err) => { console.error(err?.stack || err); app.exit(1); }); // never an error box on screen
  try { await import("./cli.js"); } catch (err) { console.error(err?.stack || err); app.exit(1); }
  await new Promise((r) => process.stdout.write("", r)); // a long answer (the catalog) must reach the pipe before quitting
  app.exit(process.exitCode ?? 0);
}

// "Open In Decomp Buddy" links from the website. Only the installed app claims the scheme - a dev or
// test run must never take over the system's handler.
let pendingLink = null;
function deliver(url) {
  const link = parseDeepLink(url); if (!link) return;
  const win = BrowserWindow.getAllWindows()[0];
  if (link.play) { if (win) playFromShortcut(win, link); return; }
  if (!win) { pendingLink = link; return; }
  if (win.isMinimized()) win.restore(); win.show(); win.focus();
  const send = () => win.webContents.send("deeplink", link);
  win.webContents.isLoading() ? win.webContents.once("did-finish-load", send) : send();
}
app.on("open-url", (e, url) => { e.preventDefault(); app.isReady() ? deliver(url) : (pendingLink = parseDeepLink(url)); }); // macOS
if (app.isPackaged) {
  if (!app.requestSingleInstanceLock()) app.quit();
  app.on("second-instance", (_e, argv) => { const u = argv.find((a) => a.startsWith("decompbuddy://")); if (u) deliver(u); else { const w = BrowserWindow.getAllWindows()[0]; if (w) { w.show(); w.focus(); } else createWindow(); } }); // Windows/Linux: a second launch brings the (maybe hidden) window back
  app.setAsDefaultProtocolClient("decompbuddy");
  const first = process.argv.find((a) => a.startsWith("decompbuddy://")); if (first) pendingLink = parseDeepLink(first);
}

app.whenReady().then(() => { try { backupSettingsOnUpgrade(); } catch {} registerAddonProtocol(); const s = loadSettings(); if (!process.env.GITHUB_TOKEN && s.github) setTimeout(() => applyGitHubToken(githubToken(s)), 3000); /* after the window is up: unlocking can wait on a macOS question */ nativeTheme.themeSource = ["light", "dark"].includes(s.theme) ? s.theme : "system"; startBackground(); startWatch(); startPhoneLink(); setTimeout(() => sendStatsIfDue(), 60_000); if (process.argv.includes("--background") && keepRunning()) return; const win = createWindow(); if (pendingLink) { const l = pendingLink; pendingLink = null; win.webContents.once("did-finish-load", () => (l.play ? playFromShortcut(win, l) : win.webContents.send("deeplink", l))); } });
// Keep Running In The Background (Settings → Updates): the window closes, the tray icon and Auto Update stay.
app.on("window-all-closed", () => { if (keepRunning()) { if (process.platform === "darwin") app.dock?.hide(); } else app.quit(); });
app.on("activate", () => { const w = BrowserWindow.getAllWindows()[0]; if (!w) createWindow(); else if (!w.isVisible()) w.show(); if (process.platform === "darwin") app.dock?.show(); });
app.on("before-quit", () => { app.quitting = true; });
