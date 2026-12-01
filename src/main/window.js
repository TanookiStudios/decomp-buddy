// Moved out of main.js unchanged (2026-09-23): window IPC handlers.
import { app, BrowserWindow, ipcMain, shell, clipboard } from "electron";
import path from "node:path";
import { here, loadSettings, saveSettings } from "./core.js";
import { setupAutoUpdater } from "./updater.js";
import { inGamingMode } from "../targets.js";
import { hashPin, validPin, pinGate } from "../kiosk.js";
import { handheldOf, readModel } from "../handheld.js";

// Interface Size in Settings: 50% to 200%.
export const uiScaleOf = (s) => { const n = Number(s.uiScale); return n >= 0.5 && n <= 2 ? n : 1; };

// Kiosk Mode (arcade cabinets, shared PCs): locked from launch until the PIN is entered.
export const kiosk = { locked: false };
let firstHandheld = null; // the one-time handheld check, which Big Picture Mode at start waits for
const tryPin = pinGate();

export function createWindow() {
  const s = loadSettings();
  kiosk.locked = !!(s.kiosk?.on && s.kiosk.hash);
  const b = s.window || {};
  const win = new BrowserWindow({
    width: b.width || 1100, height: b.height || 820, x: b.x, y: b.y, minWidth: 560, minHeight: 520,
    title: "Decomp Buddy", show: !process.env.DECOMP_HEADLESS, // test harness: never on screen
    webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, zoomFactor: uiScaleOf(s) },
  });
  if (b.maximized && !process.env.DECOMP_HEADLESS) win.maximize();
  // Remember size and position (debounced) so it opens the way it was left.
  let t;
  const remember = () => { clearTimeout(t); t = setTimeout(() => { const cur = loadSettings(); cur.window = { ...win.getNormalBounds(), maximized: win.isMaximized() }; saveSettings(cur); }, 400); };
  win.on("resize", remember); win.on("move", remember); win.on("maximize", remember); win.on("unmaximize", remember);
  // Closing a locked kiosk needs the PIN too: the page shows its keypad instead.
  win.on("close", (e) => {
    if (kiosk.locked) { e.preventDefault(); win.webContents.send("kiosk:close"); return; }
    // Keep Running In The Background: hide the window instead of throwing it away, so opening it again from the tray is
    // instant instead of a whole new start-up (a player's report, 27 Nov 2026). Quit still closes it for real.
    if (loadSettings().runInBackground && !app.quitting) { e.preventDefault(); win.hide(); if (process.platform === "darwin") app.dock?.hide(); }
  });
  // Nothing opens or loads inside the app's window but the app itself: a link that tries to (a README link, the
  // gameplay video's "Watch on YouTube") goes to the default browser instead, and the page never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (url.split("#")[0] === win.webContents.getURL().split("#")[0]) return; e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); });
  // The gameplay video (played only after a click) comes from YouTube's privacy-enhanced player, which refuses to play
  // for a page with no web address (this window is a file). It is told the page is decompbuddy.com: nothing else.
  win.webContents.session.webRequest.onBeforeSendHeaders({ urls: ["https://www.youtube-nocookie.com/*"] }, (d, done) => done({ requestHeaders: { ...d.requestHeaders, Referer: "https://decompbuddy.com/" } }));
  // ROG Ally / Legion Go: the first run on a known handheld starts in Big Picture Mode at 125% (both are ordinary
  // settings afterwards, so Start In Big Picture Mode and Interface Size turn it off). Asked once per computer.
  if (s.handheld === undefined) firstHandheld = readModel().then((model) => {
    const name = handheldOf(model), cur = loadSettings();
    cur.handheld = name || "";
    if (name) { cur.startCouch = true; cur.uiScale = 1.25; if (!win.isDestroyed()) win.webContents.setZoomFactor(1.25); }
    saveSettings(cur);
  }).catch(() => {});
  win.loadFile(path.join(here, "renderer", "index.html"));
  setupAutoUpdater(win);
  return win;
}

// Couch Mode goes full screen (never in the headless test harness - that would put a window on screen).
ipcMain.handle("window:fullscreen", (e, { on }) => { if (process.env.DECOMP_HEADLESS) return false; const w = BrowserWindow.fromWebContents(e.sender); w?.setFullScreen(!!on); return !!on; });
// Started with --couch (the Steam / Steam Deck shortcut does this), or "Start In Couch Mode" is on.
// A Steam Deck in Gaming Mode has no keyboard or mouse in reach: start in Couch Mode there too.
ipcMain.handle("couch:atStart", async () => (await firstHandheld, kiosk.locked || process.argv.includes("--couch") || !!loadSettings().startCouch || inGamingMode()));
// The page's own close (after the PIN, when the close button asked for it) goes through the same check.
ipcMain.handle("window:close", (e) => { BrowserWindow.fromWebContents(e.sender)?.close(); return true; });
ipcMain.handle("kiosk:check", (_e, pin) => { const r = tryPin(String(pin ?? ""), loadSettings().kiosk); if (r.ok) kiosk.locked = false; return r; });
// Settings only (never while locked): a new PIN, Start In Kiosk Mode (which locks it right away), or off.
ipcMain.handle("kiosk:set", (_e, { pin, on, off } = {}) => {
  if (kiosk.locked) throw new Error("Kiosk Mode is locked.");
  const s = loadSettings();
  if (off) delete s.kiosk;
  if (pin !== undefined) { if (!validPin(pin)) throw new Error("The PIN needs 4 to 8 digits."); s.kiosk = { ...s.kiosk, ...hashPin(pin) }; }
  if (on !== undefined) { if (on && !s.kiosk?.hash) throw new Error("Set a PIN first."); s.kiosk = { ...s.kiosk, on: !!on }; kiosk.locked = !!on; }
  saveSettings(s);
  return { on: !!s.kiosk?.on, hasPin: !!s.kiosk?.hash, locked: kiosk.locked };
});
// Copy buttons (a download's SHA-256 on the Scan Report): plain text only.
ipcMain.handle("clipboard:write", (_e, text) => { clipboard.writeText(String(text ?? "").slice(0, 4096)); return true; });
